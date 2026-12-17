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
import { withRaider } from './withRaider.ts';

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

  it('resolves the same environment event with identical RNG seeds and differs with another seed', () => {
    const events: EnvironmentEventDef[] = [
      {
        id: 'replay-drought',
        title: 'Replay Drought',
        weight: 10,
        when: {},
        flavorText: 'The replay drought arrives.',
        effects: {
          resources: { food: -20 },
          placeTraits: { water: -15 },
          flags: ['replay-drought'],
        },
        followUpBriefingId: 'drought-water-crisis',
      },
      {
        id: 'replay-harvest',
        title: 'Replay Harvest',
        weight: 10,
        when: {},
        flavorText: 'The replay harvest arrives.',
        effects: { resources: { food: 20 }, placeTraits: { water: 15 }, flags: ['replay-harvest'] },
      },
    ];
    const s1 = newGame(42);
    const s2 = newGame(42);
    const different = newGame(42);
    const initialFood = s1.resources.food;
    const initialWater = s1.world.places[s1.world.here]!.traits.water;
    const rng1 = Rng.fromSeed(1);
    const rng2 = Rng.fromSeed(1);
    const differentRng = Rng.fromSeed(8);

    resolveEnvironment(s1, rng1, events);
    resolveEnvironment(s2, rng2, events);
    resolveEnvironment(different, differentRng, events);

    expect(s1.resources.food).toBe(initialFood - 20);
    expect(s1.world.places[s1.world.here]!.traits.water).toBe(initialWater - 15);
    expect(s1.flags).toContain('replay-drought');
    expect(s1.log.some((entry) => entry.text === 'The replay drought arrives.')).toBe(true);
    expect(s1.pending.some((entry) => entry.briefingId === 'drought-water-crisis')).toBe(true);
    expect(s1.resources).toEqual(s2.resources);
    expect(s1.believed).toEqual(s2.believed);
    expect(s1.world).toEqual(s2.world);
    expect(s1.flags).toEqual(s2.flags);
    expect(s1.log).toEqual(s2.log);
    expect(s1.pending).toEqual(s2.pending);
    expect(s1.resolutions).toEqual(s2.resolutions);
    expect(rng1.state()).toEqual(rng2.state());
    expect(hashState(s1)).toBe(hashState(s2));
    expect(different.log.some((entry) => entry.text === 'The replay harvest arrives.')).toBe(true);
    expect(different.resources).not.toEqual(s1.resources);
    expect(hashState(different)).not.toBe(hashState(s1));
  });

  it('replays a season with an environment event deterministically', () => {
    const s1 = withRaider(newGame(5, { temperament: 'steady' }));
    const s2 = withRaider(newGame(5, { temperament: 'steady' }));

    const next1 = reduce(s1, { type: 'endSeason' });
    const next2 = reduce(s2, { type: 'endSeason' });

    expect(next1.log.some((entry) => entry.text.includes('Snow melts from the high ridges.'))).toBe(
      true,
    );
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

  it('falls back to an available living advisor when designated reporter office is absent', () => {
    const state = newGame(10);
    // Initial council only has elder and huntmaster; speaker has not joined.
    expect(state.characters.some((c) => c.office === 'speaker' && c.alive)).toBe(false);
    const livingCouncil = state.characters.filter((c) => c.alive);
    expect(livingCouncil.length).toBeGreaterThan(0);

    const eventWithSpeaker: EnvironmentEventDef = {
      id: 'test-speaker-event',
      title: 'Distant Trade Caravan',
      weight: 10,
      when: {},
      reporter: 'speaker',
      flavorText: '{presenter} observes riders along the ridgeline. "Foreign travelers approach."',
      effects: { resources: { cohesion: 2 } },
    };

    const rng = Rng.fromSeed(1);
    resolveEnvironment(state, rng, [eventWithSpeaker]);

    const logEntry = state.log.find((l) => l.text.includes('Foreign travelers approach.'));
    expect(logEntry).toBeDefined();
    expect(logEntry?.kind).toBe('report');
    expect(logEntry?.characterId).toBe(livingCouncil[0]!.id);
    expect(logEntry?.text.startsWith(`${livingCouncil[0]!.name} `)).toBe(true);
    expect(logEntry?.text).not.toContain(`${livingCouncil[0]!.name}: "`);
    expect(logEntry?.text).not.toContain('Your advisor');
  });

  it('keeps kind as season when reporter is undefined', () => {
    const state = newGame(10);
    const eventWithoutReporter: EnvironmentEventDef = {
      id: 'test-no-reporter-event',
      title: 'Solar Eclipse',
      weight: 10,
      when: {},
      flavorText: 'The sky turns dark in the middle of the day. A cold wind sighs across the camp.',
      effects: { resources: { cohesion: -2 } },
    };

    const rng = Rng.fromSeed(1);
    resolveEnvironment(state, rng, [eventWithoutReporter]);

    const logEntry = state.log.find((l) => l.text.includes('The sky turns dark'));
    expect(logEntry).toBeDefined();
    expect(logEntry?.kind).toBe('season');
    expect(logEntry?.characterId).toBeUndefined();
  });

  it('safely handles empty living council when reporter office is absent', () => {
    const state = newGame(10);
    for (const c of state.characters) {
      c.alive = false;
    }

    const eventWithSpeaker: EnvironmentEventDef = {
      id: 'test-speaker-dead-council',
      title: 'Distant Sign',
      weight: 10,
      when: {},
      reporter: 'speaker',
      flavorText: '{presenter} notices birds scattering.',
      effects: {},
    };

    const rng = Rng.fromSeed(1);
    resolveEnvironment(state, rng, [eventWithSpeaker]);

    const logEntry = state.log.find((l) => l.text.includes('notices birds scattering'));
    expect(logEntry).toBeDefined();
    expect(logEntry?.kind).toBe('season');
    expect(logEntry?.characterId).toBeUndefined();
  });

  it('regression: seed 5 spring-melt logs as report from a living advisor without placeholder', () => {
    const state = withRaider(newGame(5, { temperament: 'steady' }));
    const livingCouncil = state.characters.filter((c) => c.alive);
    const next = reduce(state, { type: 'endSeason' });

    const meltLog = next.log.find((l) => l.text.includes('Snow melts from the high ridges'));
    expect(meltLog).toBeDefined();
    expect(meltLog?.kind).toBe('report');
    expect(meltLog?.characterId).toBeDefined();
    expect(livingCouncil.some((c) => c.id === meltLog?.characterId)).toBe(true);
    expect(meltLog?.text).not.toContain('Your advisor');
    const matchedAdvisor = livingCouncil.find((c) => c.id === meltLog?.characterId);
    expect(meltLog?.text).toMatch(new RegExp(`^${matchedAdvisor?.name} smiles `));
    expect(meltLog?.text).not.toMatch(new RegExp(`^${matchedAdvisor?.name}: "`));
  });
});
