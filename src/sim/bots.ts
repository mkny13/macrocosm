import {
  type BRIEFINGS,
  findBriefing,
  getBuildDef,
  getSetPiece,
  getStandingDirective,
} from '../content/index.ts';
import { hasOffice, sameSeat } from '../engine/characters.ts';
import { fittingClans } from '../engine/clans.ts';
import { crisisPending, isCoupLoss } from '../engine/crisis.ts';
import { canAdoptCustom } from '../engine/customs.ts';
import { reduce } from '../engine/game.ts';
import { isHarvestBeat, yearOfState } from '../engine/log.ts';
import { POLITIES, polityAdvisorStances } from '../engine/polity.ts';
import { Rng } from '../engine/rng.ts';
import { getSetPieceStep } from '../engine/setpiece.ts';
import { successionPending } from '../engine/succession.ts';
import type { Action, BuildKind, Character, GameState, Office, Polity } from '../engine/types.ts';
import { canWageWar, WAR_MIN_WARRIORS, WAR_SETPIECE_ID } from '../engine/war.ts';

// Simple automated players, used by tests and the balance simulator.
// They see the same information as a human: never `traits`, only `perceived`.

export type Bot = (state: GameState, rng: Rng) => Action[];

export function botSetPieceActions(state: GameState, rng: Rng, isSensible: boolean): Action[] {
  if (!state.setPiece) return [];
  const def = getSetPiece(state.setPiece.defId);
  // Bots do not haggle: a trading meet lapses at season end.
  if (!def || def.clanMeet) return [];
  const actions: Action[] = [];
  let currentStep = state.setPiece.stepIndex;

  // Step 0: Quarry
  if (currentStep === 0) {
    const step0 = getSetPieceStep(state, def, 0) ?? def.steps[0]!;
    let opt0: (typeof step0.options)[number];
    if (isSensible) {
      const here = state.world?.believed?.[state.world.here];
      const game = here?.traits.game ?? 50;
      if (game >= 65 && step0.options.some((o) => o.id === 'aurochs')) {
        opt0 = step0.options.find((o) => o.id === 'aurochs')!;
      } else if (game >= 35 && step0.options.some((o) => o.id === 'ibex')) {
        opt0 = step0.options.find((o) => o.id === 'ibex')!;
      } else {
        opt0 = step0.options.find((o) => o.id === 'gazelle') ?? step0.options[0]!;
      }
    } else {
      opt0 = rng.pick(step0.options);
    }
    actions.push({
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: opt0.id,
    });
    currentStep = 1;
  }

  // Step 1: Plan and Role
  if (currentStep === 1) {
    const step1 = getSetPieceStep(state, def, 1) ?? def.steps[1]!;
    const council = state.characters.filter((c) => c.alive);
    const opt1 = isSensible
      ? (step1.options.find((o) => o.id === 'ambush') ?? step1.options[0]!)
      : rng.pick(step1.options);
    let roleCharacterId: string | undefined;
    if (def.id === 'war-party') {
      // The war's commander holds the front at the clash (the chief when leading in person).
      roleCharacterId = state.war?.commanderId ?? 'chief';
    } else if (isSensible) {
      if (state.believed.cohesion < 50 && !state.flags.includes('chief-injured')) {
        roleCharacterId = 'chief';
      } else {
        const hm = council.find((c) => hasOffice(c, 'huntmaster') && !c.burnout);
        roleCharacterId = hm?.id ?? council[0]?.id ?? 'chief';
      }
    } else {
      roleCharacterId =
        council.length === 0 || rng.chance(40) ? 'chief' : (rng.pick(council)?.id ?? 'chief');
    }
    actions.push({
      type: 'setPieceChoice',
      stepIndex: 1,
      optionId: opt1.id,
      roleCharacterId,
    });
    currentStep = 2;
  }

  // Step 2: Resolution
  if (currentStep === 2) {
    const step2 = def.steps[2]!;
    const opt2 = step2.options[0]!;
    actions.push({
      type: 'setPieceChoice',
      stepIndex: 2,
      optionId: opt2.id,
    });
  }

  return actions;
}

