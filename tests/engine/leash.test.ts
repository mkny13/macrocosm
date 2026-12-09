import { describe, expect, it } from 'vitest';
import {
  hashState,
  newGame,
  nudgeRein,
  reduce,
  reinOf,
  upgradeSave,
} from '../../src/engine/index.ts';
import type { Character, Quirk } from '../../src/engine/types.ts';

function fresh(quirks: Quirk[] = []): { c: Character; state: ReturnType<typeof newGame> } {
  const state = newGame(7);
  const c = state.characters[0]!;
  c.quirks = quirks;
  delete c.rein;
  return { c, state };
}

describe('the leash (hidden rein)', () => {
  it('reads 50 when absent', () => {
    const { c } = fresh();
    expect(reinOf(c)).toBe(50);
  });

  it('praise and reward loosen, rebuke and overrule tighten', () => {
    const { c } = fresh();
    nudgeRein(c, 'praise');
    expect(reinOf(c)).toBe(56);
    nudgeRein(c, 'reward');
    expect(reinOf(c)).toBe(60);
    nudgeRein(c, 'rebuke');
    expect(reinOf(c)).toBe(52);
    nudgeRein(c, 'overrule');
    expect(reinOf(c)).toBe(47);
  });

  it('quirks scale the step: proud takes more rope, cautious less', () => {
    const plain = fresh().c;
    const proud = fresh(['proud']).c;
    const cautious = fresh(['cautious']).c;
    nudgeRein(plain, 'praise');
    nudgeRein(proud, 'praise');
    nudgeRein(cautious, 'praise');
    expect(reinOf(proud)).toBeGreaterThan(reinOf(plain));
    expect(reinOf(cautious)).toBeLessThan(reinOf(plain));
    const p2 = fresh(['proud']).c;
    const q2 = fresh().c;
    nudgeRein(p2, 'rebuke');
    nudgeRein(q2, 'rebuke');
    expect(reinOf(p2)).toBeGreaterThan(reinOf(q2));
  });

  it('stays within 0-100', () => {
    const { c } = fresh(['proud']);
    for (let i = 0; i < 40; i++) nudgeRein(c, 'praise');
    expect(reinOf(c)).toBe(100);
    for (let i = 0; i < 80; i++) nudgeRein(c, 'rebuke');
    expect(reinOf(c)).toBe(0);
  });

  it('moves through the praise, reward and rebuke treatments', () => {
    const { c, state } = fresh();
    const s1 = reduce(state, { type: 'treat', characterId: c.id, treatment: 'praise' });
    const c1 = s1.characters.find((x) => x.id === c.id)!;
    expect(reinOf(c1)).toBeGreaterThan(50);
    const s2 = reduce(s1, { type: 'treat', characterId: c.id, treatment: 'rebuke' });
    const c2 = s2.characters.find((x) => x.id === c.id)!;
    expect(reinOf(c2)).toBeLessThan(reinOf(c1));
  });

  it('does not move the replay hash and old saves still load', () => {
    const { c, state } = fresh();
    const before = hashState(state);
    c.rein = 80;
    expect(hashState(state)).toBe(before);
    delete c.rein;
    expect(upgradeSave(JSON.parse(JSON.stringify(state)))).not.toBeNull();
    c.rein = 80;
    expect(upgradeSave(JSON.parse(JSON.stringify(state)))).not.toBeNull();
  });
});
