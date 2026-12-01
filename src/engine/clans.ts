import { ASH_CLAN_ID, CLANS } from '../content/index.ts';
import { clamp, Rng } from './rng.ts';
import type {
  ClanMemory,
  ClanMemoryKind,
  ClanSetting,
  ClanState,
  ClanTruth,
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
