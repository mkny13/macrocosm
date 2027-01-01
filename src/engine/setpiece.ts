import {
  getMotivator,
  getSetPiece,
  type SetPieceDef,
  type SetPieceOptionDef,
  type SetPieceStepDef,
} from '../content/index.ts';
import { matchesCondition } from './briefings.ts';
import { advisorLieOdds, effectiveCompetence, hasOffice, living } from './characters.ts';
import { yearOfState } from './log.ts';
import { applyResources, downgrade, mergeEffects } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import { wound } from './succession.ts';
import { fill } from './text.ts';
import {
  lapseMeet,
  meetCandidates,
  negotiationStep,
  reduceMeetChoice,
  startMeet,
} from './trading.ts';
import type {
  Action,
  ActiveSetPiece,
  Character,
  Effects,
  GameState,
  Office,
  Outcome,
  SetPieceResolution,
} from './types.ts';
import { resolveWarSetPiece, warStepPrompt } from './war.ts';

export function canTriggerSetPiece(state: GameState, def: SetPieceDef): boolean {
  if (def.actionOnly) return false;
  if (state.setPiece) return false;
  if (def.era !== state.era) return false;
  if (state.world?.travel) return false;
  if (def.clanMeet) {
    return matchesCondition(state, def.when) && meetCandidates(state, def).length > 0;
  }
  const year = yearOfState(state);
  const flag = `setpiece:${def.id}:${year}`;
  if (state.flags.includes(flag)) return false;
  return matchesCondition(state, def.when);
}

export function triggerSetPiece(state: GameState, rng: Rng, defId = 'the-great-hunt'): void {
  const meet = getSetPiece(defId);
  if (meet?.clanMeet) {
    startMeet(state, meet, rng);
    return;
  }
  const year = yearOfState(state);
  const flag = `setpiece:${defId}:${year}`;
  if (!state.flags.includes(flag)) {
    state.flags.push(flag);
  }
  state.setPiece = {
    defId,
    stepIndex: 0,
    choices: {},
  };
  const hunter = living(state).find((c) => hasOffice(c, 'huntmaster'));
  const hunterName = hunter?.name ?? 'The huntmaster';
  state.log.push({
    turn: state.turn,
    kind: 'season',
    text: `The Great Hunt begins: ${hunterName} calls the hunters together under the late summer sun.`,
    characterId: hunter?.id,
  });
}

/** Remember who led the hunters out this season, so the chief still sees them away after it ends. */
function noteHuntParty(state: GameState, defId: string): void {
  const sp = state.setPiece;
  if (!sp || !defId.includes('hunt')) return;
  const lead = Object.values(sp.choices).find((c) => c.roleCharacterId)?.roleCharacterId;
  const leaderId = lead ?? living(state).find((c) => hasOffice(c, 'huntmaster'))?.id;
  if (leaderId) state.huntParty = { leaderId, turn: state.turn };
}

function huntCounselText(hunterName: string, honesty: number, game: number): string {
  if (honesty >= 45) {
    if (game < 35) {
      return `${hunterName} shakes their head, reading the faint trails in the dust. "Game is scarce on these lands; the herds have moved on. We can only scour the thorns for small game or chase scattered gazelle."`;
    }
    if (game >= 65) {
      return `${hunterName} points eagerly to deep tracks churned in the earth. "The land is teeming with game! Massive quarry moves through the watercourses. A bold hunt will fill the winter caches to overflowing."`;
    }
    return `${hunterName} kneels by the tracks in the dust. "A steady migration passes through. Good quarry is within reach if our hunters choose well."`;
  }
  // Dishonest hunter shades or exaggerates counsel
  if (game < 35) {
    return `${hunterName} glibly brushes aside the dry earth with a confident grin. "No cause for worry, chief—the signs promise rich beasts just beyond the ridge. Trust my eye; great herds await us!"`;
  }
  if (game >= 65) {
    return `${hunterName} narrows their eyes with theatrical caution. "The beasts here are cunning and perilous beyond measure. Only under my skilled direction can we hope to take them."`;
  }
  return `${hunterName} boasts readily. "The herds know to fear my hunters. Trust my word, and our larders will not want."`;
}

