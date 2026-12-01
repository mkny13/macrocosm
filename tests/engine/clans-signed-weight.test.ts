import { describe, expect, it } from 'vitest';
import { ASH_CLAN_ID } from '../../src/content/index.ts';
import { applyClanEffect, newGame } from '../../src/engine/index.ts';

describe('signed clan weights', () => {
  it.each([
    ['gift', -5, -5],
    ['insult', -10, 10],
    ['gift', -30, -20],
  ] as const)('applies a %s memory of weight %i with its sign and cap', (kind, weight, delta) => {
    const s = newGame(2, { clanCount: 1 });
    const t = s.clans.truth[ASH_CLAN_ID]!;
    t.feeling = 0;
    applyClanEffect(s, ASH_CLAN_ID, { kind, weight });
    expect(t.memories).toHaveLength(1);
    expect(t.memories[0]).toMatchObject({ kind, weight: Math.max(-20, weight) });
    expect(t.feeling).toBe(delta);
    expect(Math.sign(t.feeling)).toBe(Math.sign(delta));
  });

  it('does not apply a zero-weight clan effect', () => {
    const s = newGame(2, { clanCount: 1 });
    const before = structuredClone(s.clans.truth[ASH_CLAN_ID]);
    applyClanEffect(s, ASH_CLAN_ID, { kind: 'gift', weight: 0 });
    expect(s.clans.truth[ASH_CLAN_ID]).toEqual(before);
  });
});
