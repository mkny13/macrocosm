import {
  getMotivator,
  getSetPiece,
  type SetPieceDef,
  type SetPieceStepDef,
} from '../content/index.ts';
import { effectiveCompetence, living } from './characters.ts';
import { matchesCondition, yearOf } from './game.ts';
import { applyResources, mergeEffects } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import { fill } from './text.ts';
import type {
  Action,
  ActiveSetPiece,
  Effects,
  GameState,
  Office,
  Outcome,
  SetPieceResolution,
} from './types.ts';

export function canTriggerSetPiece(state: GameState, def: SetPieceDef): boolean {
  if (state.setPiece) return false;
  if (def.era !== state.era) return false;
  if (state.world?.travel) return false;
  const year = yearOf(state.turn);
  const flag = `setpiece:${def.id}:${year}`;
  if (state.flags.includes(flag)) return false;
  return matchesCondition(state, def.when);
}

export function triggerSetPiece(state: GameState, _rng: Rng, defId = 'the-great-hunt'): void {
  const year = yearOf(state.turn);
  const flag = `setpiece:${defId}:${year}`;
  if (!state.flags.includes(flag)) {
    state.flags.push(flag);
  }
  state.setPiece = {
    defId,
    stepIndex: 0,
    choices: {},
  };
  const hunter = living(state).find((c) => c.office === 'huntmaster');
  const hunterName = hunter?.name ?? 'The huntmaster';
  state.log.push({
    turn: state.turn,
    kind: 'season',
    text: `The Great Hunt begins: ${hunterName} calls the hunters together under the late summer sun.`,
    characterId: hunter?.id,
  });
}

export function getSetPieceStep(
  state: GameState,
  def: SetPieceDef,
  stepIndex: number,
): SetPieceStepDef | undefined {
  const step = def.steps[stepIndex];
  if (!step) return undefined;
  const hunter = living(state).find((c) => c.office === 'huntmaster');
  const hunterName = hunter?.name ?? 'The huntmaster';
  const prompt = fill(step.prompt, state).replace('{hunter}', hunterName);
  return {
    ...step,
    prompt,
  };
}