function buildHuntQuarryStep(
  state: GameState,
  step: SetPieceStepDef,
  hunter: Character | undefined,
  hunterName: string,
): SetPieceStepDef {
  const here = state.world?.here ? state.world.believed[state.world.here] : undefined;
  const game = here?.traits.game ?? 50;
  const honesty = hunter ? hunter.traits.honesty : 75;
  const prompt = huntCounselText(hunterName, honesty, game);
  // Filter options based on believed game: barren land omits aurochs, otherwise omit small-game
  const options =
    game < 30
      ? step.options.filter((o) => o.id !== 'aurochs')
      : step.options.filter((o) => o.id !== 'small-game');

  return {
    ...step,
    prompt,
    options,
  };
}

export function getSetPieceStep(
  state: GameState,
  def: SetPieceDef,
  stepIndex: number,
): SetPieceStepDef | undefined {
  const step = def.steps[stepIndex];
  if (!step) return undefined;
  if (def.clanMeet && state.setPiece?.defId === def.id) {
    return negotiationStep(state, step, state.setPiece);
  }
  if (def.id === 'war-party') {
    return warStepPrompt(state, step, stepIndex);
  }
  const hunter = living(state).find((c) => hasOffice(c, 'huntmaster'));
  const hunterName = hunter?.name ?? 'The huntmaster';

  if (def.id === 'the-great-hunt' && step.id === 'quarry') {
    return buildHuntQuarryStep(state, step, hunter, hunterName);
  }

  const prompt = fill(step.prompt, state).replace('{hunter}', hunterName);
  return {
    ...step,
    prompt,
  };
}

interface DelegateSelection {
  hunter: Character | undefined;
  delegate: Character | undefined;
  finalIsChief: boolean;
  allowedDelegates: Office[];
}

function gatherChosenOptions(
  state: GameState,
  def: SetPieceDef,
  active: ActiveSetPiece,
): SetPieceOptionDef[] {
  const chosenOptions: SetPieceOptionDef[] = [];
  for (let i = 0; i < def.steps.length; i++) {
    const step = getSetPieceStep(state, def, i) ?? def.steps[i];
    if (!step) continue;
    const choice = active.choices[i];
    const opt = step.options.find((o) => o.id === choice?.optionId) ?? step.options[0];
    if (opt) chosenOptions.push(opt);
  }
  if (chosenOptions.length === 0) {
    throw new Error(`Incomplete set piece configuration for ${def.id}`);
  }
  return chosenOptions;
}

function pickSetPieceDelegate(
  state: GameState,
  active: ActiveSetPiece,
  quarryOption: SetPieceOptionDef,
  planOption: SetPieceOptionDef,
): DelegateSelection {
  const hunter = living(state).find((c) => hasOffice(c, 'huntmaster'));
  const roleId = Object.values(active.choices).find((c) => c.roleCharacterId)?.roleCharacterId;
  const isChief = roleId === 'chief';
  const specifiedDelegate =
    !isChief && roleId ? living(state).find((c) => c.id === roleId) : undefined;
  const delegate = isChief
    ? undefined
    : (specifiedDelegate ??
      hunter ??
      living(state).find((c) => hasOffice(c, 'warleader')) ??
      living(state)[0]);
  const finalIsChief = isChief || !delegate;
  const allowedDelegates = (
    planOption.delegates.length > 0 ? planOption.delegates : quarryOption.delegates
  ) as Office[];
  return { hunter, delegate, finalIsChief, allowedDelegates };
}

