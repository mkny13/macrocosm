import type { SetPieceDef, SetPieceStepDef } from '../content/index.ts';
import { advisorLieOdds, byId, effectiveCompetence, reinOf } from './characters.ts';
import {
  CLAN_FEELING_MAX,
  CLAN_FEELING_MIN,
  CLAN_SIZE_MIN,
  clanIdentity,
  clanName,
  clanStreamSeed,
  recordClanMemory,
} from './clans.ts';
import { log, yearOf } from './log.ts';
import { revealPlace } from './places.ts';
import { applyResources, mergeEffects } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { wound } from './succession.ts';
import { fill } from './text.ts';
import type {
  ActiveSetPiece,
  Character,
  Effects,
  GameState,
  Outcome,
  SetPieceResolution,
  WarObjective,
  WarPosture,
} from './types.ts';

export const WAR_MIN_WARRIORS = 5;
export const WAR_SETPIECE_ID = 'war-party';
export const BREAK_RECOVERY_SEASONS = 16;

const POSTURES: readonly WarPosture[] = ['hold', 'feint', 'strike'];

const FOG_HINTS: Record<WarPosture, string> = {
  hold: 'Scouts whisper their vanguard is massing to charge.',
  feint: 'Scouts report their line is stretched thin along the ridge.',
  strike: 'Scouts say their camp sits unformed and open.',
};

/** Deterministic Rng stream for war; isolated from `state.rng` so non-war games replay identically. */
export function warRng(seed: number, turn: number, salt = 0): Rng {
  return Rng.fromSeed(
    (clanStreamSeed(seed) ^
      0x77617221 ^
      Math.imul(turn + 1, 0x85ebca6b) ^
      Math.imul(salt + 1, 0xc2b2ae35)) |
      0,
  );
}

/** Whether the chief can wage war against `clanId` right now. */
export function canWageWar(
  state: GameState,
  clanId: string,
  commanderId?: string | 'chief',
): boolean {
  if (state.era !== 'tribal' || state.setPiece || state.world?.travel) return false;
  if (!state.clans?.met.includes(clanId)) return false;
  const clan = state.clans.truth[clanId];
  if (!clan || clan.status === 'joined' || clan.status === 'gone') return false;
  if (state.war && yearOf(state.war.turn) === yearOf(state.turn)) return false;
  if (state.resources.warriors < WAR_MIN_WARRIORS) return false;
  if (commanderId !== undefined && commanderId !== 'chief') {
    const cmd = byId(state, commanderId);
    if (!cmd?.alive) return false;
  }
  return true;
}

/** Starts a war expedition and opens the `war-party` set piece. */
export function startWar(
  state: GameState,
  clanId: string,
  objective: WarObjective,
  commanderId: string | 'chief',
): boolean {
  if (!canWageWar(state, clanId, commanderId)) return false;
  state.war = {
    clanId,
    objective,
    commanderId,
    turn: state.turn,
    deviations: 0,
  };
  state.setPiece = {
    defId: WAR_SETPIECE_ID,
    stepIndex: 0,
    choices: {},
    clanId,
  };
  const targetName = clanName(state, clanId);
  const cmdName =
    commanderId === 'chief'
      ? state.leaderName
      : (byId(state, commanderId)?.name ?? 'The commander');
  const objPhrase =
    objective === 'raid'
      ? `to raid ${targetName}`
      : objective === 'grounds'
        ? `to seize the hunting grounds of ${targetName}`
        : `to break ${targetName} once and for all`;
  log(
    state,
    'season',
    `${cmdName} marshals the spears ${objPhrase}.`,
    commanderId === 'chief' ? undefined : commanderId,
  );
  return true;
}

function trueGroundFor(seed: number, warTurn: number, stepIndex: number): WarPosture {
  return warRng(seed, warTurn, stepIndex + 10).pick([...POSTURES]);
}

function fogReadingFor(seed: number, warTurn: number, stepIndex: number): WarPosture {
  const rng = warRng(seed, warTurn, stepIndex + 20);
  const truth = trueGroundFor(seed, warTurn, stepIndex);
  if (rng.chance(65)) return truth;
  return rng.pick(POSTURES.filter((p) => p !== truth));
}