function pickPolity(state?: GameState, rng?: Rng): Polity | undefined {
  if (rng) return rng.pick([...POLITIES]);
  if (!state) return undefined;
  const counts: Record<Polity, number> = { elders: 0, hereditary: 0, shrine: 0 };
  for (const st of polityAdvisorStances(state)) counts[st.favours]++;
  return POLITIES.slice().sort((a, b) => counts[b] - counts[a])[0];
}

/** Gives random orders to random council members; never treats anyone. */
function settlingAnswerAction(
  p: GameState['pending'][number],
  forceAllowed = false,
  rng?: Rng,
  state?: GameState,
): Action {
  const passed = p.settling!.passed;
  const choice = passed
    ? forceAllowed && rng && !rng.chance(75)
      ? 'drop'
      : 'settle'
    : forceAllowed && rng && rng.chance(50)
      ? 'force'
      : 'drop';
  const polity = choice === 'drop' ? undefined : pickPolity(state, rng);
  return {
    type: 'answerSettling',
    instanceId: p.instanceId,
    choice,
    ...(polity ? { polity } : {}),
  };
}

/** The sensible bot speaks for the candidate whose backer it perceives as most loyal. Believed values only. */
function sensibleSuccessionAnswer(state: GameState): Action {
  const p = successionPending(state)!;
  let best: number | null = null;
  let bestLoyalty = -1;
  p.succession!.candidates.forEach((c, i) => {
    const backer = state.characters.find((x) => x.id === c.backerId && x.alive);
    if (backer && backer.perceived.loyalty > bestLoyalty) {
      best = i;
      bestLoyalty = backer.perceived.loyalty;
    }
  });
  return { type: 'answerSuccession', instanceId: p.instanceId, speakFor: best };
}

/** The coup crisis, answered by sight only (believed values), when the sensible bot plays. */
function sensibleCrisisAnswer(state: GameState): Action {
  const p = crisisPending(state)!;
  const plotter = state.characters.find((c) => c.id === p.crisis?.plotterId);
  const others = state.characters.filter((c) => c.alive && c.id !== plotter?.id);
  const loyalSide = others.filter((c) => c.perceived.loyalty >= 50).length;
  const ours =
    20 +
    Math.floor(state.believed.cohesion / 4) +
    Math.floor(state.believed.warriors / 5) +
    loyalSide * 12;
  const theirs = plotter?.power ?? 50;
  return {
    type: 'answerCrisis',
    instanceId: p.instanceId,
    choice: ours > theirs ? 'fight' : 'bargain',
  };
}

const WAR_STRENGTH_MARGIN = 4; // warriors >= rivalStrength - margin: comfortably overmatched
/** Believed food below which the larders count as short. */
const WAR_SHORT_FOOD = 40;
/** Odds per season the sensible bot raids a hostile met clan when food is short. */
const WAR_RAID_ODDS = 25;
/** Odds per season the random bot tries any legal war action. */
const WAR_RANDOM_ODDS = 15;

/**
 * Every `wageWar` action the engine would accept right now. Legality itself
 * (met clan, warriors, no active war this year, no travel, no set piece) is
 * enforced by `canWageWar`.
 */
function legalWageWarActions(state: GameState): Action[] {
  const out: Action[] = [];
  const council = state.characters.filter((c) => c.alive);
  const commanders: (string | 'chief')[] = ['chief', ...council.map((c) => c.id)];
  for (const clanId of state.clans.met) {
    const t = state.clans.truth[clanId];
    if (!t || t.status === 'joined' || t.status === 'gone') continue;
    for (const objective of ['raid', 'grounds', 'break'] as const) {
      for (const commanderId of commanders) {
        const action: Action = { type: 'wageWar', clanId, objective, commanderId };
        if (canWageWar(state, clanId, commanderId)) out.push(action);
      }
    }
  }
  return out;
}