export function resolveSetPiece(
  state: GameState,
  rng: Rng,
  def: SetPieceDef,
  active: ActiveSetPiece,
): SetPieceResolution {
  const quarryStep = def.steps[0];
  const planStep = def.steps[1];
  const fallbackQuarry = quarryStep?.options[0];
  const fallbackPlan = planStep?.options[0];
  const quarryOption =
    quarryStep?.options.find((o) => o.id === active.choices[0]?.optionId) ?? fallbackQuarry;
  const planOption =
    planStep?.options.find((o) => o.id === active.choices[1]?.optionId) ?? fallbackPlan;

  if (!quarryOption || !planOption) {
    throw new Error(`Incomplete set piece configuration for ${def.id}`);
  }

  const roleId = active.choices[1]?.roleCharacterId;
  const isChief = !roleId || roleId === 'chief';
  const delegate = !isChief ? living(state).find((c) => c.id === roleId) : undefined;
  const hunter = living(state).find((c) => c.office === 'huntmaster');

  // Pipeline: Gate 1 (Interpretation / Misunderstanding)
  let misunderstood = false;
  if (delegate) {
    const comp = effectiveCompetence(delegate, planOption.delegates as Office[]);
    const clarity = Math.round((quarryOption.clarity + planOption.clarity) / 2);
    const understandOdds = clamp(Math.round(30 + clarity * 0.4 + comp * 0.4), 5, 98);
    misunderstood = !rng.chance(understandOdds);
  }

  // Pipeline: Gate 2 (Motivator diversion)
  let diverted = false;
  if (delegate) {
    const mDef = getMotivator(delegate.motivator);
    const restless = delegate.traits.ambition - delegate.traits.loyalty;
    const divertChance =
      mDef.canDivert && restless > 20
        ? clamp(Math.round(restless / 2 + delegate.power / 5 - delegate.fear / 4), 0, 60)
        : 0;
    diverted = rng.chance(divertChance);
  }

  // Pipeline: Gate 3 (Execution)
  const difficulty = Math.round((quarryOption.difficulty + planOption.difficulty) / 2);
  const effectiveComp = isChief
    ? 75
    : effectiveCompetence(delegate!, planOption.delegates as Office[]);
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

  // Effects determination
  let fx: Effects = mergeEffects(quarryOption[outcome], planOption[outcome]);
  let chiefInjured = false;

  if (isChief) {
    if (outcome === 'success') {
      fx = mergeEffects(fx, { resources: { cohesion: 12 } });
    } else {
      const injuryRisk = quarryOption.riskyRole || planOption.riskyRole ? 45 : 20;
      if (rng.chance(injuryRisk)) {
        chiefInjured = true;
        if (!state.flags.includes('chief-injured')) {
          state.flags.push('chief-injured');
        }
        fx = mergeEffects(fx, { resources: { cohesion: -3 } });
      }
    }
  } else if (delegate) {
    if (outcome === 'success') {
      fx = mergeEffects(fx, { delegate: { favor: 4, power: 1 } });
    } else if (
      (outcome === 'failure' || outcome === 'partial') &&
      (quarryOption.riskyRole || planOption.riskyRole)
    ) {
      if (rng.chance(25)) {
        fx = mergeEffects(fx, { resources: { warriors: -1 } });
      }
    }
  }

  // Pipeline: Gate 4 (Reporting and Hunter Lying)
  // Per core game philosophy: advisors lie only about bad outcomes to claim success
  let lied = false;
  let reportedOutcome: Outcome = outcome;
  let reportedFx: Effects = {
    ...fx,
    resources: fx.resources ? { ...fx.resources } : undefined,
    delegate: fx.delegate ? { ...fx.delegate } : undefined,
  };

  if (hunter && outcome !== 'success') {
    const lieOdds = clamp(
      Math.round(
        (100 - hunter.traits.honesty) * 0.7 + hunter.fear * 0.3 - hunter.traits.loyalty * 0.1,
      ),
      0,
      90,
    );
    if (rng.chance(lieOdds)) {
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

  // Apply true and reported effects
  applyResources(state.resources, fx.resources);
  applyResources(state.believed, reportedFx.resources);

  if (delegate && fx.delegate) {
    if (fx.delegate.power) delegate.power = clamp(delegate.power + fx.delegate.power, 0, 100);
    if (fx.delegate.favor) delegate.favor = clamp(delegate.favor + fx.delegate.favor, -100, 100);
    if (fx.delegate.ambition)
      delegate.traits.ambition = clamp(delegate.traits.ambition + fx.delegate.ambition, 0, 100);
  }

  // Logging
  const leaderName = isChief ? state.leaderName : (delegate?.name ?? 'The hunters');
  const huntText =
    outcome === 'success'
      ? `${leaderName} led the hunt to a triumphant kill of ${quarryOption.id}. Meat fills the camp.`
      : outcome === 'partial'
        ? `The hunt for ${quarryOption.id} met hard resistance. Some meat was taken, but at great cost.`
        : `The hunt for ${quarryOption.id} failed to bring down the beasts.`;
  const injuryText = chiefInjured ? ' You suffered severe wounds from the thrashing quarry.' : '';
  const lieText = lied
    ? ` ${hunter?.name ?? 'The hunter'} boasts: "A magnificent kill! The winter stores overflow!"`
    : '';

  state.log.push({
    turn: state.turn,
    kind: 'report',
    text: `${huntText}${injuryText}${lieText}`,
    characterId: delegate?.id ?? hunter?.id,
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
  const step = def.steps[action.stepIndex];
  if (!step) return false;
  const option = step.options.find((o) => o.id === action.optionId);
  if (!option) return false;

  // Validate roleCharacterId if specified
  if (action.roleCharacterId !== undefined && action.roleCharacterId !== 'chief') {
    const char = state.characters.find((c) => c.id === action.roleCharacterId && c.alive);
    if (!char) return false;
  }

  if (action.stepIndex === 0) {
    state.setPiece.choices[0] = { optionId: action.optionId };
    state.setPiece.stepIndex = 1;
    return true;
  }

  if (action.stepIndex === 1) {
    state.setPiece.choices[1] = {
      optionId: action.optionId,
      roleCharacterId: action.roleCharacterId,
    };
    const resolution = resolveSetPiece(state, rng, def, state.setPiece);
    state.setPiece.resolution = resolution;
    state.setPiece.stepIndex = 2;
    return true;
  }

  if (action.stepIndex === 2) {
    state.setPiece.choices[2] = { optionId: action.optionId };
    state.setPiece = undefined;
    return true;
  }

  return false;
}