/** Fills war set-piece step text with target clan and fogged scout reading. */
export function warStepPrompt(
  state: GameState,
  step: SetPieceStepDef,
  stepIndex: number,
): SetPieceStepDef {
  const clanId = state.war?.clanId ?? state.setPiece?.clanId;
  const cmdId = state.war?.commanderId;
  const cmd = cmdId && cmdId !== 'chief' ? byId(state, cmdId) : undefined;
  let prompt = fill(step.prompt, state, cmd, clanId);
  if (stepIndex < 2 && state.war) {
    const reading = fogReadingFor(state.seed, state.war.turn, stepIndex);
    prompt = `${prompt} ${FOG_HINTS[reading]}`;
  }
  return { ...step, prompt };
}

function maybeDeviate(
  ordered: WarPosture,
  trueGround: WarPosture,
  commander: Character | undefined,
  rng: Rng,
): WarPosture {
  if (!commander) return ordered;
  const rein = reinOf(commander);
  if (rein <= 20) return ordered;
  const devOdds = Math.round(((rein - 20) * 75) / 80);
  if (!rng.chance(devOdds)) return ordered;

  const others = POSTURES.filter((p) => p !== ordered);
  if (ordered !== 'strike' && rng.chance(commander.traits.ambition)) return 'strike';
  if (
    commander.traits.competence >= 55 &&
    trueGround !== ordered &&
    rng.chance(commander.traits.competence)
  ) {
    return trueGround;
  }
  return rng.pick(others);
}

function raidEffects(state: GameState, clanId: string, outcome: Outcome): Effects {
  const targetName = clanName(state, clanId);
  if (outcome === 'success') {
    recordClanMemory(state, clanId, 'raid', `${state.tribeName} raided ${targetName}.`, 12);
    return { resources: { food: 25 } };
  }
  if (outcome === 'partial') {
    recordClanMemory(state, clanId, 'raid', `${state.tribeName} raided ${targetName}.`, 8);
    return { resources: { food: 12, warriors: -1 } };
  }
  recordClanMemory(state, clanId, 'raid', `${state.tribeName} tried to raid ${targetName}.`, 6);
  return { resources: { warriors: -2 } };
}

function groundsEffects(
  state: GameState,
  clanId: string,
  outcome: Outcome,
  cmdName: string,
  rng: Rng,
): Effects {
  const targetName = clanName(state, clanId);
  const clan = state.clans.truth[clanId];
  if (outcome === 'success') {
    if (clan) {
      const takenPlaceId = clan.placeId;
      revealPlace(state, takenPlaceId, cmdName, rng);
      const grounds = state.world.huntingGrounds ?? [];
      if (!grounds.includes(takenPlaceId)) {
        state.world.huntingGrounds = [...grounds, takenPlaceId];
      }
      if (clan.identity) {
        const remaining = clan.identity.range.filter((p) => p !== takenPlaceId);
        if (remaining.length > 0) {
          clan.identity.range = remaining;
          clan.placeId = rng.pick(remaining);
        }
      } else {
        const alt = (clanIdentity(state, clanId)?.range ?? []).filter((p) => p !== takenPlaceId);
        if (alt.length > 0) clan.placeId = rng.pick(alt);
      }
    }
    recordClanMemory(
      state,
      clanId,
      'raid',
      `${state.tribeName} drove ${targetName} from their hunting grounds.`,
      20,
    );
    if (clan) clan.feeling = clamp(clan.feeling - 15, CLAN_FEELING_MIN, CLAN_FEELING_MAX);
    return { resources: { food: 20 } };
  }
  if (outcome === 'partial') {
    if (clan) revealPlace(state, clan.placeId, cmdName, rng);
    recordClanMemory(
      state,
      clanId,
      'raid',
      `${state.tribeName} contested ${targetName}'s hunting grounds.`,
      15,
    );
    return { resources: { food: 10, warriors: -1 } };
  }
  recordClanMemory(
    state,
    clanId,
    'raid',
    `${state.tribeName} failed to take ${targetName}'s hunting grounds.`,
    10,
  );
  return { resources: { warriors: -2 } };
}