/** Break the raider when the band's warriors comfortably match its strength. */
function sensibleBreakAction(state: GameState, council: Character[]): Action | undefined {
  const raiderId = state.clans.rivalId;
  if (!raiderId) return undefined;
  const clan = state.clans.truth[raiderId];
  if (!clan || clan.status === 'joined' || clan.status === 'gone') return undefined;
  if (state.believed.warriors < state.rivalStrength - WAR_STRENGTH_MARGIN) return undefined;
  // The War Leader commands, or the chief leads in person when there is none.
  const warLeader = council.find((c) => hasOffice(c, 'warleader') && c.alive && !c.burnout);
  const commanderId = warLeader ? warLeader.id : 'chief';
  return canWageWar(state, raiderId, commanderId)
    ? { type: 'wageWar', clanId: raiderId, objective: 'break', commanderId }
    : undefined;
}

/**
 * Occasionally raid a hostile met clan when food is short. `raid` brings spoils
 * but risks warriors; the sensible bot only tries it when the larders are thin.
 */
function sensibleRaidAction(state: GameState, council: Character[], rng: Rng): Action | undefined {
  if (state.believed.warriors < WAR_MIN_WARRIORS) return undefined;
  if (state.believed.food >= WAR_SHORT_FOOD) return undefined;
  if (!rng.chance(WAR_RAID_ODDS)) return undefined;
  if (state.war && yearOfState({ ...state, turn: state.war.turn }) === yearOfState(state))
    return undefined;
  if (state.world?.travel) return undefined;
  const targets = fittingClans(state, 'angry');
  if (targets.length === 0) return undefined;
  const clanId = rng.pick(targets);
  const warLeader = council.find((c) => hasOffice(c, 'warleader') && c.alive && !c.burnout);
  const commanderId = warLeader ? warLeader.id : 'chief';
  return canWageWar(state, clanId, commanderId)
    ? { type: 'wageWar', clanId, objective: 'raid', commanderId }
    : undefined;
}

function warSetPieceActions(
  state: GameState,
  war: Extract<Action, { type: 'wageWar' }>,
  rng: Rng,
  isSensible: boolean,
): Action[] {
  const warState: GameState = {
    ...state,
    war: {
      clanId: war.clanId,
      objective: war.objective,
      commanderId: war.commanderId,
      turn: state.turn,
      deviations: 0,
    },
    setPiece: {
      defId: WAR_SETPIECE_ID,
      stepIndex: 0,
      choices: {},
      clanId: war.clanId,
    },
  };
  return botSetPieceActions(warState, rng, isSensible);
}

/**
 * After a commander deviated in last season's war, praise a victor and rebuke
 * a loser, so the hidden rein moves with how the chief held the leash.
 */
function sensibleWarReaction(state: GameState): Action | undefined {
  for (let i = state.resolutions.length - 1; i >= 0; i--) {
    const r = state.resolutions[i]!;
    if (r.turn < state.turn - 1) break;
    if (
      r.briefingId === 'war-party' &&
      r.diverted &&
      r.turn === state.turn - 1 &&
      state.characters.some((c) => c.id === r.delegateId && c.alive)
    ) {
      return {
        type: 'treat',
        characterId: r.delegateId,
        treatment: r.outcome === 'success' ? 'praise' : 'rebuke',
      };
    }
  }
  return undefined;
}

function sensibleWhisperAccused(state: GameState, council: Character[]): Character | undefined {
  for (let i = state.log.length - 1; i >= 0; i--) {
    const l = state.log[i]!;
    if (l.turn < state.turn - 1) break;
    if (l.turn !== state.turn - 1 || l.kind !== 'whisper' || !l.characterId) continue;
    const informant = council.find((c) => c.id === l.characterId);
    if (!informant || informant.perceived.honesty < 50) continue;
    const target = council.find((c) => c.id !== l.characterId && l.text.includes(`${c.name} `));
    if (target) return target;
  }
  return undefined;
}

