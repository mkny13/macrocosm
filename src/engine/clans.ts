import { ASH_CLAN_ID, CLANS } from '../content/index.ts';
import { byId, living } from './characters.ts';
import { log } from './log.ts';
import { getNeighbors } from './places.ts';
import { clamp, Rng } from './rng.ts';
import type {
  Character,
  ClanBelief,
  ClanMemory,
  ClanMemoryKind,
  ClanReportFacts,
  ClanSetting,
  ClanState,
  ClanTruth,
  Effects,
  GameState,
} from './types.ts';

export const CLAN_FEELING_MIN = -100;
export const CLAN_FEELING_MAX = 100;
export const CLAN_SIZE_MIN = 1;
export const CLAN_SIZE_MAX = 100;
const CLAN_MEMORY_CAP = 12;

/** Clans draw from their own stream so the main `state.rng` order is untouched. */
export function clanStreamSeed(seed: number): number {
  return (seed ^ 0x636c616e) | 0;
}

/** The stream used by `moveClans` for one season; a pure function of seed and turn. */
export function clanSeasonRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((clanStreamSeed(seed) ^ Math.imul(turn + 1, 0x9e3779b1)) | 0);
}

/** Draws the neighbouring clans. The Ash Clan is always one of them. */
export function initClans(rng: Rng, setting: ClanSetting = 'random'): ClanState {
  const count = setting === 'random' ? rng.int(1, 4) : setting;
  const pool = CLANS.filter((c) => c.id !== ASH_CLAN_ID);
  const chosen = CLANS.filter((c) => c.id === ASH_CLAN_ID);
  while (chosen.length < count && pool.length > 0) {
    const [pick] = pool.splice(rng.int(0, pool.length - 1), 1);
    if (pick) chosen.push(pick);
  }
  const truth: Record<string, ClanTruth> = {};
  for (const def of chosen) {
    truth[def.id] = {
      placeId: rng.pick(def.range),
      size: def.size,
      feeling: def.feeling,
      memories: [],
    };
  }
  return { setting, truth, believed: {}, met: [] };
}

/** Seasonal game at a place: base plus this season's modifier. */
function seasonGame(state: GameState, placeId: string, season: 0 | 1 | 2 | 3): number {
  const p = state.world.places[placeId];
  if (!p) return 0;
  return Math.max(0, p.traits.game + (p.seasonalModifiers?.[season]?.game ?? 0));
}

/**
 * Once per season: clans drift between places in their range, preferring places with game.
 * Integers and `rng` only. The Ash Clan's size mirrors `state.rivalStrength`, never the reverse.
 */
