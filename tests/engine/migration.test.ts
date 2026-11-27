import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildMigrationOptions,
  DAYS_PER_SEASON,
  GAME_DEPLETION_RATE,
  GAME_FLOOR,
  GAME_RECOVERY_RATE,
  getNeighbors,
  hashState,
  newGame,
  ROAD_FOOD_COST,
  reduce,
  travelSeasons,
} from '../../src/engine/index.ts';
import type { Action } from '../../src/engine/types.ts';

describe('migration engine', () => {
  it('staying is always an available option in migration options', () => {
    const state = newGame(101);
    const options = buildMigrationOptions(state);
    const stayOpt = options.find((o) => o.id === 'stay');
    expect(stayOpt).toBeDefined();
    expect(stayOpt?.delegates).toContain('elder');

    // Should also include move options for all known neighbours of here
    const neighbors = getNeighbors(state.world.here).filter(
      (n) => state.world.believed[n] !== undefined,
    );
    expect(neighbors.length).toBeGreaterThan(0);
    for (const n of neighbors) {
      const moveOpt = options.find((o) => o.id === `move:${n}`);
      expect(moveOpt).toBeDefined();
      expect(moveOpt?.delegates).toContain('huntmaster');
    }
  });

  it('moving along a route with days D arrives after max(1, ceil(D / DAYS_PER_SEASON)) seasons', () => {
    expect(DAYS_PER_SEASON).toBeGreaterThanOrEqual(1);
    expect(travelSeasons(1)).toBe(Math.max(1, Math.ceil(1 / DAYS_PER_SEASON)));
    expect(travelSeasons(2)).toBe(Math.max(1, Math.ceil(2 / DAYS_PER_SEASON)));
    expect(travelSeasons(3)).toBe(Math.max(1, Math.ceil(3 / DAYS_PER_SEASON)));
    expect(travelSeasons(4)).toBe(Math.max(1, Math.ceil(4 / DAYS_PER_SEASON)));

    // Test actual game progression along a known route
    let state = newGame(202);
    const startPlace = state.world.here;
    // cane-spring connects to freshwater-sea (2 days)
    const targetPlace = 'freshwater-sea';
    const seasonsNeeded = travelSeasons(2);

    // Find break-camp pending briefing or force it into pending
    state.pending = [
      {
        briefingId: 'break-camp',
        instanceId: 'test-camp-1',
        turn: state.turn,
        options: buildMigrationOptions(state),
      },
    ];

    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    // Give hunter high stats to guarantee success
    hunter.traits.competence = 100;
    hunter.traits.loyalty = 100;

    const moveAction: Action = {
      type: 'order',
      order: {
        instanceId: 'test-camp-1',
        optionId: `move:${targetPlace}`,
        delegateId: hunter.id,
      },
    };

    state = reduce(state, moveAction);
    state = reduce(state, { type: 'endSeason' });

    // The order was resolved; the band is now on the road
    expect(state.world.here).toBe(startPlace);
    expect(state.world.travel?.to).toBe(targetPlace);
    expect(state.world.travel?.seasonsLeft).toBe(seasonsNeeded);

    // Advance the travel seasons on the road until arrival
    for (let s = 0; s < seasonsNeeded; s++) {
      state = reduce(state, { type: 'endSeason' });
    }
    expect(state.world.here).toBe(targetPlace);
    expect(state.world.travel).toBeUndefined();
  });

  it('food falls each season on the road and road food cost is applied', () => {
    let state = newGame(303);
    // Set up a multi-season journey (e.g. 4 days -> 2 seasons)
    // Long route: long-river-ford to salt-flats is 4 days
    state.world.here = 'long-river-ford';
    const targetPlace = 'salt-flats';
    state.world.believed[targetPlace] = {
      id: targetPlace,
      name: 'the salt flats',
      kind: 'valley',
      traits: { game: 10, water: 10, shelter: 30, danger: 50 },
    };

    state.pending = [
      {
        briefingId: 'break-camp',
        instanceId: 'test-camp-food',
        turn: state.turn,
        options: buildMigrationOptions(state),
      },
    ];

    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    hunter.traits.competence = 100;
    hunter.traits.loyalty = 100;

    state = reduce(state, {
      type: 'order',
      order: {
        instanceId: 'test-camp-food',
        optionId: `move:${targetPlace}`,
        delegateId: hunter.id,
      },
    });

    // End season where order was given: sets out on the road
    state = reduce(state, { type: 'endSeason' });
    const foodOnRoadStart = state.resources.food;

    // Band spends the season on the road: food should fall
    state.pending = [];
    state = reduce(state, { type: 'endSeason' });
    expect(state.resources.food).toBeLessThan(foodOnRoadStart);
    expect(ROAD_FOOD_COST).toBeGreaterThan(0);
  });

  it('arrival calls revealPlace so belief equals truth for the new here', () => {
    let state = newGame(404);
    const targetPlace = 'freshwater-sea';

    // Intentionally falsify belief about the target place before arriving
    state.world.believed[targetPlace] = {
      id: targetPlace,
      name: 'the freshwater sea',
      kind: 'lake-shore',
      traits: { game: 1, water: 1, shelter: 1, danger: 99 },
      reportedTurn: 0,
    };

    const trueTraits = { ...state.world.places[targetPlace]!.traits };
    expect(state.world.believed[targetPlace]!.traits).not.toEqual(trueTraits);

    state.pending = [
      {
        briefingId: 'break-camp',
        instanceId: 'test-arrival-reveal',
        turn: state.turn,
        options: buildMigrationOptions(state),
      },
    ];

    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    hunter.traits.competence = 100;
    hunter.traits.loyalty = 100;

    state = reduce(state, {
      type: 'order',
      order: {
        instanceId: 'test-arrival-reveal',
        optionId: `move:${targetPlace}`,
        delegateId: hunter.id,
      },
    });

    const seasonsNeeded = travelSeasons(2);
    // 1 endSeason to resolve order and set out, then seasonsNeeded seasons on the road to arrive
    state = reduce(state, { type: 'endSeason' });
    for (let s = 0; s < seasonsNeeded; s++) {
      state = reduce(state, { type: 'endSeason' });
    }

    expect(state.world.here).toBe(targetPlace);
    // Upon arrival, belief must match ground truth
    expect(state.world.believed[targetPlace]!.traits).toEqual(
      state.world.places[targetPlace]!.traits,
    );
    const arrivalEntry = state.log.find((l) => l.text.includes('The band arrives at'));
    expect(arrivalEntry?.priorBelief).toEqual({ game: 1, water: 1, shelter: 1, danger: 99 });
    expect(arrivalEntry?.characterId).toBe(hunter.id);
  });

  it('staying N seasons in a row lowers true game down to floor, and recovers while away', () => {
    let state = newGame(505);
    const startPlace = state.world.here;
    const initialGame = state.world.places[startPlace]!.traits.game;

    const elder = state.characters.find((c) => c.office === 'elder')!;
    elder.traits.competence = 100;
    elder.traits.loyalty = 100;

    const orderStay = () => {
      const p = state.pending.find((x) => x.briefingId === 'break-camp');
      if (p) {
        state = reduce(state, {
          type: 'order',
          order: {
            instanceId: p.instanceId,
            optionId: 'stay',
            delegateId: elder.id,
          },
        });
      }
    };

    // Stay for 3 seasons
    for (let s = 0; s < 3; s++) {
      orderStay();
      state = reduce(state, { type: 'endSeason' });
    }

    const gameAfter3 = state.world.places[startPlace]!.traits.game;
    expect(gameAfter3).toBe(initialGame - 3 * GAME_DEPLETION_RATE);
    expect(gameAfter3).toBeGreaterThanOrEqual(GAME_FLOOR);

    // Keep tribe well-supplied and council loyal so long test runs do not trigger coups/starvation
    state.resources.food = 3000;
    state.resources.cohesion = 80;
    state.believed.food = 3000;
    state.believed.cohesion = 80;
    for (const c of state.characters) {
      c.plotting = 0;
      c.traits.loyalty = 100;
      c.traits.ambition = 0;
    }

    // Stay enough seasons to hit the floor
    for (let s = 0; s < 30; s++) {
      orderStay();
      state = reduce(state, { type: 'endSeason' });
    }
    expect(state.world.places[startPlace]!.traits.game).toBe(GAME_FLOOR);

    // Now move away to freshwater-sea
    const targetPlace = 'freshwater-sea';
    state.pending = [
      {
        briefingId: 'break-camp',
        instanceId: 'move-away',
        turn: state.turn,
        options: buildMigrationOptions(state),
      },
    ];
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    hunter.traits.competence = 100;
    hunter.traits.loyalty = 100;

    state = reduce(state, {
      type: 'order',
      order: {
        instanceId: 'move-away',
        optionId: `move:${targetPlace}`,
        delegateId: hunter.id,
      },
    });

    // Advance 1 season to resolve order and set out + 3 seasons away
    for (let s = 0; s < 4; s++) {
      state = reduce(state, { type: 'endSeason' });
    }

    // Previous place game should recover
    expect(state.world.places[startPlace]!.traits.game).toBe(GAME_FLOOR + 3 * GAME_RECOVERY_RATE);
  });

  it('property: same seed + same actions gives the same hashState', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10000 }), (seed) => {
        let s1 = newGame(seed);
        let s2 = newGame(seed);

        for (let turn = 0; turn < 4; turn++) {
          // If break-camp is pending, pick stay or move
          const p1 = s1.pending.find((p) => p.briefingId === 'break-camp');
          if (p1?.options && p1.options.length > 0) {
            const council1 = s1.characters.filter((c) => c.alive);
            const opt = p1.options[0]!;
            const act: Action = {
              type: 'order',
              order: {
                instanceId: p1.instanceId,
                optionId: opt.id,
                delegateId: council1[0]!.id,
              },
            };
            s1 = reduce(s1, act);
            s2 = reduce(s2, act);
          }

          s1 = reduce(s1, { type: 'endSeason' });
          s2 = reduce(s2, { type: 'endSeason' });
        }

        expect(hashState(s1)).toBe(hashState(s2));
      }),
      { numRuns: 20 },
    );
  });
});