export const randomBot: Bot = (state, rng) => {
  const succession = successionPending(state);
  if (succession) {
    const n = succession.succession!.candidates.length;
    const pick = rng.int(0, n);
    return [
      {
        type: 'answerSuccession',
        instanceId: succession.instanceId,
        speakFor: pick === n ? null : pick,
      },
    ];
  }
  const crisis = crisisPending(state);
  if (crisis) {
    return [
      {
        type: 'answerCrisis',
        instanceId: crisis.instanceId,
        choice: rng.pick(['fight', 'bargain', 'flee'] as const),
      },
    ];
  }
  const council = state.characters.filter((c) => c.alive);
  const spActions = botSetPieceActions(state, rng, false);
  const warActions: Action[] = [];
  if (rng.chance(WAR_RANDOM_ODDS)) {
    const legal = legalWageWarActions(state);
    const war = legal.length > 0 ? rng.pick(legal) : undefined;
    if (war && war.type === 'wageWar') {
      warActions.push(war, ...warSetPieceActions(state, war, rng, false));
    }
  }
  const pendingActions: Action[] = state.pending.flatMap((p): Action[] => {
    if (p.settling) return [settlingAnswerAction(p, true, rng)];
    if (p.candidates && p.candidates.length > 0) {
      return [
        { type: 'appoint', instanceId: p.instanceId, candidateId: rng.pick(p.candidates).id },
      ];
    }
    if (council.length === 0) return [];
    const options = p.options ?? findBriefing(p.briefingId)?.options ?? [];
    if (options.length === 0) return [];
    const opt = rng.pick(options);
    const delegate = rng.pick(council);
    return [
      {
        type: 'order',
        order: { instanceId: p.instanceId, optionId: opt.id, delegateId: delegate.id },
      },
    ];
  });
  return [...spActions, ...warActions, ...pendingActions];
};

const STANDING_PLAN = [
  { directiveId: 'ration-stores', office: 'elder' },
  { directiveId: 'recruit-warriors', office: 'warleader' },
  { directiveId: 'guard-camp', office: 'warleader' },
] as const;

/** Believed-only trigger for each standing order the sensible bot uses. */
function standingWanted(state: GameState, directiveId: string): boolean {
  if (directiveId === 'ration-stores') return state.believed.food < 100;
  if (directiveId === 'recruit-warriors') {
    return state.believed.warriors < Math.max(8, Math.floor(state.believed.population / 15));
  }
  // The rival's strength is hidden; a recently reported threat stands in for "strong".
  for (let i = state.log.length - 1; i >= 0; i--) {
    const l = state.log[i]!;
    if (l.turn < state.turn - 2) break;
    if (l.kind === 'threat') return true;
  }
  return false;
}

function directiveLoadCost(directiveId: string): number {
  try {
    return getStandingDirective(directiveId).loadCost;
  } catch {
    return 1;
  }
}

/** Issue up to 2 sensible standing orders; revoke when the need passes or the holder is overloaded. */
function standingActions(
  state: GameState,
  council: GameState['characters'],
  assigned: Map<string, number>,
): Action[] {
  const out: Action[] = [];
  const active = state.standing ?? [];
  let count = active.length;
  const projected = new Map<string, number>(assigned);

  for (const o of active) {
    const holder = council.find((c) => c.id === o.holderId);
    const plan = STANDING_PLAN.find((p) => p.directiveId === o.directiveId);
    if (!plan) {
      if (holder) {
        const cost = directiveLoadCost(o.directiveId);
        projected.set(holder.id, (projected.get(holder.id) ?? 0) + cost);
      }
      continue;
    }
    const cost = directiveLoadCost(o.directiveId);
    const current = (holder ? projected.get(holder.id) : undefined) ?? 0;
    const projectedLoad = current + cost;
    if (!holder || projectedLoad > holder.capacity || !standingWanted(state, o.directiveId)) {
      out.push({ type: 'revokeStanding', id: o.id });
      count--;
    } else {
      projected.set(holder.id, projectedLoad);
    }
  }

  for (const plan of STANDING_PLAN) {
    if (count >= 2) break;
    if (active.some((o) => o.directiveId === plan.directiveId)) continue;
    const holder = council.find((c) => hasOffice(c, plan.office));
    if (!holder || holder.burnout) continue;
    const cost = directiveLoadCost(plan.directiveId);
    const current = projected.get(holder.id) ?? 0;
    if (current + cost > holder.capacity) continue;
    if (!standingWanted(state, plan.directiveId)) continue;
    out.push({ type: 'issueStanding', directiveId: plan.directiveId, holderId: holder.id });
    projected.set(holder.id, current + cost);
    count++;
  }
  return out;
}