function checkMisunderstood(
  rng: Rng,
  chosenOptions: SetPieceOptionDef[],
  sel: DelegateSelection,
): boolean {
  if (!sel.delegate) return false;
  const comp = effectiveCompetence(sel.delegate, sel.allowedDelegates, !sel.hunter);
  const clarity = Math.round(
    chosenOptions.reduce((acc, o) => acc + o.clarity, 0) / chosenOptions.length,
  );
  const understandOdds = clamp(Math.round(30 + clarity * 0.4 + comp * 0.4), 5, 98);
  return !rng.chance(understandOdds);
}

function checkDiverted(rng: Rng, delegate: Character | undefined): boolean {
  if (!delegate) return false;
  const mDef = getMotivator(delegate.motivator);
  const restless = delegate.traits.ambition - delegate.traits.loyalty;
  const divertChance =
    mDef.canDivert && restless > 20
      ? clamp(Math.round(restless / 2 + delegate.power / 5 - delegate.fear / 4), 0, 60)
      : 0;
  return rng.chance(divertChance);
}

function executeSetPiece(
  rng: Rng,
  chosenOptions: SetPieceOptionDef[],
  sel: DelegateSelection,
  misunderstood: boolean,
  diverted: boolean,
): Outcome {
  const difficulty = Math.round(
    chosenOptions.reduce((acc, o) => acc + o.difficulty, 0) / chosenOptions.length,
  );
  const effectiveComp =
    sel.finalIsChief || !sel.delegate
      ? 75
      : effectiveCompetence(sel.delegate, sel.allowedDelegates, !sel.hunter);
  const successOdds = clamp(50 + effectiveComp - difficulty, 10, 90);
  const partialOdds = clamp(25, 0, 100 - successOdds);

  const roll = rng.int(1, 100);
  let outcome: Outcome;
  if (roll <= successOdds) {
    outcome = 'success';
  } else if (roll <= successOdds + partialOdds) {
    outcome = 'partial';
  } else {
    outcome = 'failure';
  }

  if (misunderstood && outcome === 'success') {
    outcome = 'partial';
  }
  if (diverted) {
    outcome = downgrade(outcome);
  }
  return outcome;
}

function computeSetPieceEffects(
  state: GameState,
  rng: Rng,
  chosenOptions: SetPieceOptionDef[],
  sel: DelegateSelection,
  outcome: Outcome,
  diverted: boolean,
): { fx: Effects; chiefInjured: boolean } {
  let fx: Effects = chosenOptions.reduce((acc, o) => mergeEffects(acc, o[outcome]), {} as Effects);
  if (diverted) {
    fx = mergeEffects(fx, { delegate: { power: 5 } });
  }

  let chiefInjured = false;
  const isRisky = chosenOptions.some((o) => o.riskyRole);

  if (sel.finalIsChief) {
    if (outcome === 'success') {
      fx = mergeEffects(fx, { resources: { cohesion: 12 } });
    } else if (rng.chance(isRisky ? 45 : 20)) {
      chiefInjured = true;
      wound(state);
      if (!state.flags.includes('chief-injured')) {
        state.flags.push('chief-injured');
      }
      fx = mergeEffects(fx, { resources: { cohesion: -3 } });
    }
  } else if (sel.delegate) {
    if (outcome === 'success') {
      fx = mergeEffects(fx, { delegate: { favor: 4, power: 1 } });
    } else if ((outcome === 'failure' || outcome === 'partial') && isRisky && rng.chance(25)) {
      fx = mergeEffects(fx, { resources: { warriors: -1 } });
    }
  }

  return { fx, chiefInjured };
}

function computeReportedOutcome(
  rng: Rng,
  sel: DelegateSelection,
  outcome: Outcome,
  fx: Effects,
): { lied: boolean; reportedOutcome: Outcome; reportedFx: Effects } {
  // Per core game philosophy: advisors lie only about bad outcomes to claim success
  let lied = false;
  let reportedOutcome: Outcome = outcome;
  let reportedFx: Effects = {
    ...fx,
    resources: fx.resources ? { ...fx.resources } : undefined,
    delegate: fx.delegate ? { ...fx.delegate } : undefined,
  };

  if (!sel.finalIsChief && sel.delegate && outcome !== 'success') {
    if (rng.chance(advisorLieOdds(sel.delegate))) {
      lied = true;
      reportedOutcome = 'success';
      const trueFood = fx.resources?.food ?? 0;
      const exaggeratedFood = trueFood + Math.max(30, Math.round(trueFood * 0.6) + 15);
      reportedFx = {
        ...reportedFx,
        resources: {
          ...(reportedFx.resources ?? {}),
          food: exaggeratedFood,
        },
      };
    }
  }

  return { lied, reportedOutcome, reportedFx };
}

