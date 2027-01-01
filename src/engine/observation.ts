// The chief's own eyes (docs/decisions/2026-12-01-eyes-and-growth.md).
// What is in sight (the camp, or the band on the road) is true but rough: ordinal bands, plain
// words, and a representative count to draw, never an exact number. Pure; draws no rng.

import { getBuildDef } from '../content/index.ts';
import { hasOffice } from './characters.ts';
import type {
  AwayParty,
  BuildKind,
  BuildStage,
  GameState,
  Observed,
  ObservedSight,
  Resources,
} from './types.ts';

export type VisibleKey = 'population' | 'warriors' | 'food' | 'cohesion';
export type SettlementVisibleKey = 'fields' | 'herds' | 'stores';
export type BandKey = VisibleKey | SettlementVisibleKey;

const KEYS: VisibleKey[] = ['population', 'warriors', 'food', 'cohesion'];

/** Edge growth between bands: 13/10, so a band is roughly 30% wide. */
const GROWTH_NUM = 13;
const GROWTH_DEN = 10;
/** Tops out far above any plausible value; keeps loops bounded. */
const MAX_BAND = 60;

/** Small deterministic integer hash of the game seed and a key. */
function hash(seed: number, key: string): number {
  let h = (seed | 0) ^ 0x9e3779b9;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Edge list for a start value: value 0 alone is band 0, then geometric edges from `first`. */
function edges(first: number): number[] {
  const out = [1, first];
  while (out.length < MAX_BAND) {
    const last = out[out.length - 1]!;
    out.push(Math.max(last + 1, Math.floor((last * GROWTH_NUM) / GROWTH_DEN)));
  }
  return out;
}

const NOMINAL = edges(5);
const edgeCache = new Map<string, number[]>();

/** The band edges for this game and quantity; offset per game so the player cannot learn them. */
function edgesFor(seed: number, key: BandKey): number[] {
  const id = `${seed}:${key}`;
  let e = edgeCache.get(id);
  if (!e) {
    e = edges(4 + (hash(seed, key) % 4));
    if (edgeCache.size > 64) edgeCache.clear();
    edgeCache.set(id, e);
  }
  return e;
}

/** The ordinal band a value falls in for this game. Monotonic in `value`. */
export function bandOf(seed: number, key: BandKey, value: number): number {
  const e = edgesFor(seed, key);
  let band = 0;
  while (band < e.length && value >= e[band]!) band++;
  return band;
}

/** A representative value of a band, from the nominal (unoffset) edges: a function of band only. */
function representative(band: number): number {
  if (band <= 0) return 0;
  const lo = NOMINAL[band - 1]!;
  const hi = NOMINAL[band] ?? lo * 2;
  return Math.floor((lo + hi) / 2);
}

const DRAW_CAP = 80;
const cap = (n: number) => Math.min(DRAW_CAP, n);

/** Words by representative value: the first entry whose `below` exceeds it. */
type Ladder = [below: number, words: string][];

interface SightKind {
  /** Representative value to number drawn. */
  per: number;
  zero: string;
  ladder: Ladder;
  top: string;
}

const KINDS: Record<BandKey, SightKind> = {
  population: {
    per: 5,
    zero: 'an empty camp',
    ladder: [
      [25, 'a few huddled tents'],
      [60, 'a modest camp'],
      [120, 'a full camp'],
    ],
    top: 'a crowded camp',
  },
  warriors: {
    per: 1,
    zero: 'no spears to be seen',
    ladder: [
      [8, 'a handful of spears'],
      [20, 'a band of spears'],
      [50, 'a line of warriors'],
    ],
    top: 'a host of warriors',
  },
  food: {
    per: 10,
    zero: 'the baskets are empty',
    ladder: [
      [60, 'the baskets look thin'],
      [200, 'the baskets are half full'],
      [600, 'the baskets are full'],
    ],
    top: 'the stores overflow',
  },
  cohesion: {
    per: 10,
    zero: 'the camp is coming apart',
    ladder: [
      [25, 'families keep apart'],
      [45, 'quarrels at the fires'],
      [70, 'the fires are warm enough'],
    ],
    top: 'the fires are quiet and close',
  },
  fields: {
    per: 3,
    zero: 'no broken earth',
    ladder: [
      [8, 'a few scratched plots'],
      [18, 'a fair stretch of furrows'],
      [35, 'broad tilled fields'],
    ],
    top: 'wide fields to the ridge',
  },
  herds: {
    per: 5,
    zero: 'empty pens',
    ladder: [
      [12, 'a small flock in the pens'],
      [28, 'a steady herd'],
      [55, 'crowded pens and pasture'],
    ],
    top: 'great herds on the grass',
  },
  stores: {
    per: 10,
    zero: 'the storehouse is bare',
    ladder: [
      [25, 'a shallow grain-heap'],
      [70, 'half-filled bins'],
      [150, 'full grain bins'],
    ],
    top: 'the bins stand brimming',
  },
};

export function sight(key: BandKey, band: number): ObservedSight {
  const rep = representative(band);
  const kind = KINDS[key];
  const rung = kind.ladder.find(([below]) => rep < below);
  const words = rep === 0 ? kind.zero : (rung?.[1] ?? kind.top);
  return { band, draw: cap(Math.round(rep / kind.per)), words };
}

const WAR_OPTIONS = new Set(['strike', 'raid']);

/** What kind of party an order sends out, judged by what was ordered (what the chief saw leave). */
function partyOfOrder(
  briefingId: string,
  optionId: string,
  leaderId: string,
): AwayParty | undefined {
  if (optionId.startsWith('scout:'))
    return { kind: 'scout', leaderId, toPlaceId: optionId.slice(6) };
  if (WAR_OPTIONS.has(optionId)) return { kind: 'war', leaderId };
  if (briefingId.includes('hunt')) return { kind: 'hunt', leaderId };
  return undefined;
}

/** Parties the chief saw go out: this season's orders, open ventures, a set piece under way. */
function awayParties(state: GameState): AwayParty[] {
  const out: AwayParty[] = [];
  for (const o of state.orders) {
    const p = state.pending.find((x) => x.instanceId === o.instanceId);
    const party = partyOfOrder(p?.briefingId ?? '', o.optionId, o.delegateId);
    if (party) out.push(party);
  }
  for (const v of state.ventures ?? [])
    if (v.status === 'active') out.push({ kind: 'other', leaderId: v.holderId });
  const sp = state.setPiece;
  const lead = Object.values(sp?.choices ?? {}).find((c) => c.roleCharacterId)?.roleCharacterId;
  const huntLeader =
    sp && sp.defId.includes('hunt')
      ? (lead ?? state.characters.find((c) => c.alive && hasOffice(c, 'huntmaster'))?.id)
      : state.huntParty?.turn === state.turn
        ? state.huntParty.leaderId
        : undefined;
  if (huntLeader) out.push({ kind: 'hunt', leaderId: huntLeader });
  if (sp?.defId === 'war-party' && state.war) {
    out.push({ kind: 'war', leaderId: state.war.commanderId });
  }
  return out;
}

/** Near-edge fields visible from the settlement; far fields remain reported only (#550). */
export const NEAR_FIELDS_CAP = 18;

function buildStage(kind: BuildKind, beatsLeft: number): BuildStage {
  const total = getBuildDef(kind).beats;
  if (beatsLeft >= total) return 'begun';
  if (beatsLeft <= 1) return 'nearly-done';
  return 'rising';
}

/** Direct firsthand sight of home (never filtered through the scribe). Pure; never touches `rng`. */
export function observeDirect(state: GameState): Observed {
  const r: Resources = state.resources;
  const out = { away: awayParties(state) } as Observed;
  for (const key of KEYS) out[key] = sight(key, bandOf(state.seed, key, r[key]));
  if (state.era === 'chiefdom' && state.settlement) {
    const s = state.settlement;
    out.settlement = {
      fields: sight('fields', bandOf(state.seed, 'fields', s.fields)),
      nearFields: sight(
        'fields',
        bandOf(state.seed, 'fields', Math.min(s.fields, NEAR_FIELDS_CAP)),
      ),
      herds: sight('herds', bandOf(state.seed, 'herds', s.herds)),
      stores: sight('stores', bandOf(state.seed, 'stores', s.stores)),
      builds: s.builds.map((b) => ({ kind: b.kind, stage: buildStage(b.kind, b.beatsLeft) })),
      completed: [...s.completed],
    };
  }
  return out;
}

/** What the chief sees with their own eyes, or the delayed scribe report when away. Pure; never touches `rng`. */
export function observe(state: GameState): Observed {
  if (state.era === 'chiefdom' && state.journey) {
    return state.journey.scribeReport.observed;
  }
  return observeDirect(state);
}