export function moveClans(state: GameState, rng: Rng): void {
  const season = (state.turn % 4) as 0 | 1 | 2 | 3;
  for (const def of CLANS) {
    const t = state.clans.truth[def.id];
    if (!t) continue;
    const options = def.range.map((placeId) => ({
      item: placeId,
      weight: 10 + seasonGame(state, placeId, season) + (placeId === t.placeId ? 40 : 0),
    }));
    t.placeId = rng.weighted(options) ?? t.placeId;
    if (def.id === ASH_CLAN_ID) {
      t.size = clamp(state.rivalStrength, CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    } else {
      t.size = clamp(t.size + rng.int(-1, 1), CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    }
    t.feeling = clamp(t.feeling + rng.int(-1, 1), CLAN_FEELING_MIN, CLAN_FEELING_MAX);
  }
}

const FEELING_WORDS: readonly [number, string][] = [
  [-60, 'hostile'],
  [-20, 'cold'],
  [20, 'wary'],
  [60, 'warm'],
  [101, 'devoted'],
];

/** A hidden feeling in words. */
export function clanFeelingWords(n: number): string {
  for (const [limit, word] of FEELING_WORDS) if (n < limit) return word;
  return 'devoted';
}

const MEMORY_FEELING: Record<ClanMemoryKind, number> = {
  gift: 1,
  debt: 0,
  insult: -1,
  raid: -1,
  marriage: 1,
};

/** Remembers a gift, debt, insult, raid or marriage; the clan's feeling moves with its weight. */
export function recordClanMemory(
  state: GameState,
  clanId: string,
  kind: ClanMemoryKind,
  summary: string,
  weight = 5,
): void {
  const t = state.clans.truth[clanId];
  if (!t) return;
  const w = clamp(weight, 1, 20);
  const memory: ClanMemory = {
    id: `${clanId}-${state.turn}-${t.memories.length}`,
    kind,
    summary,
    turn: state.turn,
    weight: w,
  };
  t.memories = [...t.memories, memory].slice(-CLAN_MEMORY_CAP);
  t.feeling = clamp(t.feeling + MEMORY_FEELING[kind] * w, CLAN_FEELING_MIN, CLAN_FEELING_MAX);
}

/** Ids of clans truly at a place, sorted. Engine-side only: the player learns this by report. */
export function clansAt(state: GameState, placeId: string): string[] {
  return Object.keys(state.clans.truth)
    .filter((id) => state.clans.truth[id]?.placeId === placeId)
    .sort();
}

/** The stream for who-saw-what reports in one season; apart from `moveClans` and `state.rng`. */
export function clanReportRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((clanStreamSeed(seed) ^ 0x72657074 ^ Math.imul(turn + 1, 0x85ebca6b)) | 0);
}

const MOOD_ORDER = ['hostile', 'cold', 'wary', 'warm', 'devoted'];
/** Speakers with these motivators want a friendly clan to be a bigger friend than it is. */
const WANTS_ALLIANCE = new Set(['kin', 'power', 'wealth']);

export const nearBand = (state: GameState, placeId: string): boolean =>
  placeId === state.world.here || getNeighbors(state.world.here).includes(placeId);

const factsOf = (t: ClanTruth): ClanReportFacts => ({
  mood: clanFeelingWords(t.feeling),
  size: t.size,
  placeId: t.placeId,
});

/**
 * What `teller` says of a clan. Same odds as the raid report in `threats()`: a lie comes from
 * `100 - honesty` and fear. An angry clan is softened, a friendly one inflated if the teller wants
 * the alliance, otherwise the teller misses that the clan moved.
 */
function tellOf(
  rng: Rng,
  truth: ClanTruth,
  teller: Character,
  prior: ClanBelief | undefined,
): { told: ClanReportFacts; lied: boolean } {
  const real = factsOf(truth);
  const told = { ...real };
  const chance = Math.floor(((100 - teller.traits.honesty) * 6) / 10 + teller.fear / 3);
  if (rng.chance(chance)) {
    if (truth.feeling < -20) {
      told.mood = MOOD_ORDER[Math.min(MOOD_ORDER.indexOf(real.mood) + 1, MOOD_ORDER.length - 1)]!;
    } else if (truth.feeling >= 20 && WANTS_ALLIANCE.has(teller.motivator)) {
      told.size = clamp(Math.floor((real.size * 3) / 2) + 2, CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    } else if (prior?.placeId && prior.placeId !== real.placeId) {
      told.placeId = prior.placeId;
    } else {
      told.size = clamp(Math.floor(real.size / 2), CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    }
  }
  const lied = told.mood !== real.mood || told.size !== real.size || told.placeId !== real.placeId;
  return { told, lied };
}

function hear(
  state: GameState,
  rng: Rng,
  clanId: string,
  teller: Character,
): { told: ClanReportFacts; lied: boolean } {
  const truth = state.clans.truth[clanId]!;
  const prior = state.clans.believed[clanId];
  const out = tellOf(rng, truth, teller, prior);
  state.clans.believed[clanId] = {
    placeId: out.told.placeId,
    sizeGuess: out.told.size,
    mood: out.told.mood,
    lastHeard: state.turn,
    reporterId: teller.id,
  };
  if (out.lied) {
    // Same shape as the raid entry, so the game-over screen and the census can show the trail.
    state.resolutions.push({
      turn: state.turn,
      instanceId: `clanrep${state.turn}-${clanId}`,
      briefingId: `clan-report:${clanId}`,
      orderedOptionId: 'report',
      executedOptionId: 'report',
      delegateId: teller.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
      clanReport: { clanId, truth: factsOf(truth), told: out.told },
    });
  }
  return out;
}

/** Who saw the strangers first: a scout sent this season, else the march leader, else a hunter. */
function whoSaw(state: GameState): Character | undefined {
  const scouted = state.resolutions.find(
    (r) => r.turn === state.turn && r.executedOptionId.startsWith('scout:'),
  );
  const scout = scouted ? byId(state, scouted.delegateId) : undefined;
  if (scout?.alive) return scout;
  const leader = byId(state, state.world.travel?.leaderId ?? '');
  if (leader?.alive) return leader;
  return living(state).find((c) => c.office === 'huntmaster') ?? living(state)[0];
}

/**
 * Once per season: the band meets any clan at or next to its place (the first sighting comes
 * through whoever saw them), then the speaker, if alive, refreshes what the chief believes of
 * every met clan nearby. With no speaker, beliefs go stale. Draws only from `rng`, never `state.rng`.
 */
export function clanContactStep(state: GameState, rng: Rng): void {
  if (state.world.travel) return;
  const ids = Object.keys(state.clans.truth).sort();
  for (const id of ids) {
    const t = state.clans.truth[id]!;
    if (state.clans.met.includes(id) || !nearBand(state, t.placeId)) continue;
    const def = CLANS.find((c) => c.id === id);
    const seer = whoSaw(state);
    if (!def || !seer) continue;
    state.clans.met = [...state.clans.met, id];
    if (!state.flags.includes('stranger-contact')) state.flags.push('stranger-contact');
    hear(state, rng, id, seer);
    log(
      state,
      'season',
      `Strangers stand at the edge of the firelight. ${seer.name} says they are ${def.name}, and their chief is ${def.chief.name}.`,
      seer.id,
    );
  }
  const speaker = living(state).find((c) => c.office === 'speaker');
  if (!speaker) return;
  for (const id of ids) {
    const t = state.clans.truth[id]!;
    if (!state.clans.met.includes(id) || !nearBand(state, t.placeId)) continue;
    if (state.clans.believed[id]?.lastHeard === state.turn) continue;
    hear(state, rng, id, speaker);
  }
}

const CLAN_MEMORY_TEXT: Record<ClanMemoryKind, string> = {
  gift: 'Word came with gifts from',
  debt: 'They are owed by',
  insult: 'A harsh word came from',
  raid: 'They were raided by',
  marriage: 'Talk of marriage came from',
};

/** Lands a delegate's word on a clan's true feeling and memories. A weight of 0 or less does nothing. */
export function applyClanEffect(
  state: GameState,
  clanId: string,
  fx: Effects['clan'] | undefined,
): void {
  if (!fx || fx.weight <= 0 || !state.clans.truth[clanId]) return;
  recordClanMemory(
    state,
    clanId,
    fx.kind,
    `${CLAN_MEMORY_TEXT[fx.kind]} ${state.tribeName}.`,
    fx.weight,
  );
}