function teachesOnlyKnownTechs(
  state: GameState,
  opt: NonNullable<(typeof BRIEFINGS)[number]['options']>[number],
): boolean {
  const techs = opt.success.techs;
  return !!techs && techs.length > 0 && techs.every((t) => state.techs.includes(t));
}

function teachesUnknownTech(
  state: GameState,
  opt: NonNullable<(typeof BRIEFINGS)[number]['options']>[number],
): boolean {
  return (opt.success.techs ?? []).some((t) => !state.techs.includes(t));
}

function pickSensibleOption(
  state: GameState,
  rng: Rng,
  b: (typeof BRIEFINGS)[number] | undefined,
  options: NonNullable<(typeof BRIEFINGS)[number]['options']>,
) {
  if (b?.routeOptions) {
    // Believed info only: move when a neighbour's believed game is clearly better or here is worn out.
    const hereGame = state.world.believed[state.world.here]?.traits.game ?? 50;
    const best = options
      .filter((o) => o.id.startsWith('move:'))
      .map((o) => ({ o, game: state.world.believed[o.id.slice(5)]?.traits.game ?? 0 }))
      .sort((x, y) => y.game - x.game || x.o.id.localeCompare(y.o.id))[0];
    const shouldMove = best && (hereGame <= 30 || best.game >= hereGame + 10);
    return shouldMove ? best.o : (options.find((o) => o.id === 'stay') ?? options[0]!);
  }
  if (b?.joinRequest) {
    return (
      options.find((o) => o.id === (state.believed.food >= 20 ? 'accept' : 'refuse')) ?? options[0]!
    );
  }
  if (b?.id === 'clan-gathering') {
    return (
      options.find((o) => o.id === (state.believed.food >= 40 ? 'host' : 'demand')) ?? options[0]!
    );
  }
  if (b?.pitch?.custom) {
    const want =
      b.pitch.custom === 'honour-the-dead' && state.believed.cohesion < 50 ? 'back' : 'bury';
    return options.find((o) => o.id === want) ?? options[0]!;
  }
  const useful = options.filter((o) => !teachesOnlyKnownTechs(state, o));
  const pool = useful.length > 0 ? useful : options;
  const techChoices = pool.filter((o) => teachesUnknownTech(state, o));
  if (techChoices.length > 0) return rng.pick(techChoices);
  const friendly = pool.filter((o) => {
    const c = o.success.clan;
    return c && c.weight > 0 && (c.kind === 'gift' || c.kind === 'marriage' || c.kind === 'join');
  });
  if (friendly.length > 0) return rng.pick(friendly);
  return rng.pick(pool);
}

/** Order candidates by burnout, load, domain fit, perceived competence, and id. */
function compareDelegateCandidates(
  a: GameState['characters'][number],
  b: GameState['characters'][number],
  assigned: Map<string, number>,
  primaryOffice: Office | undefined,
): number {
  const burnDiff = (a.burnout ? 1 : 0) - (b.burnout ? 1 : 0);
  if (burnDiff !== 0) return burnDiff;
  const loadDiff = (assigned.get(a.id) ?? 0) - (assigned.get(b.id) ?? 0);
  if (loadDiff !== 0) return loadDiff;
  const natDiff =
    (sameSeat(primaryOffice, b.office) ? 1 : 0) - (sameSeat(primaryOffice, a.office) ? 1 : 0);
  if (natDiff !== 0) return natDiff;
  const compDiff = b.perceived.competence - a.perceived.competence;
  return compDiff !== 0 ? compDiff : a.id.localeCompare(b.id);
}

function sensibleSettlementActions(state: GameState, council: Character[]): Action[] {
  const s = state.settlement;
  if (state.era !== 'chiefdom' || !s || council.length === 0) return [];
  const out: Action[] = [];
  const steward = council.find((c) => hasOffice(c, 'elder')) ?? council[0]!;
  if (!isHarvestBeat(state) && s.sown === undefined) {
    const knownFields = s.believed?.fields ?? s.fields;
    const amount = Math.min(knownFields, Math.max(1, Math.floor(state.believed.population / 5)));
    out.push({ type: 'sowFields', amount, delegateId: steward.id });
  }
  if (s.builds.length === 0 && state.believed.food >= 80) {
    const order: BuildKind[] = ['granary', 'wall', 'shrine'];
    const next = order.find(
      (k) => !s.completed.includes(k) && state.believed.food >= getBuildDef(k).foodCost + 40,
    );
    if (next) {
      out.push({ type: 'orderBuild', kind: next, delegateId: steward.id });
    }
  }
  return out;
}

