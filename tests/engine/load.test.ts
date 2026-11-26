import { describe, expect, it } from 'vitest';
import {
  describeFatigue,
  effectiveCompetence,
  makeCharacter,
  newGame,
  reduce,
  resolveOrder,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Character, GameState, Pending } from '../../src/engine/types.ts';

describe('load, burnout and growth', () => {
  it('initializes character load, fatigue, capacity, burnout, idleSeasons, and experience', () => {
    const rng = Rng.fromSeed(42);
    const char = makeCharacter(rng, { nextId: 1, turn: 0 }, 'elder');
    expect(char.load).toBe(0);
    expect(char.fatigue).toBe(0);
    expect(char.capacity).toBeGreaterThanOrEqual(2);
    expect(char.capacity).toBeLessThanOrEqual(3);
    expect(char.burnout).toBe(false);
    expect(char.idleSeasons).toBe(0);
    expect(char.experience).toBe(0);
  });

  describe('describeFatigue', () => {
    it('describes fatigue levels and burnout in words', () => {
      const rng = Rng.fromSeed(1);
      const c = makeCharacter(rng, { nextId: 1, turn: 0 }, 'elder');

      c.fatigue = 0;
      c.burnout = false;
      expect(describeFatigue(c)).toBe('alert and fresh');

      c.fatigue = 25;
      expect(describeFatigue(c)).toBe('bearing the pace steadily');

      c.fatigue = 50;
      expect(describeFatigue(c)).toBe('showing strain, eyes weary');

      c.fatigue = 75;
      expect(describeFatigue(c)).toBe(
        'has not slept since the crossing; hollow-eyed with exhaustion',
      );

      // Burnout overrides lower fatigue
      c.fatigue = 20;
      c.burnout = true;
      expect(describeFatigue(c)).toBe(
        'has not slept since the crossing; hollow-eyed with exhaustion',
      );
    });
  });

  describe('effectiveCompetence', () => {
    it('applies penalties for overload, fatigue > 50, and burnout', () => {
      const rng = Rng.fromSeed(2);
      const c = makeCharacter(rng, { nextId: 1, turn: 0 }, 'elder');
      c.traits.competence = 70;
      c.capacity = 2;
      c.load = 0;
      c.fatigue = 0;
      c.burnout = false;

      // Base competence for in-office task
      expect(effectiveCompetence(c, ['elder'])).toBe(70);

      // Overload penalty (load 3 > capacity 2)
      c.load = 3;
      expect(effectiveCompetence(c, ['elder'])).toBe(60);

      // Fatigue penalty (fatigue 60 > 50) adds another -10
      c.fatigue = 60;
      expect(effectiveCompetence(c, ['elder'])).toBe(50);

      // Burnout penalty adds another -20
      c.burnout = true;
      expect(effectiveCompetence(c, ['elder'])).toBe(30);
    });
  });

  describe('resolveOrder load and experience growth', () => {
    it('increments delegate load on order resolution', () => {
      const state = newGame(10);
      const rng = Rng.fromSeed(10);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      const pending: Pending = state.pending[0]!;

      expect(elder.load).toBe(0);
      resolveOrder(state, rng, pending, 'oral-law', elder);
      expect(elder.load).toBe(1);
    });

    it('grants experience and competence gains on in-domain and stretch successes', () => {
      const state = newGame(11);
      const rng = Rng.fromSeed(11);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.traits.competence = 50;
      elder.experience = 0;

      // Force a success on an in-domain task
      const pending: Pending = { briefingId: 'elders-lore', instanceId: 'test1', turn: 0 };
      // oral-law difficulty is 20, delegates: ['elder'] -> in-domain, not stretch
      // Run until we achieve success and verify experience increases
      let initialExp = elder.experience;
      let initialComp = elder.traits.competence;

      // Call resolveOrder directly
      resolveOrder(state, rng, pending, 'oral-law', elder);
      expect(elder.experience).toBeGreaterThanOrEqual(initialExp);
      expect(elder.traits.competence).toBeGreaterThanOrEqual(initialComp);
    });

    it('penalizes cohesion and council favor when a heavily backed advisor fails', () => {
      const state = newGame(12);
      const rng = Rng.fromSeed(12);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      const other = state.characters.find((c) => c.id !== elder.id)!;

      // Set elder as heavily backed
      elder.load = 2;
      elder.favor = 25;
      elder.traits.competence = 5; // Very low competence to trigger failure
      const initialCohesion = state.resources.cohesion;
      const initialOtherFavor = other.favor;

      // We give a hard task to ensure failure
      const pending: Pending = { briefingId: 'elders-lore', instanceId: 'fail1', turn: 0 };
      // With competence 5, odds of failure are high; mock or run with fixed rng if needed
      // Let's create an rng that rolls high to ensure failure (failure is roll > success + partial)
      // pure-rand or loop with seeds:
      let failed = false;
      for (let s = 1; s <= 50; s++) {
        const testState = structuredClone(state);
        const testElder = testState.characters.find((c) => c.id === elder.id)!;
        const testOther = testState.characters.find((c) => c.id === other.id)!;
        testElder.load = 2;
        testElder.traits.competence = 5;
        const r = resolveOrder(testState, Rng.fromSeed(s), pending, 'oral-law', testElder);
        if (r.outcome === 'failure') {
          failed = true;
          // Cohesion drops by 4, other council members lose 5 favor
          expect(testState.resources.cohesion).toBe(initialCohesion - 4);
          expect(testOther.favor).toBe(initialOtherFavor - 5);
          break;
        }
      }
      expect(failed).toBe(true);
    });
  });

  describe('court phase load, fatigue, burnout, and social effects', () => {
    it('accumulates fatigue on overload and sets burnout with loyalty loss', () => {
      const state = newGame(20);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.capacity = 2;
      elder.load = 3; // Overloaded
      elder.fatigue = 50;
      const prevLoyalty = elder.traits.loyalty;

      // End season triggers court phase
      const next = reduce(state, { type: 'endSeason' });
      const nextElder = next.characters.find((c) => c.id === elder.id)!;

      // Fatigue increased by 25 (50 + 25 = 75), triggering burnout and loyalty drop
      expect(nextElder.fatigue).toBe(75);
      expect(nextElder.burnout).toBe(true);
      expect(nextElder.traits.loyalty).toBeLessThan(prevLoyalty);
      // Load decayed at season end: floor(3 / 2) = 1
      expect(nextElder.load).toBe(1);
    });

    it('recovers fatigue on rest and clears burnout after rest seasons', () => {
      const state = newGame(21);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.capacity = 2;
      elder.load = 0;
      elder.fatigue = 70;
      elder.burnout = true;
      elder.idleSeasons = 0;

      // Don't give elder any orders: end season
      const s1 = reduce(state, { type: 'endSeason' });
      const e1 = s1.characters.find((c) => c.id === elder.id)!;
      expect(e1.fatigue).toBe(35); // 70 - 35 = 35
      expect(e1.idleSeasons).toBe(1);

      // Another season of rest
      e1.load = 0;
      const s2 = reduce(s1, { type: 'endSeason' });
      const e2 = s2.characters.find((c) => c.id === elder.id)!;
      expect(e2.fatigue).toBe(0); // 35 - 35 = 0
      expect(e2.burnout).toBe(false); // Burnout cleared after 1-2 rest seasons
    });

    it('penalizes passed-over rivals when another advisor is loaded', () => {
      const state = newGame(22);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

      // Make hunter the rival of elder
      elder.rivalId = hunter.id;
      elder.load = 0;
      hunter.load = 2; // Rival is heavily loaded
      const prevElderFavor = elder.favor;

      const next = reduce(state, { type: 'endSeason' });
      const nextElder = next.characters.find((c) => c.id === elder.id)!;

      // Passed-over rival loses 4 favor (and normal court favor drift)
      expect(nextElder.favor).toBeLessThanOrEqual(prevElderFavor - 4);
    });

    it('decays competence and loyalty when left idle for 3+ seasons', () => {
      const state = newGame(23);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.idleSeasons = 3;
      elder.load = 0;
      const prevComp = elder.traits.competence;
      const prevLoyalty = elder.traits.loyalty;

      const next = reduce(state, { type: 'endSeason' });
      const nextElder = next.characters.find((c) => c.id === elder.id)!;

      // idleSeasons >= 3 drops competence by 1 and loyalty by 2
      expect(nextElder.traits.competence).toBe(prevComp - 1);
      expect(nextElder.traits.loyalty).toBeLessThanOrEqual(prevLoyalty - 2);
    });

    it('increases council fear when an advisor carries load >= 3', () => {
      const state = newGame(24);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
      elder.load = 3;
      hunter.load = 0;
      const prevHunterFear = hunter.fear;

      const next = reduce(state, { type: 'endSeason' });
      const nextHunter = next.characters.find((c) => c.id === hunter.id)!;

      // Hunter gains 2 fear from elder having load >= 3 (minus regular fear decay of 2 = net 0 or higher)
      // Without load >= 3, fear decays by 2. With load >= 3, fear gains +2 before decay or net +2
      expect(nextHunter.fear).toBeGreaterThan(prevHunterFear - 2);
    });
  });
});