function breakEffects(state: GameState, clanId: string, outcome: Outcome): Effects {
  const targetName = clanName(state, clanId);
  const clan = state.clans.truth[clanId];
  if (outcome === 'success') {
    if (clan) {
      clan.size = Math.max(CLAN_SIZE_MIN, Math.floor(clan.size / 2));
      clan.brokenUntil = state.turn + BREAK_RECOVERY_SEASONS;
    }
    if (state.clans.rivalId === clanId) {
      state.rivalStrength = 0;
      delete state.clans.rivalId;
    }
    recordClanMemory(
      state,
      clanId,
      'raid',
      `${state.tribeName} broke ${targetName} in battle.`,
      20,
    );
    return { resources: { cohesion: 5 } };
  }
  if (outcome === 'partial') {
    if (clan)
      clan.size = Math.max(CLAN_SIZE_MIN, clan.size - Math.max(3, Math.floor(clan.size / 4)));
    if (state.clans.rivalId === clanId) {
      state.rivalStrength = Math.max(0, Math.floor(state.rivalStrength / 2));
    }
    recordClanMemory(state, clanId, 'raid', `${state.tribeName} struck ${targetName} hard.`, 15);
    return { resources: { warriors: -2 } };
  }
  recordClanMemory(
    state,
    clanId,
    'raid',
    `${state.tribeName} marched on ${targetName} and was thrown back.`,
    10,
  );
  return { resources: { warriors: -3, cohesion: -3 } };
}

function objectiveEffects(
  state: GameState,
  clanId: string,
  objective: WarObjective,
  outcome: Outcome,
  cmdName: string,
  rng: Rng,
): Effects {
  if (objective === 'raid') return raidEffects(state, clanId, outcome);
  if (objective === 'grounds') return groundsEffects(state, clanId, outcome, cmdName, rng);
  return breakEffects(state, clanId, outcome);
}

function applyCommanderEffects(
  state: GameState,
  commander: Character | undefined,
  isChief: boolean,
  outcome: Outcome,
  fx: Effects,
  rng: Rng,
): { fx: Effects; chiefInjured: boolean } {
  if (isChief) {
    if (outcome === 'success') {
      return { fx: mergeEffects(fx, { resources: { cohesion: 12 } }), chiefInjured: false };
    }
    if (rng.chance(outcome === 'failure' ? 45 : 25)) {
      wound(state);
      if (!state.flags.includes('chief-injured')) state.flags.push('chief-injured');
      return { fx: mergeEffects(fx, { resources: { cohesion: -3 } }), chiefInjured: true };
    }
    return { fx, chiefInjured: false };
  }
  if (!commander) return { fx, chiefInjured: false };
  const delegateFx =
    outcome === 'success'
      ? { power: 6, favor: 5 }
      : outcome === 'partial'
        ? { power: 2, favor: 1 }
        : { favor: -4 };
  return { fx: mergeEffects(fx, { delegate: delegateFx }), chiefInjured: false };
}

function buildWarReport(
  reportedOutcome: Outcome,
  lied: boolean,
  targetName: string,
  cmdName: string,
  isChief: boolean,
  chiefInjured: boolean,
): string {
  const injuryNote = chiefInjured ? ' You took a grave wound in the melee.' : '';
  if (isChief) {
    if (reportedOutcome === 'success')
      return `You led the spears to victory against ${targetName}.${injuryNote}`;
    if (reportedOutcome === 'partial')
      return `The clash with ${targetName} was hard-fought and costly.${injuryNote}`;
    return `The spears were driven back by ${targetName}.${injuryNote}`;
  }
  if (lied) {
    return `${cmdName} reports from the war against ${targetName}: "We carried the day and took rich spoils."`;
  }
  if (reportedOutcome === 'success') {
    return `${cmdName} reports from the war against ${targetName}: "We broke their line and returned in triumph."`;
  }
  if (reportedOutcome === 'partial') {
    return `${cmdName} reports from the war against ${targetName}: "The fight was bitter and we paid in blood."`;
  }
  return `${cmdName} reports from the war against ${targetName}: "Their line held; we could not break them."`;
}

function rollWarOutcome(
  state: GameState,
  war: NonNullable<GameState['war']>,
  commander: Character | undefined,
  isChief: boolean,
  matches: number,
  rng: Rng,
): Outcome {
  const comp =
    isChief || !commander ? 75 : effectiveCompetence(commander, ['warleader', 'huntmaster'], false);
  const clan = state.clans.truth[war.clanId];
  const objDiff = war.objective === 'raid' ? 40 : war.objective === 'grounds' ? 50 : 60;
  const clanSizeMod = clamp(Math.floor(((clan?.size ?? 15) - 15) / 3), -5, 15);
  const groundMod = matches === 2 ? 20 : matches === 0 ? -20 : 0;
  const successOdds = clamp(50 + comp - objDiff - clanSizeMod + groundMod, 10, 90);
  const partialOdds = clamp(25, 0, 100 - successOdds);
  const roll = rng.int(1, 100);
  if (roll <= successOdds) return 'success';
  return roll <= successOdds + partialOdds ? 'partial' : 'failure';
}