/** Distributes tasks across eligible council members to avoid overloading any single advisor. */
export const sensibleBot: Bot = (state, rng) => {
  if (successionPending(state)) return [sensibleSuccessionAnswer(state)];
  if (crisisPending(state)) return [sensibleCrisisAnswer(state)];
  const council = state.characters.filter((c) => c.alive);
  const assigned = new Map<string, number>(council.map((c) => [c.id, c.load]));
  const spActions = botSetPieceActions(state, rng, true);
  let attentionLeft = state.attention;

  const actions: Action[] = state.pending.flatMap((p): Action[] => {
    if (p.settling) return [settlingAnswerAction(p, false, undefined, state)];
    if (p.candidates && p.candidates.length > 0) {
      const sortedCandidates = [...p.candidates].sort((a, b) => {
        const scoreA =
          a.backer.kind === 'advisor'
            ? 100 - (council.find((c) => c.id === a.backer.id)?.favor ?? 0)
            : state.believed.cohesion < 50
              ? 85
              : 40;
        const scoreB =
          b.backer.kind === 'advisor'
            ? 100 - (council.find((c) => c.id === b.backer.id)?.favor ?? 0)
            : state.believed.cohesion < 50
              ? 85
              : 40;
        if (scoreA !== scoreB) return scoreB - scoreA;
        return a.id.localeCompare(b.id);
      });
      const chosen = sortedCandidates[0]!;
      return [
        {
          type: 'appoint',
          instanceId: p.instanceId,
          candidateId: chosen.id,
        },
      ];
    }
    if (council.length === 0) return [];
    const b = findBriefing(p.briefingId);
    const options = p.options ?? b?.options ?? [];
    if (options.length === 0) return [];
    const opt = pickSensibleOption(state, rng, b, options);
    const canDo = council.filter((c) => opt.delegates.some((d) => sameSeat(c.office, d)));
    const candidates = canDo.length > 0 ? canDo : council;

    // Pick candidate avoiding burnout, then lowest assigned load, then natural fit / competence
    const sorted = [...candidates].sort((a, b) =>
      compareDelegateCandidates(a, b, assigned, opt.delegates[0]),
    );

    // Road hazards go to the march leader, the natural delegate on the road.
    const leader = b?.when.hazard
      ? council.find((c) => c.id === state.world.travel?.leaderId)
      : undefined;
    const chosen = leader ?? sorted[0] ?? (council.length > 0 ? rng.pick(council) : undefined);
    if (!chosen) return [];
    assigned.set(chosen.id, (assigned.get(chosen.id) ?? 0) + 1);

    return [
      {
        type: 'order',
        order: { instanceId: p.instanceId, optionId: opt.id, delegateId: chosen.id },
      },
    ];
  });

  // War: break a raider the warriors comfortably match, else occasionally
  // raid a hostile met clan when food is short, then answer the war party's
  // posture steps this same season through the shared set-piece path.
  const war = sensibleBreakAction(state, council) ?? sensibleRaidAction(state, council, rng);
  if (war && war.type === 'wageWar') {
    actions.push(war, ...warSetPieceActions(state, war, rng, true));
  }

  // After a commander deviated in last season's war, praise a victor and
  // rebuke a loser, so the hidden rein moves with how the chief held the leash.
  const reaction = sensibleWarReaction(state);
  if (reaction && attentionLeft > 0) {
    actions.push(reaction);
    attentionLeft--;
  }

  // React to whispers from this season: rebuke the accused if the informant seems honest.
  const accused = attentionLeft > 0 ? sensibleWhisperAccused(state, council) : undefined;
  if (accused && attentionLeft > 0) {
    actions.push({
      type: 'treat',
      characterId: accused.id,
      treatment: accused.power > 45 ? 'rebuke' : 'banish',
    });
    attentionLeft--;
  }
  actions.push(...standingActions(state, council, assigned));
  if (state.believed.cohesion < 50 && canAdoptCustom(state, 'honour-the-dead')) {
    actions.push({ type: 'adoptCustom', id: 'honour-the-dead' });
  }
  const coldest = [...council].sort((a, b) => a.favor - b.favor || a.id.localeCompare(b.id))[0];
  if (coldest && attentionLeft > 0) {
    actions.push({ type: 'treat', characterId: coldest.id, treatment: 'praise' });
    attentionLeft--;
  }
  const settleActions = sensibleSettlementActions(state, council);
  return [...spActions, ...settleActions, ...actions];
};

