// Free-form orders judged outside the engine (D-046). A language model in the page decides what
// happened to an order the chief gave in their own words; the engine applies the verdict
// within hard caps. The fortune roll comes from the page, not the engine; the engine rng is used
// only to colour a spoken scouting report (#166).

import { type BriefingDef, getBriefing } from '../content/index.ts';
import { byId } from './characters.ts';
import { applyClanEffect } from './clans.ts';
import { PARLEY_CLAN_CAP, settleParley } from './parley.ts';
import { applyResources, applyTrueEffects } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { generateScoutOptions, resolveScoutReport } from './scouting.ts';
import { endThread } from './threads.ts';
import type {
  Character,
  Effects,
  GameState,
  JudgedAction,
  JudgedEffects,
  OptionDef,
  Outcome,
  Pending,
  ResourceDelta,
  ResourceKey,
  Thread,
  Venture,
} from './types.ts';
import { steppable, stepVenture } from './ventures.ts';

export const PLAUSIBILITY = [
  'impossible',
  'very_weak',
  'weak',
  'normal',
  'strong',
  'very_strong',
  'irrefutable',
] as const;

export type Plausibility = (typeof PLAUSIBILITY)[number];

const SUCCESS_AT: Readonly<Record<Plausibility, number>> = {
  impossible: 101,
  very_weak: 86,
  weak: 70,
  normal: 55,
  strong: 40,
  very_strong: 25,
  irrefutable: 1,
};

function hashOrderId(orderId: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < orderId.length; i++) {
    h = Math.imul(h ^ orderId.charCodeAt(i), 0x01000193);
  }
  return h | 0;
}

/**
 * Deterministic 1-100 fortune roll for one judged order, seeded from the game seed, turn,
 * and order id so the main `state.rng` stream is untouched and the same save gives the same roll.
 */
export function judgedRoll(state: Pick<GameState, 'seed' | 'turn'>, orderId: string): number {
  const seed =
    (state.seed ^ Math.imul(state.turn + 1, 0x9e3779b1) ^ hashOrderId(orderId) ^ 0x6a756467) | 0;
  return Rng.fromSeed(seed).int(1, 100);
}

/**
 * Maps a plausibility rating and 1-100 roll to an outcome tier. `impossible` always fails;
 * `irrefutable` always succeeds; others succeed at or above their threshold, partially succeed
 * within 20 below it, and fail otherwise.
 */
export function tierFor(rating: Plausibility, roll: number): Outcome {
  if (rating === 'impossible') return 'failure';
  if (rating === 'irrefutable') return 'success';
  const successAt = SUCCESS_AT[rating];
  if (roll >= successAt) return 'success';
  if (roll >= successAt - 20) return 'partial';
  return 'failure';
}

/**
 * A safety ceiling on free-form orders judged per season, against runaway tool loops only (#166).
 * It is never voiced in the world: the real limit is the advisors' time and the chief's attention,
 * which the judge weighs.
 */
export const JUDGED_PER_SEASON = 12;

type LimitKey = ResourceKey | 'rivalStrength' | 'delegate';

/** Largest change one judged order may make, per number. */
export const JUDGED_CAP: Readonly<Record<LimitKey, number>> = {
  food: 20,
  population: 4,
  warriors: 3,
  cohesion: 8,
  knowledge: 4,
  rivalStrength: 4,
  delegate: 10,
};

export type JudgedLimits = Readonly<Record<LimitKey, number>>;

const RESOURCE_KEYS = ['food', 'population', 'warriors', 'cohesion', 'knowledge'] as const;

/** Free orders that settle a matter may reach as far as that matter's own options do. */
export function matterLimits(options: readonly OptionDef[]): JudgedLimits {
  const lim = { ...JUDGED_CAP };
  for (const o of options)
    for (const fx of [o.success, o.partial, o.failure, o.divert]) {
      if (!fx) continue;
      for (const k of RESOURCE_KEYS) lim[k] = Math.max(lim[k], Math.abs(fx.resources?.[k] ?? 0));
      lim.rivalStrength = Math.max(lim.rivalStrength, Math.abs(fx.rivalStrength ?? 0));
      for (const v of Object.values(fx.delegate ?? {}))
        lim.delegate = Math.max(lim.delegate, Math.abs(v ?? 0));
    }
  return lim;
}

