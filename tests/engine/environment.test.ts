import { describe, expect, it } from 'vitest';
import {
  ENVIRONMENT_EVENTS,
  type EnvironmentEventDef,
  getBriefing,
  getEnvironmentEvent,
} from '../../src/content/index.ts';
import { environmentEventSchema } from '../../src/content/schema.ts';
import { matchesEnvironmentCondition, resolveEnvironment } from '../../src/engine/environment.ts';
import { hashState, newGame, presenterOf, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';

describe('environment events schema & content', () => {
  it('authors 8 to 12 environment events', () => {
    expect(ENVIRONMENT_EVENTS.length).toBeGreaterThanOrEqual(8);
    expect(ENVIRONMENT_EVENTS.length).toBeLessThanOrEqual(12);
  });

  it('has unique environment event ids', () => {
    const ids = ENVIRONMENT_EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('all environment events validate against schema', () => {
    for (const event of ENVIRONMENT_EVENTS) {
      expect(() => environmentEventSchema.parse(event)).not.toThrow();
    }
  });

  it('at least 5 environment events have followUpBriefingId referencing a valid briefing', () => {
    const withFollowUp = ENVIRONMENT_EVENTS.filter((e) => e.followUpBriefingId);
    expect(withFollowUp.length).toBeGreaterThanOrEqual(5);
    for (const e of withFollowUp) {
      const b = getBriefing(e.followUpBriefingId!);
      expect(b).toBeDefined();
      expect(b.options.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('retrieves event by id using getEnvironmentEvent', () => {
    const first = ENVIRONMENT_EVENTS[0]!;
    expect(getEnvironmentEvent(first.id)).toEqual(first);
    expect(() => getEnvironmentEvent('non-existent-event')).toThrow();
  });
});

describe('environment condition matching', () => {
  it('matches season conditions', () => {
    const state = newGame(10);
    state.turn = 0; // Spring (season 0)
    expect(matchesEnvironmentCondition(state, { seasons: [0, 1] })).toBe(true);
    expect(matchesEnvironmentCondition(state, { seasons: [2, 3] })).toBe(false);
  });

  it('matches place kind conditions', () => {
    const state = newGame(10);
    const place = state.world.places[state.world.here]!;
    expect(matchesEnvironmentCondition(state, { placeKinds: [place.kind] })).toBe(true);
    const otherKind = place.kind === 'valley' ? 'hill-country' : 'valley';
    expect(matchesEnvironmentCondition(state, { placeKinds: [otherKind] })).toBe(false);
  });

  it('matches place traits min and max', () => {
    const state = newGame(10);
    const place = state.world.places[state.world.here]!;
    place.traits.game = 60;
    place.traits.water = 40;

    expect(matchesEnvironmentCondition(state, { minPlaceTraits: { game: 50 } })).toBe(true);
    expect(matchesEnvironmentCondition(state, { minPlaceTraits: { game: 70 } })).toBe(false);
    expect(matchesEnvironmentCondition(state, { maxPlaceTraits: { water: 50 } })).toBe(true);
    expect(matchesEnvironmentCondition(state, { maxPlaceTraits: { water: 30 } })).toBe(false);
  });

  it('matches flag requirements and forbidden flags', () => {
    const state = newGame(10);
    state.flags.push('test-flag');

    expect(matchesEnvironmentCondition(state, { requiresFlags: ['test-flag'] })).toBe(true);
    expect(matchesEnvironmentCondition(state, { requiresFlags: ['missing-flag'] })).toBe(false);
    expect(matchesEnvironmentCondition(state, { forbidsFlags: ['test-flag'] })).toBe(false);
    expect(matchesEnvironmentCondition(state, { forbidsFlags: ['missing-flag'] })).toBe(true);
  });

  it('matches resource thresholds', () => {
    const state = newGame(10);
    state.resources.food = 100;

    expect(matchesEnvironmentCondition(state, { minResources: { food: 80 } })).toBe(true);
    expect(matchesEnvironmentCondition(state, { minResources: { food: 120 } })).toBe(false);
    expect(matchesEnvironmentCondition(state, { maxResources: { food: 120 } })).toBe(true);
    expect(matchesEnvironmentCondition(state, { maxResources: { food: 80 } })).toBe(false);
  });
});

describe('environment resolution in engine', () => {
  it('applies resource and place trait effects directly to state', () => {
    const state = newGame(42);
    const place = state.world.places[state.world.here]!;
    const initialFood = state.resources.food;
    const initialGame = place.traits.game;

    const testEvent: EnvironmentEventDef = {
      id: 'test-event',
      title: 'Test Drought',
      weight: 10,
      when: {},
      flavorText: 'The heat bakes the earth.',
      effects: {
        resources: { food: -20 },
        placeTraits: { game: -15 },
        flags: ['drought-endured'],
      },
    };

    const rng = Rng.fromSeed(1);
    resolveEnvironment(state, rng, [testEvent]);

    expect(state.resources.food).toBe(initialFood - 20);
    expect(place.traits.game).toBe(initialGame - 15);
    expect(state.flags).toContain('drought-endured');
    expect(state.log.some((l) => l.text.includes('The heat bakes the earth.'))).toBe(true);
  });

  it('queues followUpBriefingId in pending when specified', () => {
    const state = newGame(42);
    const initialPendingCount = state.pending.length;

    const eventWithFollowUp: EnvironmentEventDef = {
      id: 'test-event-follow-up',
      title: 'Test Fire',
      weight: 10,
      when: {},
      flavorText: 'Smoke rises on the horizon.',
      effects: { resources: { food: -10 } },
      followUpBriefingId: 'grass-fire-approaching',
    };

    const rng = Rng.fromSeed(1);
    resolveEnvironment(state, rng, [eventWithFollowUp]);

    const queued = state.pending.find((p) => p.briefingId === 'grass-fire-approaching');
    expect(queued).toBeDefined();
    expect(state.pending.length).toBe(initialPendingCount + 1);
  });

  it('allows dishonest or fearful advisor to shade bad news in believed', () => {
    const state = newGame(42);
    const huntmaster = state.characters.find((c) => c.office === 'huntmaster')!;
    huntmaster.traits.honesty = 0; // completely dishonest
    huntmaster.fear = 100; // completely terrified

    const initialFoodTruth = state.resources.food;
    const initialFoodBelieved = state.believed.food;

    const lossEvent: EnvironmentEventDef = {
      id: 'test-loss-event',
      title: 'Herds Flee',
      weight: 10,
      when: {},
      reporter: 'huntmaster',
      flavorText: 'The gazelle bolted beyond the ridge.',
      effects: { resources: { food: -30 } },
    };

    const rng = Rng.fromSeed(1);
    resolveEnvironment(state, rng, [lossEvent]);

    expect(state.resources.food).toBe(initialFoodTruth - 30);
    // Believed should be shaded (smaller loss reported than reality: -10 instead of -30)
    expect(state.believed.food).toBe(initialFoodBelieved - 10);
    expect(state.believed.food).toBeGreaterThan(state.resources.food);
    const envRes = state.resolutions.find((r) => r.lied && r.delegateId === huntmaster.id);
    expect(envRes).toBeDefined();
    expect(envRes?.lied).toBe(true);
    expect(envRes?.exposed).toBe(false);
  });

  it('is deterministic across identical seeds', () => {
    const s1 = newGame(99);
    const s2 = newGame(99);

    const next1 = reduce(s1, { type: 'endSeason' });
    const next2 = reduce(s2, { type: 'endSeason' });

    expect(hashState(next1)).toBe(hashState(next2));
  });

  it('grass-fire-approaching briefing presenter is available on starting council', () => {
    const state = newGame(266);
    const fireBriefing = getBriefing('grass-fire-approaching');
    const presenter = presenterOf(state, fireBriefing);
    expect(presenter).toBeDefined();
    expect(state.characters.some((c) => c.office === fireBriefing.presenter && c.alive)).toBe(true);
  });

  it('unanswered grass-fire-approaching resolves and records consequence without being discarded', () => {
    const state = newGame(266);
    state.pending.push({
      briefingId: 'grass-fire-approaching',
      instanceId: `b${state.nextId++}`,
      turn: state.turn,
    });
    const next = reduce(state, { type: 'endSeason' });
    const resolution = next.resolutions.find((r) => r.briefingId === 'grass-fire-approaching');
    expect(resolution).toBeDefined();
    expect(resolution?.executedOptionId).toBeDefined();
  });
});