/** Always delegates to the highest-perceived-competence advisor, testing that over-reliance triggers burnout. */
export const favouriteBot: Bot = (state, rng) => {
  if (successionPending(state)) return [sensibleSuccessionAnswer(state)];
  if (crisisPending(state)) return [sensibleCrisisAnswer(state)];
  const council = state.characters.filter((c) => c.alive);
  const spActions = botSetPieceActions(state, rng, false);
  const favourite = [...council].sort(
    (a, b) => b.perceived.competence - a.perceived.competence || a.id.localeCompare(b.id),
  )[0];

  const actions: Action[] = state.pending.flatMap((p): Action[] => {
    if (p.settling) return [settlingAnswerAction(p, false, undefined, state)];
    if (p.candidates && p.candidates.length > 0) {
      const cand = p.candidates[0]!;
      return [
        {
          type: 'appoint',
          instanceId: p.instanceId,
          candidateId: cand.id,
        },
      ];
    }
    if (council.length === 0 || !favourite) return [];
    const b = findBriefing(p.briefingId);
    const options = p.options ?? b?.options ?? [];
    if (options.length === 0) return [];
    const opt = rng.pick(options);
    const delegate = favourite ?? (council.length > 0 ? rng.pick(council) : undefined);
    if (!delegate) return [];
    return [
      {
        type: 'order',
        order: { instanceId: p.instanceId, optionId: opt.id, delegateId: delegate.id },
      },
    ];
  });

  const coldest = [...council].sort((a, b) => a.favor - b.favor || a.id.localeCompare(b.id))[0];
  if (coldest) actions.push({ type: 'treat', characterId: coldest.id, treatment: 'praise' });
  const settleActions = sensibleSettlementActions(state, council);
  return [...spActions, ...settleActions, ...actions];
};

/** Play a whole game. Returns the final state and every action taken (for replays). */
export function playGame(state: GameState, bot: Bot, botSeed: number, maxTurns = 80) {
  const rng = Rng.fromSeed(botSeed);
  const actions: Action[] = [];
  let s = state;
  for (let i = 0; i < maxTurns && s.status.kind === 'playing'; i++) {
    if (s.activeTriumph) {
      const ack: Action = { type: 'acknowledgeTriumph' };
      actions.push(ack);
      s = reduce(s, ack);
    }
    for (const a of [...bot(s, rng), { type: 'endSeason' } as const]) {
      actions.push(a);
      s = reduce(s, a);
      if (s.activeTriumph) {
        const ack: Action = { type: 'acknowledgeTriumph' };
        actions.push(ack);
        s = reduce(s, ack);
      }
    }
  }
  return { state: s, actions };
}

export type LossClassification = 'coup' | 'raid' | 'starvation' | 'cohesion';

/** Classifies the primary hazard that led to defeat in a lost game. */
export function classifyLoss(state: GameState): LossClassification {
  if (state.status.kind !== 'lost') {
    throw new Error('classifyLoss called on a non-lost game');
  }
  if (isCoupLoss(state.status.reason)) {
    return 'coup';
  }
  // A raid caused loss if there was a recent unrepelled raid, whether reported truthfully ("could not hold")
  // or dishonestly ("They took little. We held.").
  const recentRaid = state.log.some(
    (l) => l.kind === 'threat' && l.turn >= state.turn - 1 && !l.text.includes('drove them off'),
  );
  if (recentRaid) {
    return 'raid';
  }
  if (state.status.reason.includes('Too few of your people remain')) {
    return 'starvation';
  }
  return 'cohesion';
}
