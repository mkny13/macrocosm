import {
  type BriefingDef,
  FACTORS,
  type FactorDef,
  getFactor,
  MEMORY_KINDS,
} from '../content/index.ts';
import { matchesCondition } from './briefings.ts';
import { living } from './characters.ts';
import { fittingClans } from './clans.ts';
import { Rng } from './rng.ts';
import { threadCloseness } from './threads.ts';
import type { Character, ComposedMatter, Effects, GameState, Pending, Thread } from './types.ts';

// Situations are composed: a briefing is a seed, and each matter is a seed plus 1-2 factors read
// from the current state. A recently settled seed is held back; when it returns it carries how it
// was last settled. Pure and integer-only. Factor picks use a sub-stream (like rollQuirks, D-047)
// so they never advance the main rng that drives seed picks, dice and bots.

/** Seasons a settled seed is held back entirely; the same span again at quarter weight. */
export const SEED_COOLDOWN = 4;
/** Turns an advisor's fresh grudge or debt keeps boosting people factors. */
export const FRESH_MEMORY_TURNS = 2;

type LastSettled = NonNullable<ComposedMatter['lastSettled']>;

/** The latest non-standing settlement of this seed. */
export function lastSettledOf(state: GameState, seedId: string): LastSettled | undefined {
  for (let i = state.resolutions.length - 1; i >= 0; i--) {
    const r = state.resolutions[i]!;
    if (r.briefingId === seedId && !r.standing)
      return { turn: r.turn, how: r.orderedOptionId, by: r.delegateId };
  }
  return undefined;
}

/** Selection weight of a seed after the cooldown. 0 while held back. */
export function cooledWeight(state: GameState, b: BriefingDef): number {
  const last = lastSettledOf(state, b.id);
  if (!last) return b.weight;
  const age = state.turn - last.turn;
  if (age <= SEED_COOLDOWN) return 0;
  if (age <= SEED_COOLDOWN * 2) return Math.max(1, Math.floor(b.weight / SEED_COOLDOWN));
  return b.weight;
}

/** Food under this (believed) means the band is short of food: the existing growth line. */
function hungry(state: GameState): boolean {
  return state.believed.food < state.believed.population;
}

function memoriesOf(c: Character, polarity: 'grudge' | 'debt') {
  return c.memories
    .filter((m) => MEMORY_KINDS[m.kind].polarity === polarity)
    .sort((a, b) => b.turn - a.turn || b.id.localeCompare(a.id));
}

/** The living advisor a factor's subject binds to, with the turn of the memory behind it. */
function bindSubject(
  state: GameState,
  subject: NonNullable<FactorDef['subject']>,
): { id: string; turn: number } | undefined {
  const crew = living(state);
  if (subject === 'grudge' || subject === 'debt') {
    let best: { id: string; turn: number } | undefined;
    for (const c of crew) {
      const m = memoriesOf(c, subject)[0];
      if (m && (!best || m.turn > best.turn)) best = { id: c.id, turn: m.turn };
    }
    return best;
  }
  if (subject === 'plotting') {
    const c = [...crew].sort((a, b) => b.plotting - a.plotting)[0];
    return c && c.plotting > 0 ? { id: c.id, turn: state.turn } : undefined;
  }
  if (subject === 'fatigued') {
    const c = crew
      .filter((x) => x.fatigue >= 50 || x.burnout)
      .sort((a, b) => b.fatigue - a.fatigue)[0];
    return c ? { id: c.id, turn: state.turn } : undefined;
  }
  const c = crew.find((x) => x.rivalId && crew.some((o) => o.id === x.rivalId));
  return c ? { id: c.id, turn: state.turn } : undefined;
}

/**
 * The open thread a thread factor binds: the oldest open one at that closeness. A full clock is
 * skipped: that thread comes back as its own matter this season, so no other matter foreshadows it.
 */
function bindThread(state: GameState, f: FactorDef): Thread | undefined {
  if (!f.requiresOpenThread) return undefined;
  return (state.threads ?? []).find(
    (t) =>
      t.status === 'open' &&
      t.clock.filled < t.clock.size &&
      threadCloseness(t) === f.requiresOpenThread,
  );
}

/** Whether a factor's extra fact holds. The three history factors read the seed's last result. */
function historyHolds(state: GameState, f: FactorDef, seedId: string): boolean {
  if (f.requiresOpenThread) return Boolean(bindThread(state, f));
  if (f.family !== 'history') return true;
  if (!lastSettledOf(state, seedId)) return false;
  const last = [...state.resolutions]
    .reverse()
    .find((r) => r.briefingId === seedId && !r.standing)!;
  if (f.id === 'history-went-badly') return last.outcome === 'failure';
  if (f.id === 'history-went-well') return last.outcome === 'success';
  return true;
}

