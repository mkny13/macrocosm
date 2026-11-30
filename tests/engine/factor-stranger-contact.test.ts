import { describe, expect, it } from 'vitest';
import { getFactor } from '../../src/content/index.ts';
import type { BriefingDef } from '../../src/content/schema.ts';
import { pickFactors } from '../../src/engine/compose.ts';
import { newGame } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { GameState } from '../../src/engine/types.ts';

describe('outsiders-strangers factor', () => {
  it('is eligible when stranger-contact flag is set', () => {
    const state: GameState = newGame(1);
    state.flags.push('stranger-contact');

    const factor = getFactor('outsiders-strangers');
    expect(factor).toBeDefined();
    expect(factor!.id).toBe('outsiders-strangers');
    expect(factor!.when.requiresFlags).toEqual(['stranger-contact']);

    const mockSeed: BriefingDef = {
      id: 'test-seed',
      era: 'tribal',
      title: 'Test',
      presenter: 'elder',
      weight: 5,
      once: false,
      when: {},
      options: [],
      appointment: false,
      routeOptions: false,
      scoutOptions: false,
      body: 'Test body',
    };

    const rng = Rng.fromSeed(123);
    const factors = pickFactors(state, mockSeed, rng);

    const hasOutsidersStrangers = factors.some((f) => f.id === 'outsiders-strangers');
    expect(hasOutsidersStrangers).toBe(true);
  });

  it('is NOT eligible when stranger-contact flag is NOT set', () => {
    const state: GameState = newGame(1);
    state.flags = state.flags.filter((f: string) => f !== 'stranger-contact');

    const mockSeed: BriefingDef = {
      id: 'test-seed',
      era: 'tribal',
      title: 'Test',
      presenter: 'elder',
      weight: 5,
      once: false,
      when: {},
      options: [],
      appointment: false,
      routeOptions: false,
      scoutOptions: false,
      body: 'Test body',
    };

    const rng = Rng.fromSeed(123);
    const factors = pickFactors(state, mockSeed, rng);

    const hasOutsidersStrangers = factors.some((f) => f.id === 'outsiders-strangers');
    expect(hasOutsidersStrangers).toBe(false);
  });
});
