import { describe, expect, it } from 'vitest';
import { newGame, upgradeSave } from '../../src/engine/index.ts';
import { playGame, sensibleBot } from '../../src/sim/bots.ts';

describe('Correctness scan: save loading (#502)', () => {
  const cloneSave = () => JSON.parse(JSON.stringify(newGame(1)));

  it('upgradeSave should reject a save with an empty rng array instead of crashing reduce later', () => {
    const s = cloneSave();
    s.rng = [];
    expect(upgradeSave(s)).toBeNull();
  });

  it('upgradeSave should reject a save with fewer than 4 rng integers', () => {
    for (const rng of [[1], [1, 2], [1, 2, 3]]) {
      const s = cloneSave();
      s.rng = rng;
      expect(upgradeSave(s)).toBeNull();
    }
  });

  it('upgradeSave should reject a save with more than 4 rng integers', () => {
    const s = cloneSave();
    s.rng = [1, 2, 3, 4, 5];
    expect(upgradeSave(s)).toBeNull();
  });

  it('upgradeSave still accepts a save with exactly 4 rng integers', () => {
    const s = cloneSave();
    expect(s.rng).toHaveLength(4);
    expect(upgradeSave(s)).not.toBeNull();
  });

  it('upgradeSave should return null instead of throwing TypeError when characters contains null', () => {
    const s = cloneSave();
    s.characters = [null];
    expect(upgradeSave(s)).toBeNull();
  });

  it('upgradeSave should return null instead of throwing TypeError when characters contains undefined', () => {
    const s = cloneSave();
    s.characters = [undefined];
    expect(upgradeSave(s)).toBeNull();
  });

  it.fails('upgradeSave populates schema defaults for pre-#403 settled saves (#541)', () => {
    const base = newGame(1, { start: 'settling' });
    const raw = JSON.parse(JSON.stringify(base));
    raw.settlement = { sinceTurn: base.settlement!.sinceTurn, placeId: base.settlement!.placeId };
    const upgraded = upgradeSave(raw);
    expect(upgraded).not.toBeNull();
    expect(upgraded?.settlement?.fields).toBe(12);
    expect(upgraded?.settlement?.herds).toBe(20);
    expect(upgraded?.settlement?.stores).toBe(0);
    expect(upgraded?.settlement?.builds).toEqual([]);
    expect(upgraded?.settlement?.completed).toEqual([]);
  });

  it('round-trip save->load across simulated games never returns null', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const initial = newGame(seed, seed % 2 === 0 ? { start: 'settling' } : undefined);
      const { state } = playGame(initial, sensibleBot, seed + 100, 40);
      const raw = JSON.parse(JSON.stringify(state));
      const loaded = upgradeSave(raw);
      expect(loaded, `seed ${seed} failed upgradeSave`).not.toBeNull();
      expect(loaded).toEqual(raw);
    }
  });
});