function executePostureSteps(
  state: GameState,
  war: NonNullable<GameState['war']>,
  active: ActiveSetPiece,
  commander: Character | undefined,
  isChief: boolean,
): { ordered0: WarPosture; exec0: WarPosture; matches: number } {
  const ordered0 = (active.choices[0]?.optionId ?? 'hold') as WarPosture;
  const ordered1 = (active.choices[1]?.optionId ?? 'hold') as WarPosture;
  const truth0 = trueGroundFor(state.seed, war.turn, 0);
  const truth1 = trueGroundFor(state.seed, war.turn, 1);
  const exec0 = isChief
    ? ordered0
    : maybeDeviate(ordered0, truth0, commander, warRng(state.seed, war.turn, 30));
  const exec1 = isChief
    ? ordered1
    : maybeDeviate(ordered1, truth1, commander, warRng(state.seed, war.turn, 31));
  if (exec0 !== ordered0) war.deviations += 1;
  if (exec1 !== ordered1) war.deviations += 1;
  war.executed = [exec0, exec1];
  const matches = (exec0 === truth0 ? 1 : 0) + (exec1 === truth1 ? 1 : 0);
  return { ordered0, exec0, matches };
}

function reportedWarEffects(fx: Effects, lied: boolean): Effects {
  const delegate = fx.delegate ? { ...fx.delegate } : undefined;
  if (!lied) {
    return {
      ...fx,
      resources: fx.resources ? { ...fx.resources } : undefined,
      delegate,
    };
  }
  return {
    ...fx,
    resources: {
      ...(fx.resources ?? {}),
      food: Math.max(15, (fx.resources?.food ?? 0) + 15),
      warriors: 0,
    },
    delegate,
  };
}

/** Resolves the `war-party` set piece using fog, commander leash, and objective outcomes. */
export function resolveWarSetPiece(
  state: GameState,
  def: SetPieceDef,
  active: ActiveSetPiece,
): SetPieceResolution {
  const war = state.war;
  if (!war) throw new Error('resolveWarSetPiece called without active state.war');

  const rng = warRng(state.seed, war.turn, 99);
  const commander = war.commanderId === 'chief' ? undefined : byId(state, war.commanderId);
  const isChief = war.commanderId === 'chief' || !commander;
  const cmdName = isChief ? state.leaderName : commander.name;

  const { ordered0, exec0, matches } = executePostureSteps(state, war, active, commander, isChief);
  const outcome = rollWarOutcome(state, war, commander, isChief, matches, rng);
  const baseFx = objectiveEffects(state, war.clanId, war.objective, outcome, cmdName, rng);
  const { fx, chiefInjured } = applyCommanderEffects(
    state,
    commander,
    isChief,
    outcome,
    baseFx,
    rng,
  );

  const lied =
    !isChief &&
    Boolean(commander && outcome !== 'success' && rng.chance(advisorLieOdds(commander)));
  const reportedOutcome: Outcome = lied ? 'success' : outcome;
  const reportedFx = reportedWarEffects(fx, lied);

  applyResources(state.resources, fx.resources);
  applyResources(state.believed, reportedFx.resources);

  if (!isChief && commander && fx.delegate) {
    if (fx.delegate.power) commander.power = clamp(commander.power + fx.delegate.power, 0, 100);
    if (fx.delegate.favor) commander.favor = clamp(commander.favor + fx.delegate.favor, -100, 100);
  }

  const diverted = war.deviations > 0;
  if (!isChief && commander && (lied || diverted)) {
    state.resolutions.push({
      turn: state.turn,
      instanceId: `setpiece:${def.id}:${state.turn}`,
      briefingId: def.id,
      orderedOptionId: ordered0,
      executedOptionId: exec0,
      delegateId: commander.id,
      misunderstood: false,
      diverted,
      outcome,
      reportedOutcome,
      lied,
      trueEffects: fx,
      reportedEffects: reportedFx,
      exposed: false,
    });
  }

  log(
    state,
    'report',
    buildWarReport(
      reportedOutcome,
      lied,
      clanName(state, war.clanId),
      cmdName,
      isChief,
      chiefInjured,
    ),
    isChief ? undefined : commander?.id,
  );

  return {
    outcome,
    reportedOutcome,
    trueEffects: fx,
    reportedEffects: reportedFx,
    misunderstood: false,
    diverted,
    lied,
    chiefInjured,
  };
}