/** The met clan a clan factor binds: the seed's own clan when it fits, else the first that does. */
function bindClan(state: GameState, f: FactorDef, seedClanId?: string): string | undefined {
  if (!f.clan) return undefined;
  const fits = fittingClans(state, f.clan);
  return seedClanId && fits.includes(seedClanId) ? seedClanId : fits[0];
}

type Cand = {
  f: FactorDef;
  subjectId?: string;
  threadId?: string;
  clanId?: string;
  weight: number;
};

/** A factor with what it binds (advisor, clan, thread) and its weight; none if it cannot bind. */
function candidateOf(state: GameState, f: FactorDef, seedClanId?: string): Cand | undefined {
  let subjectId: string | undefined;
  let weight = f.weight;
  if (f.subject) {
    const s = bindSubject(state, f.subject);
    if (!s) return undefined;
    subjectId = s.id;
    if (
      (f.subject === 'grudge' || f.subject === 'debt') &&
      state.turn - s.turn <= FRESH_MEMORY_TURNS
    )
      weight *= 3;
  }
  const clanId = bindClan(state, f, seedClanId);
  if (f.clan && !clanId) return undefined;
  if (f.family === 'band' && hungry(state)) weight *= 3;
  const thread = bindThread(state, f);
  if (thread && f.requiresOpenThread === 'close') weight *= 2;
  return {
    f,
    subjectId,
    ...(thread ? { threadId: thread.id } : {}),
    ...(clanId ? { clanId } : {}),
    weight,
  };
}

export function pickFactors(
  state: GameState,
  seed: BriefingDef,
  rng: Rng,
  seedClanId?: string,
): { id: string; subjectId?: string; threadId?: string; clanId?: string }[] {
  const [a = 0, b = 0] = rng.state();
  const sub = Rng.fromSeed(Math.imul(a ^ 0x2545f491, 31) + b + state.nextId);
  const pool = FACTORS.filter(
    (f) =>
      (!f.seeds || f.seeds.includes(seed.id)) &&
      matchesCondition(state, f.when) &&
      historyHolds(state, f, seed.id),
  );
  const cands: Cand[] = [];
  for (const f of pool) {
    const c = candidateOf(state, f, seedClanId);
    if (c) cands.push(c);
  }
  const count = cands.length >= 2 && sub.chance(50) ? 2 : 1;
  const chosen: Cand[] = [];
  let rest = cands;
  for (let i = 0; i < count; i++) {
    const pick = sub.weighted(rest.map((c) => ({ item: c, weight: c.weight })));
    if (!pick) break;
    chosen.push(pick);
    rest = rest.filter((c) => c.f.family !== pick.f.family);
  }
  return chosen.map((c) => ({
    id: c.f.id,
    ...(c.subjectId ? { subjectId: c.subjectId } : {}),
    ...(c.threadId ? { threadId: c.threadId } : {}),
    ...(c.clanId ? { clanId: c.clanId } : {}),
  }));
}

export function composeMatter(
  state: GameState,
  seed: BriefingDef,
  rng: Rng,
  clanId?: string,
): ComposedMatter {
  const composed: ComposedMatter = {
    seedId: seed.id,
    factors: pickFactors(state, seed, rng, clanId),
  };
  const last = lastSettledOf(state, seed.id);
  if (last) composed.lastSettled = last;
  return composed;
}

/** Percent multiplier for a composed matter: product of its factors' scalePct. 100 if none. */
export function composedScalePct(pending: Pending): number {
  let pct = 100;
  for (const f of pending.composed?.factors ?? []) {
    const s = getFactor(f.id)?.scalePct;
    if (s !== undefined) pct = Math.trunc((pct * s) / 100);
  }
  return pct;
}

/** Scale every numeric effect by pct/100, truncating toward zero. Flags and techs are untouched. */
export function scaleEffects(fx: Effects, pct: number): Effects {
  if (pct === 100) return fx;
  const sc = (v: number): number => Math.trunc((v * pct) / 100);
  const out: Effects = { ...fx };
  if (fx.resources) {
    out.resources = Object.fromEntries(
      Object.entries(fx.resources).map(([k, v]) => [k, sc(v)]),
    ) as Effects['resources'];
  }
  if (fx.rivalStrength !== undefined) out.rivalStrength = sc(fx.rivalStrength);
  if (fx.delegate) {
    out.delegate = Object.fromEntries(
      Object.entries(fx.delegate).map(([k, v]) => [k, sc(v as number)]),
    ) as Effects['delegate'];
  }
  return out;
}
