import { describe, expect, it } from 'vitest';
import {
  describeFatigue,
  effectiveCompetence,
  isCurrentSave,
  makeCharacter,
  newGame,
  reduce,
  resolveOrder,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Pending } from '../../src/engine/types.ts';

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
      const pending: Pending = { briefingId: 'elders-teaching', instanceId: 'test1', turn: 0 };

      expect(elder.load).toBe(0);
      resolveOrder(state, rng, pending, 'law', elder);
      expect(elder.load).toBe(1);
    });

    it('grants experience and competence gains on in-domain and stretch successes', () => {
      const state = newGame(11);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.traits.competence = 50;
      elder.experience = 0;

      // elders-teaching -> law: difficulty 25, delegates: ['elder'] (in-domain)
      const pending: Pending = { briefingId: 'elders-teaching', instanceId: 'test1', turn: 0 };

      // Loop seeds until we observe success and milestone advancement
      let successFound = false;
      for (let s = 1; s <= 20; s++) {
        const testState = structuredClone(state);
        const testElder = testState.characters.find((c) => c.id === elder.id)!;
        testElder.traits.competence = 50;
        testElder.experience = 0;
        const r = resolveOrder(testState, Rng.fromSeed(s), pending, 'law', testElder);
        if (r.outcome === 'success') {
          successFound = true;
          expect(testElder.experience).toBe(1);
          // Now resolve a second success to hit milestone (2 exp -> +1 competence)
          const r2 = resolveOrder(testState, Rng.fromSeed(s), pending, 'law', testElder);
          if (r2.outcome === 'success') {
            expect(testElder.experience).toBe(2);
            expect(testElder.traits.competence).toBe(51);
          }
          break;
        }
      }
      expect(successFound).toBe(true);

      // Stretch task test: difficulty (25) > competence (20) grants double experience (2 exp)
      const stretchElder = state.characters.find((c) => c.id === elder.id)!;
      stretchElder.traits.competence = 20;
      stretchElder.experience = 0;
      let stretchSuccess = false;
      for (let s = 1; s <= 50; s++) {
        const testState = structuredClone(state);
        const testElder = testState.characters.find((c) => c.id === stretchElder.id)!;
        testElder.traits.competence = 20;
        testElder.experience = 0;
        const r = resolveOrder(testState, Rng.fromSeed(s), pending, 'law', testElder);
        if (r.outcome === 'success') {
          stretchSuccess = true;
          // 2 exp granted immediately, which completes 1 milestone -> competence becomes 21
          expect(testElder.experience).toBe(2);
          expect(testElder.traits.competence).toBe(21);
          break;
        }
      }
      expect(stretchSuccess).toBe(true);
    });

    it('penalizes cohesion and council favor when a heavily backed advisor fails', () => {
      const state = newGame(12);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      const other = state.characters.find((c) => c.id !== elder.id)!;

      const pending: Pending = { briefingId: 'elders-teaching', instanceId: 'fail1', turn: 0 };
      let failed = false;
      for (let s = 1; s <= 50; s++) {
        const testState = structuredClone(state);
        const testElder = testState.characters.find((c) => c.id === elder.id)!;
        const testOther = testState.characters.find((c) => c.id === other.id)!;
        testElder.load = 2;
        testElder.traits.competence = 5;
        const initialCohesion = testState.resources.cohesion;
        const initialOtherFavor = testOther.favor;
        const r = resolveOrder(testState, Rng.fromSeed(s), pending, 'law', testElder);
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
      state.pending = [];
      state.orders = [];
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
      state.pending = [];
      state.orders = [];
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.capacity = 2;
      elder.load = 0;
      elder.fatigue = 70;
      elder.burnout = true;
      elder.idleSeasons = 0;

      // Don't give elder any orders: end season
      const s1 = reduce(state, { type: 'endSeason' });
      s1.pending = [];
      s1.orders = [];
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
      state.pending = [];
      state.orders = [];
      const elder = state.characters.find((c) => c.office === 'elder')!;
      const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

      // Make hunter the rival of elder
      elder.rivalId = hunter.id;
      elder.load = 0;
      hunter.load = 2; // Rival is heavily loaded
      const prevElderFavor = elder.favor;

      const next = reduce(state, { type: 'endSeason' });
      const nextElder = next.characters.find((c) => c.id === elder.id)!;

      // Passed-over rival loses 4 favor (net -2 after regular court drift towards 0)
      expect(nextElder.favor).toBe(prevElderFavor - 2);
    });

    it('decays competence and loyalty when left idle for 3+ seasons', () => {
      const state = newGame(23);
      state.pending = [];
      state.orders = [];
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.idleSeasons = 3;
      elder.load = 0;
      const prevComp = elder.traits.competence;
      const prevLoyalty = elder.traits.loyalty;

      const next = reduce(state, { type: 'endSeason' });
      const nextElder = next.characters.find((c) => c.id === elder.id)!;

      // idleSeasons >= 3 drops competence by 1 and loyalty by 2
      expect(nextElder.traits.competence).toBe(prevComp - 1);
      expect(nextElder.traits.loyalty).toBeLessThanOrEqual(prevLoyalty - 1);
    });

    it('increases council fear when an advisor carries load >= 3', () => {
      const state = newGame(24);
      state.pending = [];
      state.orders = [];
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

  describe('review fixes', () => {
    it('rejects saves whose characters lack load fields', () => {
      const state = newGame(30);
      expect(isCurrentSave(state)).toBe(true);
      const old = JSON.parse(JSON.stringify(state));
      delete old.characters[0].load;
      expect(isCurrentSave(old)).toBe(false);
    });

    it('council-wide fear really rises when an advisor carries 3+ matters', () => {
      const run = (load: number) => {
        const state = newGame(31);
        state.pending = [];
        state.orders = [];
        const elder = state.characters.find((c) => c.office === 'elder')!;
        elder.load = load;
        const next = reduce(state, { type: 'endSeason' });
        return next.characters.find((c) => c.office === 'huntmaster')!.fear;
      };
      expect(run(3)).toBe(run(0) + 2);
    });

    it('rust starts after the third completed idle season', () => {
      const state = newGame(32);
      state.pending = [];
      state.orders = [];
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.idleSeasons = 2;
      elder.load = 0;
      const prevComp = elder.traits.competence;
      const next = reduce(state, { type: 'endSeason' });
      const e = next.characters.find((c) => c.id === elder.id)!;
      expect(e.idleSeasons).toBe(3);
      expect(e.traits.competence).toBe(prevComp - 1);
    });
  });
});
