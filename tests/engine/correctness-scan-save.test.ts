import { describe, expect, it } from 'vitest';
import { newGame, upgradeSave } from '../../src/engine/index.ts';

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
});
