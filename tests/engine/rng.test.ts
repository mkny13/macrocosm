import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/engine/rng.ts';

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    const a = Rng.fromSeed(42);
    const b = Rng.fromSeed(42);
    const seqA = Array.from({ length: 50 }, () => a.int(0, 1000));
    const seqB = Array.from({ length: 50 }, () => b.int(0, 1000));
    expect(seqA).toEqual(seqB);
  });

  it('round-trips its state through JSON', () => {
    const a = Rng.fromSeed(7);
    a.int(1, 6);
    const b = Rng.fromState(JSON.parse(JSON.stringify(a.state())));
    expect(Array.from({ length: 20 }, () => a.int(1, 100))).toEqual(
      Array.from({ length: 20 }, () => b.int(1, 100)),
    );
  });

  it('respects chance bounds', () => {
    const r = Rng.fromSeed(1);
    for (let i = 0; i < 200; i++) {
      expect(r.chance(0)).toBe(false);
      expect(r.chance(100)).toBe(true);
    }
  });

  it('weighted never picks zero-weight items', () => {
    const r = Rng.fromSeed(3);
    for (let i = 0; i < 200; i++) {
      expect(
        r.weighted([
          { item: 'a', weight: 0 },
          { item: 'b', weight: 5 },
        ]),
      ).toBe('b');
    }
    expect(r.weighted([{ item: 'a', weight: 0 }])).toBeNull();
  });
});
