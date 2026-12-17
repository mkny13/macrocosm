import { describe, expect, it } from 'vitest';
import {
  getBriefing,
  getStandingDirective,
  registerStandingDirective,
  STANDING_DIRECTIVES,
  type StandingDirectiveDef,
} from '../../src/content/index.ts';
import { makeCharacter } from '../../src/engine/characters.ts';
import { hashState, newGame, reduce } from '../../src/engine/game.ts';
import { odds, standingBriefingBonus } from '../../src/engine/resolve.ts';
import { Rng } from '../../src/engine/rng.ts';
import { resolveStanding } from '../../src/engine/standing.ts';
import type { Action, Character, GameState } from '../../src/engine/types.ts';
import { sensibleBot } from '../../src/sim/bots.ts';

function setupFullCouncil(seed: number): GameState {
  const state = newGame(seed);
  const rng = Rng.fromSeed(seed + 999);
  for (const office of ['warleader', 'speaker'] as const) {
    state.characters.push(makeCharacter(rng, state, office));
    state.nextId += 1;
  }
  return state;
}

describe('Standing orders: engine and content', () => {
  it('loads all 8 starting directives from content', () => {
    expect(STANDING_DIRECTIVES.length).toBe(8);
    const ids = STANDING_DIRECTIVES.map((d) => d.id);
    expect(ids).toContain('ration-stores');
    expect(ids).toContain('hunt-near-camp');
    expect(ids).toContain('watch-direction');
    expect(ids).toContain('guard-camp');
    expect(ids).toContain('watch-advisor');
    expect(ids).toContain('train-young-hunters');
    expect(ids).toContain('recruit-warriors');
    expect(ids).toContain('keep-peace-strangers');

    for (const d of STANDING_DIRECTIVES) {
      expect(d.loadCost).toBeGreaterThanOrEqual(1);
      expect(d.offices.length).toBeGreaterThanOrEqual(1);
      expect(d.reportText.success).toBeTruthy();
      expect(d.reportText.partial).toBeTruthy();
      expect(d.reportText.failure).toBeTruthy();
    }
  });

  it('handles issueStanding and revokeStanding through reduce', () => {
    const s0 = setupFullCouncil(1);
    const elder = s0.characters.find((c) => c.office === 'elder')!;

    // Valid issue
    const action: Action = {
      type: 'issueStanding',
      directiveId: 'ration-stores',
      holderId: elder.id,
    };
    const s1 = reduce(s0, action);
    expect(s1).not.toBe(s0);
    expect(s1.standing).toHaveLength(1);
    expect(s1.standing![0]!.directiveId).toBe('ration-stores');
    expect(s1.standing![0]!.holderId).toBe(elder.id);
    const orderId = s1.standing![0]!.id;

    // Valid revoke
    const s2 = reduce(s1, { type: 'revokeStanding', id: orderId });
    expect(s2).not.toBe(s1);
    expect(s2.standing).toHaveLength(0);

    // Revoking non-existent id returns input unchanged
    const s3 = reduce(s2, { type: 'revokeStanding', id: 'non-existent' });
    expect(s3).toBe(s2);
  });

  describe('invalid issueStanding actions return state unchanged', () => {
    it('rejects unknown directive', () => {
      const s0 = setupFullCouncil(1);
      const elder = s0.characters.find((c) => c.office === 'elder')!;
      const s1 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'unknown-directive-xyz',
        holderId: elder.id,
      });
      expect(s1).toBe(s0);
    });

    it('rejects wrong office', () => {
      const s0 = setupFullCouncil(1);
      const hunter = s0.characters.find((c) => c.office === 'huntmaster')!;
      // ration-stores is elder only
      const s1 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: hunter.id,
      });
      expect(s1).toBe(s0);
    });

    it('rejects dead or non-existent holder', () => {
      const s0 = setupFullCouncil(1);
      const elder = s0.characters.find((c) => c.office === 'elder')!;
      elder.alive = false;
      const s1 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elder.id,
      });
      expect(s1).toBe(s0);

      const s2 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: 'c99999',
      });
      expect(s2).toBe(s0);
    });

    it('rejects missing or invalid target when target is required', () => {
      const s0 = setupFullCouncil(1);
      const speaker = s0.characters.find((c) => c.office === 'speaker')!;
      const elder = s0.characters.find((c) => c.office === 'elder')!;

      // watch-advisor requires target: 'character'
      // Missing target
      const s1 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'watch-advisor',
        holderId: speaker.id,
      });
      expect(s1).toBe(s0);

      // Self target
      const s2 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'watch-advisor',
        holderId: speaker.id,
        target: speaker.id,
      });
      expect(s2).toBe(s0);

      // Dead target
      elder.alive = false;
      const s3 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'watch-advisor',
        holderId: speaker.id,
        target: elder.id,
      });
      expect(s3).toBe(s0);
    });

    it('rejects duplicate directive for the same holder', () => {
      const s0 = setupFullCouncil(1);
      const elder = s0.characters.find((c) => c.office === 'elder')!;
      const s1 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elder.id,
      });
      expect(s1.standing).toHaveLength(1);

      // Same directive again
      const s2 = reduce(s1, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elder.id,
      });
      expect(s2).toBe(s1);
    });

    it('enforces cap of at most 2 standing orders per holder', () => {
      const s0 = setupFullCouncil(1);
      const hunter = s0.characters.find((c) => c.office === 'huntmaster')!;
      const s1 = reduce(s0, {
        type: 'issueStanding',
        directiveId: 'hunt-near-camp',
        holderId: hunter.id,
      });
      expect(s1.standing).toHaveLength(1);

      const s2 = reduce(s1, {
        type: 'issueStanding',
        directiveId: 'train-young-hunters',
        holderId: hunter.id,
      });
      expect(s2.standing).toHaveLength(2);

      // Third order for hunter (watch-direction allows huntmaster or warleader)
      const s3 = reduce(s2, {
        type: 'issueStanding',
        directiveId: 'watch-direction',
        holderId: hunter.id,
      });
      expect(s3).toBe(s2);
    });
  });

  it('determinism: same seed and actions give the same hashState', () => {
    let baseline = setupFullCouncil(42);
    baseline = reduce(baseline, { type: 'endSeason' });
    baseline = reduce(baseline, { type: 'endSeason' });
    const baseHash = hashState(baseline);

    const run = () => {
      let state = setupFullCouncil(42);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

      state = reduce(state, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elder.id,
      });
      state = reduce(state, {
        type: 'issueStanding',
        directiveId: 'hunt-near-camp',
        holderId: hunter.id,
      });
      state = reduce(state, { type: 'endSeason' });
      state = reduce(state, { type: 'endSeason' });
      return state;
    };

    const s1 = run();
    const s2 = run();
    expect(s1.standing).toHaveLength(2);
    expect(s1.standing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ directiveId: 'ration-stores' }),
        expect.objectContaining({ directiveId: 'hunt-near-camp' }),
      ]),
    );
    expect(s1.resolutions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ standing: true, briefingId: 'ration-stores' }),
        expect.objectContaining({ standing: true, briefingId: 'hunt-near-camp' }),
      ]),
    );
    expect(hashState(s1)).not.toBe(baseHash);
    expect(hashState(s1)).toBe(hashState(s2));
    expect(s1.resolutions).toEqual(s2.resolutions);
  });

  it('a high-competence, loyal holder gets success more often than a low-competence, disloyal one over 200 seeded seasons', () => {
    let highSuccesses = 0;
    let lowSuccesses = 0;

    for (let seed = 1; seed <= 200; seed++) {
      // High competence & loyalty
      let sHigh = setupFullCouncil(seed);
      const elderHigh = sHigh.characters.find((c) => c.office === 'elder')!;
      elderHigh.traits.competence = 90;
      elderHigh.traits.loyalty = 95;
      elderHigh.traits.ambition = 10;
      sHigh = reduce(sHigh, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elderHigh.id,
      });
      sHigh = reduce(sHigh, { type: 'endSeason' });
      const resHigh = sHigh.resolutions.find(
        (r) => r.standing && r.delegateId === elderHigh.id && r.turn === 0,
      );
      if (resHigh?.outcome === 'success') highSuccesses++;

      // Low competence & loyalty
      let sLow = setupFullCouncil(seed);
      const elderLow = sLow.characters.find((c) => c.office === 'elder')!;
      elderLow.traits.competence = 10;
      elderLow.traits.loyalty = 10;
      elderLow.traits.ambition = 90;
      sLow = reduce(sLow, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elderLow.id,
      });
      sLow = reduce(sLow, { type: 'endSeason' });
      const resLow = sLow.resolutions.find(
        (r) => r.standing && r.delegateId === elderLow.id && r.turn === 0,
      );
      if (resLow?.outcome === 'success') lowSuccesses++;
    }

    expect(highSuccesses).toBeGreaterThan(lowSuccesses);
    expect(highSuccesses).toBeGreaterThan(120);
    expect(lowSuccesses).toBeLessThan(80);
  });

  it('reported effects can differ from true effects when the holder lies', () => {
    let foundLie = false;
    for (let seed = 1; seed <= 100; seed++) {
      let state = setupFullCouncil(seed);
      const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
      // Make hunter incompetent, dishonest, and fearful
      hunter.traits.competence = 5;
      hunter.traits.honesty = 5;
      hunter.fear = 90;
      hunter.traits.loyalty = 30;

      state = reduce(state, {
        type: 'issueStanding',
        directiveId: 'hunt-near-camp',
        holderId: hunter.id,
      });
      state = reduce(state, { type: 'endSeason' });

      const res = state.resolutions.find((r) => r.standing && r.delegateId === hunter.id);
      if (res?.lied) {
        foundLie = true;
        expect(res.outcome).not.toBe('success');
        expect(res.reportedOutcome).toBe('success');
        expect(res.reportedEffects).not.toEqual(res.trueEffects);
        break;
      }
    }
    expect(foundLie).toBe(true);
  });

  it("a holder's load rises by loadCost every season held", () => {
    let state = setupFullCouncil(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const directive = getStandingDirective('ration-stores');
    expect(directive.loadCost).toBeGreaterThanOrEqual(1);

    state = reduce(state, {
      type: 'issueStanding',
      directiveId: 'ration-stores',
      holderId: elder.id,
    });

    // 1. Direct engine check: resolveStanding increases holder's load by directive.loadCost
    const directState = JSON.parse(JSON.stringify(state)) as GameState;
    const directElder = directState.characters.find((c) => c.id === elder.id)!;
    const initialLoad = directElder.load;
    resolveStanding(directState, Rng.fromSeed(42));
    expect(directElder.load).toBe(initialLoad + directive.loadCost);
    expect(directElder.idleSeasons).toBe(0);

    // 2. Full endSeason check: load pushes elder above capacity, inducing court fatigue
    const currentElder = state.characters.find((c) => c.id === elder.id)!;
    currentElder.load = currentElder.capacity; // exactly at capacity
    currentElder.fatigue = 0;
    state = reduce(state, { type: 'endSeason' });

    // With loadCost added during resolveStanding, load exceeded capacity during court,
    // causing fatigue accumulation (+25) and resetting idleSeasons
    const elderAfter = state.characters.find((c) => c.id === elder.id)!;
    expect(elderAfter.fatigue).toBe(25);
    expect(elderAfter.idleSeasons).toBe(0);

    const res = state.resolutions.find((r) => r.standing && r.delegateId === elder.id);
    expect(res).toBeDefined();
  });

  it('a rested holder gets success more often and produces better true effects than a fatigued, burned out holder over 200 seeded seasons', () => {
    let restedSuccesses = 0;
    let fatiguedSuccesses = 0;
    let restedFoodGained = 0;
    let fatiguedFoodGained = 0;

    for (let seed = 1; seed <= 200; seed++) {
      // Rested holder
      let sRested = setupFullCouncil(seed);
      const elderRested = sRested.characters.find((c) => c.office === 'elder')!;
      elderRested.traits.competence = 50;
      elderRested.traits.loyalty = 80;
      elderRested.traits.ambition = 20;
      elderRested.fatigue = 0;
      elderRested.burnout = false;
      elderRested.load = 0;
      sRested = reduce(sRested, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elderRested.id,
      });
      const foodBeforeRested = sRested.resources.food;
      sRested = reduce(sRested, { type: 'endSeason' });
      const resRested = sRested.resolutions.find(
        (r) => r.standing && r.delegateId === elderRested.id && r.turn === 0,
      );
      if (resRested?.outcome === 'success') restedSuccesses++;
      restedFoodGained += sRested.resources.food - foodBeforeRested;

      // Fatigued & burned out holder
      let sFatigued = setupFullCouncil(seed);
      const elderFatigued = sFatigued.characters.find((c) => c.office === 'elder')!;
      elderFatigued.traits.competence = 50;
      elderFatigued.traits.loyalty = 80;
      elderFatigued.traits.ambition = 20;
      elderFatigued.fatigue = 80;
      elderFatigued.burnout = true;
      elderFatigued.load = 0;
      sFatigued = reduce(sFatigued, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elderFatigued.id,
      });
      const foodBeforeFatigued = sFatigued.resources.food;
      sFatigued = reduce(sFatigued, { type: 'endSeason' });
      const resFatigued = sFatigued.resolutions.find(
        (r) => r.standing && r.delegateId === elderFatigued.id && r.turn === 0,
      );
      if (resFatigued?.outcome === 'success') fatiguedSuccesses++;
      fatiguedFoodGained += sFatigued.resources.food - foodBeforeFatigued;
    }

    expect(restedSuccesses).toBeGreaterThan(fatiguedSuccesses);
    expect(restedSuccesses).toBeGreaterThan(100);
    expect(fatiguedSuccesses).toBeLessThan(80);
    expect(restedFoodGained).toBeGreaterThan(fatiguedFoodGained);
  });

  it('an unburdened holder gets success more often and produces better true effects than an overloaded holder over 200 seeded seasons', () => {
    let unburdenedSuccesses = 0;
    let overloadedSuccesses = 0;
    let unburdenedFoodGained = 0;
    let overloadedFoodGained = 0;

    for (let seed = 1; seed <= 200; seed++) {
      // Unburdened holder
      let sUnburdened = setupFullCouncil(seed);
      const elderUnburdened = sUnburdened.characters.find((c) => c.office === 'elder')!;
      elderUnburdened.traits.competence = 50;
      elderUnburdened.traits.loyalty = 80;
      elderUnburdened.traits.ambition = 20;
      elderUnburdened.capacity = 2;
      elderUnburdened.load = 0;
      elderUnburdened.fatigue = 0;
      sUnburdened = reduce(sUnburdened, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elderUnburdened.id,
      });
      const foodBeforeUnburdened = sUnburdened.resources.food;
      sUnburdened = reduce(sUnburdened, { type: 'endSeason' });
      const resUnburdened = sUnburdened.resolutions.find(
        (r) => r.standing && r.delegateId === elderUnburdened.id && r.turn === 0,
      );
      if (resUnburdened?.outcome === 'success') unburdenedSuccesses++;
      unburdenedFoodGained += sUnburdened.resources.food - foodBeforeUnburdened;

      // Overloaded holder (load far exceeds capacity)
      let sOverloaded = setupFullCouncil(seed);
      const elderOverloaded = sOverloaded.characters.find((c) => c.office === 'elder')!;
      elderOverloaded.traits.competence = 50;
      elderOverloaded.traits.loyalty = 80;
      elderOverloaded.traits.ambition = 20;
      elderOverloaded.capacity = 2;
      elderOverloaded.load = 6;
      elderOverloaded.fatigue = 0;
      sOverloaded = reduce(sOverloaded, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elderOverloaded.id,
      });
      const foodBeforeOverloaded = sOverloaded.resources.food;
      sOverloaded = reduce(sOverloaded, { type: 'endSeason' });
      const resOverloaded = sOverloaded.resolutions.find(
        (r) => r.standing && r.delegateId === elderOverloaded.id && r.turn === 0,
      );
      if (resOverloaded?.outcome === 'success') overloadedSuccesses++;
      overloadedFoodGained += sOverloaded.resources.food - foodBeforeOverloaded;
    }

    expect(unburdenedSuccesses).toBeGreaterThan(overloadedSuccesses);
    expect(unburdenedSuccesses).toBeGreaterThan(100);
    expect(overloadedSuccesses).toBeLessThan(40);
    expect(unburdenedFoodGained).toBeGreaterThan(overloadedFoodGained);
  });

  it('demonstrates deterministic outcome and true effects degradation when holder is fatigued or overloaded', () => {
    // Seed 5 with competence 50 on ration-stores (difficulty 40):
    // fresh roll succeeds (60% odds), fatigued partially succeeds (30% odds), overloaded fails (10% odds)
    const runForSeed5 = (mod: (c: Character) => void) => {
      let state = newGame(5);
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.traits.competence = 50;
      elder.traits.loyalty = 80;
      elder.traits.ambition = 20;
      mod(elder);
      state = reduce(state, {
        type: 'issueStanding',
        directiveId: 'ration-stores',
        holderId: elder.id,
      });
      state = reduce(state, { type: 'endSeason' });
      const res = state.resolutions.find(
        (r) => r.standing && r.delegateId === elder.id && r.turn === 0,
      )!;
      return {
        outcome: res.outcome,
        trueEffects: res.trueEffects,
      };
    };

    const freshResult = runForSeed5((e) => {
      e.load = 0;
      e.fatigue = 0;
      e.burnout = false;
    });
    expect(freshResult.outcome).toBe('success');
    expect(freshResult.trueEffects).toEqual({ resources: { food: 2, cohesion: -1 } });

    const fatiguedResult = runForSeed5((e) => {
      e.load = 0;
      e.fatigue = 80;
      e.burnout = true;
    });
    expect(fatiguedResult.outcome).toBe('partial');
    expect(fatiguedResult.trueEffects).toEqual({ resources: { food: 1, cohesion: -1 } });

    const overloadedResult = runForSeed5((e) => {
      e.capacity = 2;
      e.load = 6;
      e.fatigue = 0;
      e.burnout = false;
    });
    expect(overloadedResult.outcome).toBe('failure');
    expect(overloadedResult.trueEffects).toEqual({ resources: { cohesion: -2 } });
  });

  it('drops an order when its holder dies or is banished', () => {
    let state = setupFullCouncil(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    state = reduce(state, {
      type: 'issueStanding',
      directiveId: 'ration-stores',
      holderId: elder.id,
    });
    expect(state.standing).toHaveLength(1);

    // Banish elder
    state = reduce(state, { type: 'treat', characterId: elder.id, treatment: 'banish' });
    state = reduce(state, { type: 'endSeason' });

    expect(state.standing).toHaveLength(0);
    const droppedLog = state.log.find(
      (l) =>
        l.kind === 'court' && l.text.includes('Ration the stores') && l.text.includes('living'),
    );
    expect(droppedLog).toBeDefined();
  });

  it('drops an order when its target dies', () => {
    let state = setupFullCouncil(1);
    const speaker = state.characters.find((c) => c.office === 'speaker')!;
    const elder = state.characters.find((c) => c.office === 'elder')!;

    state = reduce(state, {
      type: 'issueStanding',
      directiveId: 'watch-advisor',
      holderId: speaker.id,
      target: elder.id,
    });
    expect(state.standing).toHaveLength(1);

    // Elder dies in current state
    const targetElder = state.characters.find((c) => c.id === elder.id)!;
    targetElder.alive = false;
    state = reduce(state, { type: 'endSeason' });

    expect(state.standing).toHaveLength(0);
    const droppedLog = state.log.find(
      (l) =>
        l.kind === 'court' && l.text.includes('Watch a named advisor') && l.text.includes('target'),
    );
    expect(droppedLog).toBeDefined();
  });

  it('adds a directive in a fixture with no engine change', () => {
    const fixtureDirective: StandingDirectiveDef = {
      id: 'fixture-test-directive',
      label: 'Fixture Directive',
      description: 'A test fixture directive to prove content-driven engine architecture.',
      offices: ['elder'],
      difficulty: 10,
      loadCost: 1,
      success: { resources: { knowledge: 3 } },
      partial: { resources: { knowledge: 1 } },
      failure: { resources: { knowledge: 0 } },
      reportText: {
        success: '{holder}: "Fixture test succeeded."',
        partial: '{holder}: "Fixture test partial."',
        failure: '{holder}: "Fixture test failed."',
      },
    };

    registerStandingDirective(fixtureDirective);
    expect(getStandingDirective('fixture-test-directive')).toEqual(fixtureDirective);

    let state = setupFullCouncil(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    state = reduce(state, {
      type: 'issueStanding',
      directiveId: 'fixture-test-directive',
      holderId: elder.id,
    });
    expect(state.standing).toHaveLength(1);

    state = reduce(state, { type: 'endSeason' });
    const res = state.resolutions.find(
      (r) => r.standing && r.briefingId === 'fixture-test-directive',
    );
    expect(res).toBeDefined();
    const log = state.log.find((l) => l.standing && l.text.includes('Fixture test'));
    expect(log).toBeDefined();
  });

  it('revealTargetTrait nudges perceived trait toward truth on success', () => {
    let nudged = false;
    for (let seed = 1; seed <= 50; seed++) {
      let state = setupFullCouncil(seed);
      const speaker = state.characters.find((c) => c.office === 'speaker')!;
      const elder = state.characters.find((c) => c.office === 'elder')!;

      // Ensure speaker is very competent so success happens
      speaker.traits.competence = 95;
      speaker.traits.loyalty = 95;

      // Set elder's true loyalty different from perceived loyalty
      elder.traits.loyalty = 80;
      elder.perceived.loyalty = 40;

      state = reduce(state, {
        type: 'issueStanding',
        directiveId: 'watch-advisor',
        holderId: speaker.id,
        target: elder.id,
      });

      state = reduce(state, { type: 'endSeason' });
      const currentElder = state.characters.find((c) => c.id === elder.id)!;
      const res = state.resolutions.find(
        (r) => r.standing && r.delegateId === speaker.id && r.briefingId === 'watch-advisor',
      );
      if (res && res.outcome === 'success') {
        expect(currentElder.perceived.loyalty).toBe(41);
        nudged = true;
        break;
      }
    }
    expect(nudged).toBe(true);
  });

  function mockElderBriefing(turn: number): GameState['pending'][number] {
    return {
      briefingId: 'elder-briefing',
      instanceId: 'inst-1',
      turn,
      options: [
        {
          id: 'opt-elder',
          label: 'Elder task',
          clarity: 100,
          difficulty: 0,
          delegates: ['elder'],
          tempts: [],
          offends: [],
          success: {},
          partial: {},
          failure: {},
          done: 'did elder task',
        },
      ],
    };
  }

  it('sensibleBot revokes active standing order when pending briefing would overload holder', () => {
    let state = setupFullCouncil(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    elder.load = 1;
    elder.capacity = 2;
    state.believed.food = 50; // standingWanted('ration-stores') is true

    // Issue active ration-stores order for elder
    state = reduce(state, {
      type: 'issueStanding',
      directiveId: 'ration-stores',
      holderId: elder.id,
    });
    expect(state.standing).toHaveLength(1);
    const orderId = state.standing![0]!.id;

    // Add a pending briefing delegated to elder
    state.pending = [mockElderBriefing(state.turn)];

    const actions = sensibleBot(state, Rng.fromSeed(42));
    const revokeAction = actions.find((a) => a.type === 'revokeStanding');
    expect(revokeAction).toEqual({ type: 'revokeStanding', id: orderId });
    // And does not issue a new standing order that would push elder's projected load past capacity
    const issueAction = actions.find((a) => a.type === 'issueStanding' && a.holderId === elder.id);
    expect(issueAction).toBeUndefined();
  });

  it('sensibleBot does not issue new standing order when it would overload holder', () => {
    const state = setupFullCouncil(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    elder.load = 1;
    elder.capacity = 2;
    state.believed.food = 50; // standingWanted('ration-stores') is true
    state.standing = [];

    state.pending = [mockElderBriefing(state.turn)];

    const actions = sensibleBot(state, Rng.fromSeed(42));
    const issueAction = actions.find(
      (a) => a.type === 'issueStanding' && a.directiveId === 'ration-stores',
    );
    expect(issueAction).toBeUndefined();
  });

  it('sensibleBot retains active standing order when holder has sufficient capacity', () => {
    let state = setupFullCouncil(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    elder.load = 0;
    elder.capacity = 2;
    state.believed.food = 50;

    state = reduce(state, {
      type: 'issueStanding',
      directiveId: 'ration-stores',
      holderId: elder.id,
    });
    expect(state.standing).toHaveLength(1);

    state.pending = [mockElderBriefing(state.turn)];

    const actions = sensibleBot(state, Rng.fromSeed(42));
    const revokeAction = actions.find((a) => a.type === 'revokeStanding');
    expect(revokeAction).toBeUndefined();
  });

  describe('boostsBriefings only applies while the holder serves', () => {
    const huntOdds = (state: GameState): number => {
      const briefing = getBriefing('great-hunt');
      const far = briefing.options.find((o) => o.id === 'far')!;
      const elder = state.characters.find((c) => c.office === 'elder')!;
      elder.traits.competence = 50;
      return odds(elder, far, briefing, false, standingBriefingBonus(state, 'great-hunt', 'far'))
        .success;
    };
    const withTraining = (): { state: GameState; huntmaster: Character } => {
      let state = setupFullCouncil(1);
      const hm = state.characters.find((c) => c.office === 'huntmaster')!;
      state = reduce(state, {
        type: 'issueStanding',
        directiveId: 'train-young-hunters',
        holderId: hm.id,
      });
      expect(state.standing).toHaveLength(1);
      return { state, huntmaster: state.characters.find((c) => c.id === hm.id)! };
    };

    it('a living, serving huntmaster training hunters adds +10 to great-hunt success odds', () => {
      const base = huntOdds(setupFullCouncil(1));
      const { state } = withTraining();
      expect(standingBriefingBonus(state, 'great-hunt', 'far')).toBe(10);
      expect(huntOdds(state)).toBe(base + 10);
    });

    it('a banished huntmaster no longer boosts great-hunt odds', () => {
      const base = huntOdds(setupFullCouncil(1));
      const { state, huntmaster } = withTraining();
      const after = reduce(state, {
        type: 'treat',
        characterId: huntmaster.id,
        treatment: 'banish',
      });
      expect(after.characters.find((c) => c.id === huntmaster.id)?.alive ?? false).toBe(false);
      expect(after.standing).toHaveLength(1);
      expect(standingBriefingBonus(after, 'great-hunt', 'far')).toBe(0);
      expect(huntOdds(after)).toBe(base);
    });

    it('a dead huntmaster no longer boosts great-hunt odds', () => {
      const { state, huntmaster } = withTraining();
      huntmaster.alive = false;
      expect(standingBriefingBonus(state, 'great-hunt', 'far')).toBe(0);
    });

    it('a huntmaster moved out of office no longer boosts great-hunt odds', () => {
      const { state, huntmaster } = withTraining();
      huntmaster.office = 'elder';
      expect(standingBriefingBonus(state, 'great-hunt', 'far')).toBe(0);
    });

    it('a character-targeted directive stops boosting when its target dies', () => {
      registerStandingDirective({
        id: 'fixture-targeted-boost',
        label: 'Fixture targeted boost',
        description: 'Test fixture: a targeted directive that boosts the great hunt.',
        offices: ['speaker'],
        target: 'character',
        difficulty: 10,
        loadCost: 1,
        success: {},
        partial: {},
        failure: {},
        boostsBriefings: { ids: ['great-hunt'], bonus: 7 },
        reportText: { success: 's', partial: 'p', failure: 'f' },
      });
      let state = setupFullCouncil(1);
      const speaker = state.characters.find((c) => c.office === 'speaker')!;
      const elder = state.characters.find((c) => c.office === 'elder')!;
      state = reduce(state, {
        type: 'issueStanding',
        directiveId: 'fixture-targeted-boost',
        holderId: speaker.id,
        target: elder.id,
      });
      expect(state.standing).toHaveLength(1);
      expect(standingBriefingBonus(state, 'great-hunt', 'far')).toBe(7);
      state.characters.find((c) => c.id === elder.id)!.alive = false;
      expect(standingBriefingBonus(state, 'great-hunt', 'far')).toBe(0);
    });

    it('banishing the huntmaster mid-season stops his training order from changing the great hunt (seed 5)', () => {
      // Seed 5 opens with the great hunt. Before the fix the departed huntmaster's
      // +10 turned this hunt from failure into partial success.
      const play = (issueTraining: boolean): GameState => {
        let s = newGame(5, { temperament: 'steady' });
        const p = s.pending.find((x) => x.briefingId === 'great-hunt')!;
        expect(p).toBeDefined();
        const hm = s.characters.find((c) => c.office === 'huntmaster')!;
        const elder = s.characters.find((c) => c.office === 'elder')!;
        if (issueTraining) {
          s = reduce(s, {
            type: 'issueStanding',
            directiveId: 'train-young-hunters',
            holderId: hm.id,
          });
          expect(s.standing).toHaveLength(1);
        }
        s = reduce(s, {
          type: 'order',
          order: { instanceId: p.instanceId, optionId: 'far', delegateId: elder.id },
        });
        s = reduce(s, { type: 'treat', characterId: hm.id, treatment: 'banish' });
        return reduce(s, { type: 'endSeason' });
      };
      const outcome = (s: GameState) =>
        s.resolutions.find((r) => r.briefingId === 'great-hunt' && !r.standing)!.outcome;
      const trained = play(true);
      const untrained = play(false);
      expect(outcome(untrained)).toBe('failure');
      expect(outcome(trained)).toBe('failure');
      expect(trained.standing).toHaveLength(0);
      expect(
        trained.log.some((l) => l.kind === 'court' && l.text.includes('Train young hunters')),
      ).toBe(true);
    });
  });
});
