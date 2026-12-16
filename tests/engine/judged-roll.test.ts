import { describe, expect, it } from 'vitest';
import { judgedRoll, newGame, PLAUSIBILITY, tierFor } from '../../src/engine/index.ts';

describe('judgedRoll and tierFor (#415)', () => {
  it('judgedRoll is deterministic for the same state and order, and differs across orders', () => {
    const s = newGame(42);
    const a1 = judgedRoll(s, 'order-a');
    const a2 = judgedRoll(s, 'order-a');
    expect(a1).toBe(a2);
    expect(a1).toBeGreaterThanOrEqual(1);
    expect(a1).toBeLessThanOrEqual(100);

    // Across several distinct order ids, not all rolls are identical.
    const rolls = new Set(
      ['order-a', 'order-b', 'order-c', 'order-d', 'order-e'].map((id) => judgedRoll(s, id)),
    );
    expect(rolls.size).toBeGreaterThan(1);

    // Advancing turn changes the roll for the same order id.
    const nextTurn = { ...s, turn: s.turn + 1 };
    const later = new Set(
      ['order-a', 'order-b', 'order-c', 'order-d', 'order-e'].map((id) => judgedRoll(nextTurn, id)),
    );
    expect([...later].some((r, i) => r !== [...rolls][i])).toBe(true);
  });

  it('judgedRoll draws nothing from state.rng', () => {
    const s = newGame(7);
    const before = [...s.rng];
    judgedRoll(s, 'fo1');
    judgedRoll(s, 'fo2');
    expect(s.rng).toEqual(before);
  });

  it('tierFor("impossible", 100) is failure and tierFor("irrefutable", 1) is success', () => {
    expect(tierFor('impossible', 100)).toBe('failure');
    expect(tierFor('irrefutable', 1)).toBe('success');
  });

  it('over all rolls 1-100, success counts rise strictly with the rating', () => {
    const counts = PLAUSIBILITY.map((rating) => {
      let successes = 0;
      for (let roll = 1; roll <= 100; roll++) {
        if (tierFor(rating, roll) === 'success') successes++;
      }
      return successes;
    });
    for (let i = 1; i < counts.length; i++) {
      expect(counts[i]!).toBeGreaterThan(counts[i - 1]!);
    }
  });
});
