// The chief's own eyes (docs/decisions/2026-12-01-eyes-and-growth.md).
// What is in sight (the camp, or the band on the road) is true but rough: ordinal bands, plain
// words, and a representative count to draw, never an exact number. Pure; draws no rng.

import type { GameState, Observed, ObservedSight, Resources } from './types.ts';

export type VisibleKey = keyof Observed;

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
function edgesFor(seed: number, key: VisibleKey): number[] {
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
export function bandOf(seed: number, key: VisibleKey, value: number): number {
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

function sight(key: VisibleKey, band: number): ObservedSight {
  const rep = representative(band);
  switch (key) {
    case 'population':
      return {
        band,
        draw: cap(Math.round(rep / 5)),
        words:
          rep === 0
            ? 'an empty camp'
            : rep < 25
              ? 'a few huddled tents'
              : rep < 60
                ? 'a modest camp'
                : rep < 120
                  ? 'a full camp'
                  : 'a crowded camp',
      };
    case 'warriors':
      return {
        band,
        draw: cap(rep),
        words:
          rep === 0
            ? 'no spears to be seen'
            : rep < 8
              ? 'a handful of spears'
              : rep < 20
                ? 'a band of spears'
                : rep < 50
                  ? 'a line of warriors'
                  : 'a host of warriors',
      };
    case 'food':
      return {
        band,
        draw: cap(Math.round(rep / 10)),
        words:
          rep === 0
            ? 'the baskets are empty'
            : rep < 60
              ? 'the baskets look thin'
              : rep < 200
                ? 'the baskets are half full'
                : rep < 600
                  ? 'the baskets are full'
                  : 'the stores overflow',
      };
    case 'cohesion':
      return {
        band,
        draw: cap(Math.round(rep / 10)),
        words:
          rep < 10
            ? 'the camp is coming apart'
            : rep < 25
              ? 'families keep apart'
              : rep < 45
                ? 'quarrels at the fires'
                : rep < 70
                  ? 'the fires are warm enough'
                  : 'the fires are quiet and close',
      };
  }
}

/** What the chief sees with their own eyes: true but rough. Pure; never touches `rng`. */
export function observe(state: GameState): Observed {
  const r: Resources = state.resources;
  const out = {} as Observed;
  for (const key of KEYS) out[key] = sight(key, bandOf(state.seed, key, r[key]));
  return out;
}
