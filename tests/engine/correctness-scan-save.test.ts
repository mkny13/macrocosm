import { describe, expect, it } from 'vitest';
import {
  hashState,
  newGame,
  reduce,
  updatePlaceDepletion,
  upgradeSave,
} from '../../src/engine/index.ts';

describe('Correctness scan 2/4: saves and migration (#428)', () => {
  it.fails('updatePlaceDepletion should not raise game above baseGame at places starting below GAME_FLOOR (#499)', () => {
    const state = newGame(1);
    // salt-flats starts with game: 10 (below GAME_FLOOR = 35).
    state.world.here = 'salt-flats';
    state.world.places['salt-flats']!.baseGame = 10;
    state.world.places['salt-flats']!.traits.game = 10;

    updatePlaceDepletion(state);

    expect(state.world.places['salt-flats']!.traits.game).toBeLessThanOrEqual(10);
  });

  it.fails('upgradeSave should return null instead of throwing TypeError when clans is malformed without truth (#500)', () => {
    const s = JSON.parse(JSON.stringify(newGame(1)));
    s.clans = { setting: 'random' };

    expect(upgradeSave(s)).toBeNull();
  });

  it.fails('upgradeSave should return null instead of throwing TypeError when characters contains null (#501)', () => {
    const s = JSON.parse(JSON.stringify(newGame(1)));
    s.characters = [null];

    expect(upgradeSave(s)).toBeNull();
  });

  it.fails('upgradeSave should reject a save with an empty rng array instead of crashing reduce later (#502)', () => {
    const s = JSON.parse(JSON.stringify(newGame(1)));
    s.rng = [];

    const loaded = upgradeSave(s);
    expect(loaded).toBeNull();
  });

  it('round-trips a current save through JSON and preserves hashState', () => {
    const state = newGame(7);
    const raw = JSON.parse(JSON.stringify(state));
    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(hashState(loaded!)).toBe(hashState(state));
  });

  it('migrates a pre-clans, pre-voices, pre-claims, pre-chief v3 save deterministically', () => {
    const s = JSON.parse(JSON.stringify(newGame(3)));
    delete s.clans;
    delete s.voices;
    delete s.claims;
    delete s.chief;
    delete s.reigns;

    const a = upgradeSave(JSON.parse(JSON.stringify(s)));
    const b = upgradeSave(JSON.parse(JSON.stringify(s)));
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(hashState(a!)).toBe(hashState(b!));
    expect(a!.chief).toEqual({ age: 34, health: 75, reignStart: 0 });
    expect(a!.reigns).toEqual([{ name: a!.leaderName, from: 0 }]);
  });

  it('rejects non-object, empty, and wrong-version saves', () => {
    expect(upgradeSave(null)).toBeNull();
    expect(upgradeSave(undefined)).toBeNull();
    expect(upgradeSave('')).toBeNull();
    expect(upgradeSave({})).toBeNull();
    const s = JSON.parse(JSON.stringify(newGame(1)));
    s.version = 2;
    expect(upgradeSave(s)).toBeNull();
  });

  it('reduces cleanly after loading a valid save', () => {
    const state = newGame(11);
    const loaded = upgradeSave(JSON.parse(JSON.stringify(state)));
    expect(loaded).not.toBeNull();
    const next = reduce(loaded!, { type: 'endSeason' });
    expect(next.turn).toBe(1);
  });
});
