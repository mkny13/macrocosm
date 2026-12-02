import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bandOf, newGame, observe } from '../../src/engine/index.ts';
import type { GameState, Resources } from '../../src/engine/types.ts';

const KEYS = ['population', 'warriors', 'food', 'cohesion'] as const;
const SEEDS = [1, 7, 42, 1234];

function withTruth(seed: number, r: Partial<Resources>): GameState {
  const s = structuredClone(newGame(seed));
  s.resources = { ...s.resources, ...r };
  return s;
}

const truth = fc.record({
  food: fc.integer({ min: 0, max: 3000 }),
  population: fc.integer({ min: 0, max: 1500 }),
  warriors: fc.integer({ min: 0, max: 600 }),
  cohesion: fc.integer({ min: 0, max: 100 }),
});

describe('observe', () => {
  it('gives identical output for truths in the same bands (no exact value leaks)', () => {
    let hits = 0;
    fc.assert(
      fc.property(
        fc.constantFrom(...SEEDS),
        truth,
        fc.integer({ min: -3, max: 3 }),
        (seed, a, d) => {
          const b = {
            food: Math.max(0, a.food + d),
            population: Math.max(0, a.population + d),
            warriors: Math.max(0, a.warriors + d),
            cohesion: Math.min(100, Math.max(0, a.cohesion + d)),
          };
          const sameBands = KEYS.every((k) => bandOf(seed, k, a[k]) === bandOf(seed, k, b[k]));
          fc.pre(sameBands);
          hits++;
          const sa = withTruth(seed, { ...a, knowledge: 1 });
          const sb = withTruth(seed, { ...b, knowledge: 90 });
          expect(observe(sa)).toEqual(observe(sb));
        },
      ),
      { seed: 290, numRuns: 300 },
    );
    expect(hits).toBeGreaterThan(20);
    // Make sure the precondition is actually reachable.
    const x = observe(withTruth(7, { food: 100 }));
    const y = observe(withTruth(7, { food: 101 }));
    expect(x).toEqual(y);
  });

  it('draw and words are functions of band only', () => {
    const seen = new Map<string, string>();
    fc.assert(
      fc.property(fc.constantFrom(...SEEDS), truth, (seed, t) => {
        const o = observe(withTruth(seed, t));
        for (const k of KEYS) {
          const id = `${k}:${o[k].band}`;
          const val = JSON.stringify([o[k].draw, o[k].words]);
          expect(seen.get(id) ?? val).toBe(val);
          seen.set(id, val);
        }
      }),
      { seed: 290, numRuns: 400 },
    );
  });

  it('is monotonic: more truth never gives a lower band', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SEEDS),
        fc.constantFrom(...KEYS),
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 0, max: 5000 }),
        (seed, key, a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          expect(bandOf(seed, key, lo)).toBeLessThanOrEqual(bandOf(seed, key, hi));
          const ol = observe(withTruth(seed, { [key]: lo }))[key].band;
          const oh = observe(withTruth(seed, { [key]: hi }))[key].band;
          expect(ol).toBeLessThanOrEqual(oh);
        },
      ),
      { seed: 290, numRuns: 300 },
    );
  });

  it('hides a +10% food lie most of the time and shows a +100% lie', () => {
    let same = 0;
    let total = 0;
    let doubled = 0;
    for (const seed of SEEDS) {
      for (let food = 40; food <= 2000; food += 7) {
        total++;
        if (bandOf(seed, 'food', food) === bandOf(seed, 'food', Math.floor((food * 11) / 10)))
          same++;
        if (bandOf(seed, 'food', food * 2) > observe(withTruth(seed, { food })).food.band)
          doubled++;
      }
    }
    expect(same / total).toBeGreaterThan(0.6);
    expect(doubled).toBe(total);
  });

  it('offsets band edges per game from the seed', () => {
    const edgeSets = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
        Array.from({ length: 80 }, (_, v) => bandOf(seed, 'food', v)).join(','),
      ),
    );
    expect(edgeSets.size).toBeGreaterThan(1);
  });

  it('does not change state, including rng, and is the same on the road', () => {
    const s = withTruth(7, { food: 90 });
    s.world.travel = { to: 'somewhere', seasonsLeft: 2 };
    const before = structuredClone(s);
    const o = observe(s);
    expect(s).toEqual(before);
    expect(observe(s)).toEqual(o);
    const home = structuredClone(s);
    delete home.world.travel;
    expect(observe(home)).toEqual(o);
  });
});
