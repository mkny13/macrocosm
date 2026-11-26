import { uniformInt } from 'pure-rand/distribution/uniformInt';
import { xoroshiro128plus, xoroshiro128plusFromState } from 'pure-rand/generator/xoroshiro128plus';

type Gen = ReturnType<typeof xoroshiro128plus>;

/**
 * Deterministic RNG with serializable state (stored in GameState.rng).
 * Wraps pure-rand's xoroshiro128plus. Create one per engine action with
 * `Rng.fromState`, draw, then write `rng.state()` back into the new GameState.
 */
export class Rng {
  private readonly gen: Gen;

  private constructor(gen: Gen) {
    this.gen = gen;
  }

  static fromSeed(seed: number): Rng {
    return new Rng(xoroshiro128plus(seed | 0));
  }

  static fromState(state: readonly number[]): Rng {
    return new Rng(xoroshiro128plusFromState(state));
  }

  state(): number[] {
    return [...this.gen.getState()];
  }

  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number {
    return uniformInt(this.gen, min, max);
  }

  /** True with probability pct/100 (pct clamped to 0..100). */
  chance(pct: number): boolean {
    return this.int(1, 100) <= Math.max(0, Math.min(100, Math.round(pct)));
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick on empty array');
    return items[this.int(0, items.length - 1)] as T;
  }

  /** Weighted pick. Weights must be non-negative integers; returns null if all zero. */
  weighted<T>(items: readonly { item: T; weight: number }[]): T | null {
    const total = items.reduce((s, i) => s + Math.max(0, Math.round(i.weight)), 0);
    if (total <= 0) return null;
    let roll = this.int(1, total);
    for (const { item, weight } of items) {
      roll -= Math.max(0, Math.round(weight));
      if (roll <= 0) return item;
    }
    return null;
  }
}

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, Math.round(v)));