function applySetPieceEffects(
  state: GameState,
  delegate: Character | undefined,
  fx: Effects,
  reportedFx: Effects,
): void {
  applyResources(state.resources, fx.resources);
  applyResources(state.believed, reportedFx.resources);

  if (delegate && fx.delegate) {
    if (fx.delegate.power) delegate.power = clamp(delegate.power + fx.delegate.power, 0, 100);
    if (fx.delegate.favor) delegate.favor = clamp(delegate.favor + fx.delegate.favor, -100, 100);
    if (fx.delegate.ambition) {
      delegate.traits.ambition = clamp(delegate.traits.ambition + fx.delegate.ambition, 0, 100);
    }
  }
}

function recordSetPieceResolution(
  state: GameState,
  def: SetPieceDef,
  quarryOption: SetPieceOptionDef,
  planOption: SetPieceOptionDef,
  delegate: Character | undefined,
  details: {
    diverted: boolean;
    outcome: Outcome;
    reportedOutcome: Outcome;
    lied: boolean;
    fx: Effects;
    reportedFx: Effects;
  },
): void {
  if (!delegate || (!details.lied && !details.diverted)) return;
  state.resolutions.push({
    turn: state.turn,
    instanceId: `setpiece:${def.id}:${state.turn}`,
    briefingId: def.id,
    orderedOptionId: quarryOption.id,
    executedOptionId: planOption.id,
    delegateId: delegate.id,
    misunderstood: false,
    diverted: details.diverted,
    outcome: details.outcome,
    reportedOutcome: details.reportedOutcome,
    lied: details.lied,
    trueEffects: details.fx,
    reportedEffects: details.reportedFx,
    exposed: false,
  });
}

function formatSetPieceLogText(
  state: GameState,
  def: SetPieceDef,
  quarryOption: SetPieceOptionDef,
  sel: DelegateSelection,
  reportedOutcome: Outcome,
  chiefInjured: boolean,
  lied: boolean,
): string {
  const leaderName = sel.finalIsChief ? state.leaderName : (sel.delegate?.name ?? 'The hunters');
  let resultText: string;
  if (def.id === 'the-great-hunt') {
    const quarryName = quarryOption.id;
    resultText =
      reportedOutcome === 'success'
        ? `${leaderName} led the hunt to a triumphant kill of ${quarryName}. Meat fills the camp.`
        : reportedOutcome === 'partial'
          ? `The hunt for ${quarryName} met hard resistance. Some meat was taken, but at great cost.`
          : `The hunt for ${quarryName} failed to bring down the beasts.`;
  } else {
    resultText =
      reportedOutcome === 'success'
        ? `${leaderName} successfully completed ${def.title}.`
        : reportedOutcome === 'partial'
          ? `${leaderName} partially completed ${def.title}.`
          : `${leaderName} failed in ${def.title}.`;
  }

  const injuryText = chiefInjured ? ' You suffered severe wounds from the thrashing quarry.' : '';
  const boastText = lied
    ? ` ${sel.delegate?.name ?? 'The leader'} boasts: "A magnificent kill! The winter stores overflow!"`
    : '';

  return `${resultText}${injuryText}${boastText}`;
}