/** Matters whose options drive the engine's own machinery (moving camp, scouting, offices,
 * and clan join/refuse decisions via `handleJoinRequest`). */
export function settledOnlyByOptions(b: BriefingDef): boolean {
  return b.routeOptions || b.scoutOptions || b.appointment || Boolean(b.joinRequest);
}

export function capJudged(fx: JudgedEffects, lim: JudgedLimits = JUDGED_CAP): Effects {
  const cap = (v: unknown, n: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(Math.trunc(v), -n, n) : 0;
  const resources: ResourceDelta = {};
  for (const k of RESOURCE_KEYS) {
    const v = cap(fx.resources?.[k], lim[k]);
    if (v) resources[k] = v;
  }
  const d = fx.delegate ?? {};
  return {
    resources,
    rivalStrength: cap(fx.rivalStrength, lim.rivalStrength),
    delegate: {
      power: cap(d.power, lim.delegate),
      loyalty: cap(d.loyalty, lim.delegate),
      favor: cap(d.favor, lim.delegate),
    },
  };
}

/** A fired thread answered in the chief's own words ends resolved; a clan remembers it. */
function settleFiredThread(state: GameState, t: Thread): void {
  t.status = 'resolved';
  t.ended = state.turn;
  if (t.clan) applyClanEffect(state, t.clan, { kind: 'gift', weight: 4 });
}

/**
 * A clan matter settled in the chief's own words still counts: the settlement is recorded against
 * the clan, which remembers it by how it went (well: a gift; badly: an insult). A settlement that
 * did not go cleanly can leave a thread (`openClanThreads`).
 */
function recordOwnWayClan(
  state: GameState,
  p: Pending,
  delegateId: string,
  a: JudgedAction,
  options: OptionDef[],
): void {
  const clanId = p.clanId!;
  const outcome = a.outcome;
  // The judge names which listed option the words amount to; an id not on the list is ignored.
  const nearest = options.find((o) => o.id === a.nearestOptionId);
  state.resolutions.push({
    turn: state.turn,
    instanceId: p.instanceId,
    briefingId: p.briefingId,
    orderedOptionId: 'own-way',
    executedOptionId: 'own-way',
    delegateId,
    misunderstood: false,
    diverted: false,
    outcome,
    reportedOutcome: outcome,
    lied: false,
    trueEffects: {},
    reportedEffects: {},
    exposed: false,
    clanId,
    ...(nearest ? { nearestOptionId: nearest.id } : {}),
  });
  if (nearest) applyClanEffect(state, clanId, nearest[outcome].clan);
  else if (outcome === 'success') applyClanEffect(state, clanId, { kind: 'gift', weight: 3 });
  else if (outcome === 'failure') applyClanEffect(state, clanId, { kind: 'insult', weight: 3 });
}

/** Applies a verdict. Returns false (state untouched) when it must be refused. */
export function applyJudged(state: GameState, a: JudgedAction, rng?: Rng): boolean {
  const c = byId(state, a.characterId);
  if (!c?.alive) return false;
  if (!['success', 'partial', 'failure'].includes(a.outcome)) return false;
  const report = String(a.report ?? '')
    .trim()
    .slice(0, 600);
  if (!report) return false;
  const bent = String(a.bent ?? '')
    .trim()
    .slice(0, 200);
  let lim: JudgedLimits = JUDGED_CAP;
  let venture: Venture | undefined;
  let parleyMatter: Pending | undefined;
  if (a.ventureId) {
    // One season's step of a venture: once per venture per season, outside the free orders.
    venture = steppable(state, a);
    if (!venture) return false;
  } else if (a.matterId) {
    // Settling a matter the chief's own way: it replaces the matter's options, so it is
    // bounded by them, and does not use up the season's free orders.
    const p = state.pending.find((x) => x.instanceId === a.matterId);
    if (!p || p.candidates) return false;
    parleyMatter = p;
    if (p.threadId) {
      // A thread come back (#178): no options to bound it, so the usual caps; it closes the thread.
      const t = state.threads?.find((x) => x.id === p.threadId);
      if (t?.status === 'fired') settleFiredThread(state, t);
    } else {
      const b = getBriefing(p.briefingId);
      if (settledOnlyByOptions(b)) return false;
      lim = matterLimits(p.options ?? b.options);
      if (p.clanId) recordOwnWayClan(state, p, c.id, a, p.options ?? b.options);
    }
    state.pending = state.pending.filter((x) => x.instanceId !== p.instanceId);
    state.orders = state.orders.filter((o) => o.instanceId !== p.instanceId);
  } else {
    const used = state.log.filter(
      (e) => e.turn === state.turn && e.judged && !e.matter && !e.venture,
    ).length;
    if (used >= JUDGED_PER_SEASON) return false;
  }
  applyTrueEffects(state, c, capJudged(a.trueEffects ?? {}, lim));
  applyResources(state.believed, capJudged(a.reportedEffects ?? {}, lim).resources);
  state.log.push({
    turn: state.turn,
    kind: 'report',
    text: report,
    characterId: c.id,
    judged: true,
    ...(a.matterId ? { matter: true as const } : {}),
    ...(bent ? { bent } : {}),
    ...(venture ? { venture: venture.id } : {}),
  });
  if (parleyMatter?.parley) settleJudgedParley(state, parleyMatter, parleyMatter.parley, a);
  if (venture) stepVenture(state, venture, a);
  if (a.scoutPlaceId && rng) scoutBySpokenOrder(state, rng, c, a);
  return true;
}

/**
 * A parley settled the chief's own way (#238). Only the parley's own clan is in scope: the
 * clan memory is clamped to PARLEY_CLAN_CAP, and a clan thread may be ended. Anything else
 * the verdict says about clans is ignored.
 */
function settleJudgedParley(
  state: GameState,
  pending: Pending,
  parley: NonNullable<Pending['parley']>,
  a: JudgedAction,
): void {
  const kinds = ['gift', 'debt', 'insult', 'raid', 'marriage'];
  if (a.clan && kinds.includes(a.clan.kind) && Number.isFinite(a.clan.weight)) {
    // The memory kind carries the direction (an insult sours, a gift warms); the weight is how
    // strongly it is remembered, so a verdict of -10 on an insult is a strong insult, not nothing.
    const clan = {
      kind: a.clan.kind,
      weight: clamp(Math.abs(Math.trunc(a.clan.weight)), 0, PARLEY_CLAN_CAP),
    };
    applyClanEffect(state, parley.clanId, clan, false);
    if (clan.weight > 0 && state.clans.truth[parley.clanId]) {
      state.resolutions.push({
        turn: state.turn,
        instanceId: pending.instanceId,
        briefingId: pending.briefingId,
        orderedOptionId: 'own-way',
        executedOptionId: 'own-way',
        delegateId: a.characterId,
        misunderstood: false,
        diverted: false,
        outcome: a.outcome,
        reportedOutcome: a.outcome,
        lied: false,
        trueEffects: { clan },
        reportedEffects: {},
        exposed: false,
        clanId: parley.clanId,
      });
    }
  }
  const t = state.threads?.find((x) => x.id === a.endThreadId);
  // Walking away answers nothing: the thread is left to bite (#262).
  if (t && t.clanId === parley.clanId && !a.left) endThread(state, t.id, 'resolved');
  settleParley(state, parley, !a.left);
}

/**
 * A spoken order to scout a place reaches the engine's real scouting (#166): unless the judge
 * says it failed, the place enters the chief's map as the scout reports it. A dishonest scout may
 * colour the report. Only places a scouting party could reach now (the same list the scouts matter
 * offers) can be scouted this way.
 */
function scoutBySpokenOrder(state: GameState, rng: Rng, c: Character, a: JudgedAction): void {
  if (a.outcome === 'failure' || !a.scoutPlaceId) return;
  if (!generateScoutOptions(state).some((o) => o.id === `scout:${a.scoutPlaceId}`)) return;
  const lied = c.traits.honesty < 35 && rng.chance(50);
  resolveScoutReport(state, rng, a.scoutPlaceId, c, a.outcome, lied);
}
