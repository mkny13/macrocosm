import { describe, expect, it } from 'vitest';
import { newGame, upgradeSave } from '../../src/engine/index.ts';

describe('upgradeSave malformed clans handling', () => {
  const cloneSave = () => JSON.parse(JSON.stringify(newGame(1)));

  it('returns null when clans is missing truth', () => {
    const s = cloneSave();
    s.clans = { setting: 'random' };
    expect(upgradeSave(s)).toBeNull();
  });

  it('returns null when clans.truth is null', () => {
    const s = cloneSave();
    s.clans = { truth: null };
    expect(upgradeSave(s)).toBeNull();
  });

  it('returns null when clans is a non-object', () => {
    const s = cloneSave();
    s.clans = 'bad';
    expect(upgradeSave(s)).toBeNull();
  });

  it('returns null when clans.truth is an array', () => {
    const s = cloneSave();
    s.clans = { truth: [] };
    expect(upgradeSave(s)).toBeNull();
  });

  it('returns null when clans.truth contains a nullish entry', () => {
    const s = cloneSave();
    s.clans = { truth: { ash: null } };
    expect(upgradeSave(s)).toBeNull();
  });
});