export function resolveSetPiece(
  state: GameState,
  rng: Rng,
  def: SetPieceDef,
  active: ActiveSetPiece,
): SetPieceResolution {
  if (def.clanMeet) {
    lapseMeet(state, active);
    return active.resolution!;
  }
  if (def.id === 'war-party') {
    return resolveWarSetPiece(state, def, active);
  }

  const chosenOptions = gatherChosenOptions(state, def, active);
  const quarryOption = chosenOptions[0]!;
  const planOption = chosenOptions[1] ?? quarryOption;
  const sel = pickSetPieceDelegate(state, active, quarryOption, planOption);

  // Pipeline: Gate 1 (Interpretation / Misunderstanding)
  const misunderstood = checkMisunderstood(rng, chosenOptions, sel);
  // Pipeline: Gate 2 (Motivator diversion)
  const diverted = checkDiverted(rng, sel.delegate);
  // Pipeline: Gate 3 (Execution)
  const outcome = executeSetPiece(rng, chosenOptions, sel, misunderstood, diverted);
  // Effects and chief injury
  const { fx, chiefInjured } = computeSetPieceEffects(
    state,
    rng,
    chosenOptions,
    sel,
    outcome,
    diverted,
  );
  // Pipeline: Gate 4 (Reporting and Delegate Lying)
  const { lied, reportedOutcome, reportedFx } = computeReportedOutcome(rng, sel, outcome, fx);

  // Apply true and reported effects
  applySetPieceEffects(state, sel.delegate, fx, reportedFx);
  // Record into state.resolutions for census exposure if lied or diverted
  recordSetPieceResolution(state, def, quarryOption, planOption, sel.delegate, {
    diverted,
    outcome,
    reportedOutcome,
    lied,
    fx,
    reportedFx,
  });

  state.log.push({
    turn: state.turn,
    kind: 'report',
    text: formatSetPieceLogText(state, def, quarryOption, sel, reportedOutcome, chiefInjured, lied),
    characterId: sel.finalIsChief ? undefined : sel.delegate?.id,
  });

  return {
    outcome,
    reportedOutcome,
    trueEffects: fx,
    reportedEffects: reportedFx,
    misunderstood,
    diverted,
    lied,
    chiefInjured,
  };
}

export function reduceSetPieceChoice(
  state: GameState,
  rng: Rng,
  action: Extract<Action, { type: 'setPieceChoice' }>,
): boolean {
  if (!state.setPiece) return false;
  if (action.stepIndex !== state.setPiece.stepIndex) return false;
  const def = getSetPiece(state.setPiece.defId);
  if (!def) return false;
  const step = getSetPieceStep(state, def, action.stepIndex) ?? def.steps[action.stepIndex];
  if (!step) return false;
  const option = step.options.find((o) => o.id === action.optionId);
  if (!option) return false;

  if (def.clanMeet) {
    return reduceMeetChoice(
      state,
      def,
      state.setPiece,
      action.stepIndex,
      action.optionId,
      action.roleCharacterId,
    );
  }

  // Validate roleCharacterId if specified
  if (action.roleCharacterId !== undefined && action.roleCharacterId !== 'chief') {
    const char = state.characters.find((c) => c.id === action.roleCharacterId && c.alive);
    if (!char) return false;
  }

  state.setPiece.choices[action.stepIndex] = {
    optionId: action.optionId,
    roleCharacterId: action.roleCharacterId,
  };

  noteHuntParty(state, def.id);
  const isLastStep = action.stepIndex >= def.steps.length - 1;
  const isPenultimateStep = action.stepIndex === def.steps.length - 2;

  if (isPenultimateStep && def.steps[def.steps.length - 1]?.id === 'resolution') {
    const resolution = resolveSetPiece(state, rng, def, state.setPiece);
    state.setPiece.resolution = resolution;
    state.setPiece.stepIndex = action.stepIndex + 1;
    return true;
  }

  if (isLastStep) {
    if (!state.setPiece.resolution) {
      resolveSetPiece(state, rng, def, state.setPiece);
    }
    state.setPiece = undefined;
    return true;
  }

  state.setPiece.stepIndex = action.stepIndex + 1;
  return true;
}
