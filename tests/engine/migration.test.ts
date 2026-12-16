import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildMigrationOptions,
  DAYS_PER_SEASON,
  GAME_DEPLETION_RATE,
  GAME_FLOOR,
  GAME_RECOVERY_RATE,
  getNeighbors,
  getRouteBetween,
  hashState,
  newGame,
  ROAD_FOOD_COST,
  reduce,
  travelSeasons,
  updatePlaceDepletion,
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

  it('long routes to cedar-pass and salt-flats take 2 seasons, short adjacent routes take 1 season', () => {
    const oakToCedar = getRouteBetween('oak-ridge', 'cedar-pass')!;
    const basaltToCedar = getRouteBetween('basalt-valley', 'cedar-pass')!;
    const fordToSalt = getRouteBetween('long-river-ford', 'salt-flats')!;

    expect(oakToCedar).toBeDefined();
    expect(oakToCedar.days).toBeGreaterThanOrEqual(5);
    expect(travelSeasons(oakToCedar.days)).toBe(2);

    expect(basaltToCedar).toBeDefined();
    expect(basaltToCedar.days).toBeGreaterThanOrEqual(5);
    expect(travelSeasons(basaltToCedar.days)).toBe(2);

    expect(fordToSalt).toBeDefined();
    expect(fordToSalt.days).toBeGreaterThanOrEqual(5);
    expect(travelSeasons(fordToSalt.days)).toBe(2);

    const caneToSea = getRouteBetween('cane-spring', 'freshwater-sea')!;
    const fordToTerrace = getRouteBetween('long-river-ford', 'fertile-terrace')!;

    expect(caneToSea).toBeDefined();
    expect(caneToSea.days).toBeLessThanOrEqual(4);
    expect(travelSeasons(caneToSea.days)).toBe(1);

    expect(fordToTerrace).toBeDefined();
    expect(fordToTerrace.days).toBeLessThanOrEqual(4);
    expect(travelSeasons(fordToTerrace.days)).toBe(1);
  });

  it('moving along a route spends departure season in camp, then seasonsNeeded seasons on the road', () => {
    expect(DAYS_PER_SEASON).toBeGreaterThanOrEqual(1);
    expect(travelSeasons(1)).toBe(Math.max(1, Math.ceil(1 / DAYS_PER_SEASON)));
    expect(travelSeasons(2)).toBe(Math.max(1, Math.ceil(2 / DAYS_PER_SEASON)));
    expect(travelSeasons(3)).toBe(Math.max(1, Math.ceil(3 / DAYS_PER_SEASON)));
    expect(travelSeasons(4)).toBe(Math.max(1, Math.ceil(4 / DAYS_PER_SEASON)));

    // Test actual game progression along a known 1-season route (cane-spring -> freshwater-sea, 2 days)
    let state = newGame(202);
    const startPlace = state.world.here;
    const targetPlace = 'freshwater-sea';
    const seasonsNeeded = travelSeasons(2);
    expect(seasonsNeeded).toBe(1);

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
    const departureTurn = state.turn;
    state = reduce(state, { type: 'endSeason' });

    // After departure season: band is now on the road, has not yet arrived
    expect(state.turn).toBe(departureTurn + 1);
    expect(state.world.here).toBe(startPlace);
    expect(state.world.travel).toBeDefined();
    expect(state.world.travel?.to).toBe(targetPlace);
    expect(state.world.travel?.seasonsLeft).toBe(1);
    expect(state.world.travel?.startedTurn).toBe(departureTurn);

    // Now advance 1 season on the road -> band completes journey and arrives
    state = reduce(state, { type: 'endSeason' });
    expect(state.turn).toBe(departureTurn + 2);
    expect(state.world.here).toBe(targetPlace);
    expect(state.world.travel).toBeUndefined();
  });

  it('multi-season route spends 2 seasons on the road before arriving', () => {
    let state = newGame(203);
    state.world.here = 'oak-ridge';
    const targetPlace = 'cedar-pass';
    state.world.believed[targetPlace] = {
      id: targetPlace,
      name: 'the cedar pass',
      kind: 'forest-ridge',
      traits: { game: 40, water: 60, shelter: 55, danger: 55 },
    };

    const route = getRouteBetween('oak-ridge', 'cedar-pass')!;
    expect(travelSeasons(route.days)).toBe(2);

    state.pending = [
      {
        briefingId: 'break-camp',
        instanceId: 'test-camp-multi',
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
        instanceId: 'test-camp-multi',
        optionId: `move:${targetPlace}`,
        delegateId: hunter.id,
      },
    });

    const departureTurn = state.turn;
    // Tick 1: Departure tick
    state = reduce(state, { type: 'endSeason' });
    expect(state.turn).toBe(departureTurn + 1);
    expect(state.world.here).toBe('oak-ridge');
    expect(state.world.travel?.to).toBe(targetPlace);
    expect(state.world.travel?.seasonsLeft).toBe(2);

    // Tick 2: First season on the road
    state = reduce(state, { type: 'endSeason' });
    expect(state.turn).toBe(departureTurn + 2);
    expect(state.world.here).toBe('oak-ridge');
    expect(state.world.travel?.to).toBe(targetPlace);
    expect(state.world.travel?.seasonsLeft).toBe(1);

    // Tick 3: Second season on the road -> arrival
    state = reduce(state, { type: 'endSeason' });
    expect(state.turn).toBe(departureTurn + 3);
    expect(state.world.here).toBe(targetPlace);
    expect(state.world.travel).toBeUndefined();
  });

  it('food falls each season on the road and road food cost is applied', () => {
    let state = newGame(303, { temperament: 'steady' });
    // Set up a multi-season journey (6 days -> 2 seasons)
    // Long route: long-river-ford to salt-flats is 6 days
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

    // The departure season is spent in camp (D-041); then a season on the road
    state = reduce(state, { type: 'endSeason' });
    expect(state.world.travel?.to).toBe(targetPlace);
    const foodOnSettingOut = state.resources.food;
    state = reduce(state, { type: 'endSeason' });

    // Band spent the season on the road: food should fall
    expect(state.resources.food).toBeLessThan(foodOnSettingOut);
    expect(ROAD_FOOD_COST).toBeGreaterThan(0);
  });

  it('departure season produces camp food; a season on the road produces nothing and pays ROAD_FOOD_COST', () => {
    const base = newGame(606);
    base.pending = [];
    base.turn = 1; // summer: camp production is large
    base.resources.population = 60;
    base.resources.food = 100;
    base.believed.food = 100;
    const here = base.world.here;
    base.world.places[here]!.traits.game = 60;

    // Same seed and same RNG draws: the only difference is whether the band left camp this season.
    const departing = structuredClone(base);
    departing.world.travel = { to: 'freshwater-sea', seasonsLeft: 1, startedTurn: base.turn };
    const onRoad = structuredClone(base);
    onRoad.world.travel = { to: 'freshwater-sea', seasonsLeft: 2, startedTurn: base.turn - 1 };

    const afterDeparture = reduce(departing, { type: 'endSeason' });
    const afterRoad = reduce(onRoad, { type: 'endSeason' });

    const PRODUCE_SUMMER = 7;
    const campProduce = Math.floor((Math.floor((60 * PRODUCE_SUMMER) / 10) * 60) / 50);
    expect(campProduce).toBeGreaterThan(0);
    expect(afterDeparture.resources.food - afterRoad.resources.food).toBe(
      campProduce + ROAD_FOOD_COST,
    );
    // Departure season: still on the road afterwards, nothing walked yet
    expect(afterDeparture.world.travel?.seasonsLeft).toBe(1);
    expect(afterRoad.world.travel?.seasonsLeft).toBe(1);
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
    for (const c of state.characters) {
      c.traits.honesty = 100;
      c.fear = 0;
    }

    state = reduce(state, {
      type: 'order',
      order: {
        instanceId: 'test-arrival-reveal',
        optionId: `move:${targetPlace}`,
        delegateId: hunter.id,
      },
    });

    // Departure season in camp, then seasonsNeeded seasons on the road (D-041)
    const seasonsNeeded = travelSeasons(2);
    for (let s = 0; s < seasonsNeeded + 1; s++) {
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

  it('processTravel arrival marks the destination seen and appends it to the trail in order', () => {
    let state = newGame(405);
    const here0 = state.world.here;
    expect(state.world.trail).toEqual([here0]);
    expect(state.world.believed[here0]!.seenTurn).toBe(0);

    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    hunter.traits.competence = 100;
    hunter.traits.loyalty = 100;

    // First leg: cane-spring -> freshwater-sea (1 season on the road).
    const first = 'freshwater-sea';
    state.pending = [
      {
        briefingId: 'break-camp',
        instanceId: 'trail-1',
        turn: state.turn,
        options: buildMigrationOptions(state),
      },
    ];
    state = reduce(state, {
      type: 'order',
      order: { instanceId: 'trail-1', optionId: `move:${first}`, delegateId: hunter.id },
    });
    state = reduce(state, { type: 'endSeason' }); // departure season in camp
    const arrivalTurn = state.turn; // processTravel runs at this turn, then endSeason increments
    state = reduce(state, { type: 'endSeason' }); // arrival
    expect(state.world.here).toBe(first);
    expect(state.world.believed[first]!.seenTurn).toBe(arrivalTurn);
    expect(state.world.trail).toEqual([here0, first]);

    // Second leg: walk to oak-ridge; arrival appends it after the first.
    const second = 'oak-ridge';
    const departTurn = state.turn;
    state.world.travel = { to: second, seasonsLeft: 1, startedTurn: departTurn - 1 };
    const secondArrivalTurn = state.turn;
    state = reduce(state, { type: 'endSeason' });
    expect(state.world.here).toBe(second);
    expect(state.world.believed[second]!.seenTurn).toBe(secondArrivalTurn);
    expect(state.world.trail).toEqual([here0, first, second]);
  });

  it('staying N seasons in a row lowers true game down to floor, and recovers while away', () => {
    // Seed-sensitive: even a fully competent delegate misreads an order ~2% of the time, so a seed
    // whose move order is misread fails here. Reseeded 507 -> 508 when the trading meet landed (#237).
    let state = newGame(508);
    const startPlace = state.world.here;
    const initialGame = state.world.places[startPlace]!.traits.game;

    const elder = state.characters.find((c) => c.office === 'elder')!;
    elder.traits.competence = 100;
    elder.traits.loyalty = 100;

    const orderStay = () => {
      for (const p of state.pending) {
        if (p.candidates && p.candidates.length > 0) {
          state = reduce(state, {
            type: 'appoint',
            instanceId: p.instanceId,
            candidateId: p.candidates[0]!.id,
          });
        }
      }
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

    // Advance 3 seasons away
    for (let s = 0; s < 3; s++) {
      state = reduce(state, { type: 'endSeason' });
    }

    // Previous place game should recover
    expect(state.world.places[startPlace]!.traits.game).toBe(GAME_FLOOR + 3 * GAME_RECOVERY_RATE);
  });

  it('updatePlaceDepletion does not raise game above baseGame at places starting below GAME_FLOOR', () => {
    const state = newGame(509);
    state.world.here = 'salt-flats';
    state.world.travel = undefined;
    const place = state.world.places['salt-flats']!;
    const baseGame = place.baseGame ?? place.traits.game;
    expect(baseGame).toBeLessThan(GAME_FLOOR);
    state.world.believed['salt-flats'] = {
      id: 'salt-flats',
      name: place.name,
      kind: place.kind,
      traits: { ...place.traits },
    };

    updatePlaceDepletion(state);

    expect(place.traits.game).toBeLessThanOrEqual(baseGame);
    expect(state.world.believed['salt-flats']!.traits.game).toBeLessThanOrEqual(baseGame);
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

// ---------------------------------------------------------------- road hazards (#23)

import { BRIEFINGS } from '../../src/content/index.ts';
import { handleMigrationOrder } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { GameState, Resolution } from '../../src/engine/types.ts';

function hazardBriefingIds(): string[] {
  return BRIEFINGS.filter((b) => b.when.hazard !== undefined).map((b) => b.id);
}

/** Break camp from cane-spring toward `to` with a leader of the given competence. */
function startTrip(seed: number, to: string, competence = 100): GameState {
  let state = newGame(seed);
  state.pending = [
    {
      briefingId: 'break-camp',
      instanceId: 'camp-x',
      turn: state.turn,
      options: buildMigrationOptions(state),
    },
  ];
  const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
  hunter.traits.competence = competence;
  hunter.traits.loyalty = 100;
  hunter.motivator = 'duty';
  state = reduce(state, {
    type: 'order',
    order: { instanceId: 'camp-x', optionId: `move:${to}`, delegateId: hunter.id },
  });
  return reduce(state, { type: 'endSeason' });
}

function fakeMove(to: string, diverted: boolean): Resolution {
  return {
    turn: 0,
    instanceId: 'i',
    briefingId: 'break-camp',
    orderedOptionId: `move:${to}`,
    executedOptionId: `move:${to}`,
    delegateId: 'x',
    misunderstood: false,
    diverted,
    outcome: 'partial',
    reportedOutcome: 'partial',
    lied: false,
    trueEffects: {},
    reportedEffects: {},
    exposed: false,
  };
}

describe('road hazards and the march leader', () => {
  it('has at least three hazard briefings, each naming a hazard some route carries', async () => {
    const { ROUTES } = await import('../../src/content/index.ts');
    const routeHazards = new Set(ROUTES.flatMap((r) => r.hazards));
    const ids = hazardBriefingIds();
    expect(ids.length).toBeGreaterThanOrEqual(3);
    for (const b of BRIEFINGS.filter((x) => x.when.hazard !== undefined)) {
      expect(routeHazards.has(b.when.hazard!)).toBe(true);
    }
  });

  it('draws a hazard briefing on a hazardous route, only while travelling', () => {
    const ids = hazardBriefingIds();
    for (const seed of [1, 2, 3, 4, 5]) {
      const state = startTrip(seed, 'oak-ridge'); // steep-climb
      expect(state.world.travel?.to).toBe('oak-ridge');
      expect(state.pending.filter((p) => ids.includes(p.briefingId))).toHaveLength(1);
    }
  });

  it('never draws a hazard briefing on a hazard-free route or in camp', () => {
    const ids = hazardBriefingIds();
    for (let seed = 1; seed <= 30; seed++) {
      const trip = startTrip(seed, 'freshwater-sea'); // no hazards (a misheard order may go elsewhere)
      const route = trip.world.travel && getRouteBetween(trip.world.here, trip.world.travel.to);
      if (!route || route.hazards.length === 0)
        expect(trip.pending.some((p) => ids.includes(p.briefingId))).toBe(false);
      let camp = newGame(seed);
      for (let i = 0; i < 4 && camp.status.kind === 'playing'; i++) {
        if (!camp.world.travel)
          expect(camp.pending.some((p) => ids.includes(p.briefingId))).toBe(false);
        camp = reduce(camp, { type: 'endSeason' });
      }
    }
  });

  it('stores the chosen march leader on the trip', () => {
    const state = startTrip(7, 'oak-ridge');
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    expect(state.world.travel?.leaderId).toBe(hunter.id);
  });

  it('a better march leader gets better hazard outcomes (statistical)', () => {
    const wins = (competence: number): number => {
      let good = 0;
      for (let seed = 1; seed <= 120; seed++) {
        let s = startTrip(seed, 'oak-ridge', competence);
        const p = s.pending.find((x) => hazardBriefingIds().includes(x.briefingId));
        if (!p || !s.world.travel?.leaderId) continue;
        const leader = s.world.travel!.leaderId!;
        const lc = s.characters.find((c) => c.id === leader)!;
        lc.traits.competence = competence;
        s = reduce(s, {
          type: 'order',
          order: {
            instanceId: p.instanceId,
            optionId: BRIEFINGS.find((b) => b.id === p.briefingId)!.options[0]!.id,
            delegateId: leader,
          },
        });
        s = reduce(s, { type: 'endSeason' });
        const r = s.resolutions.find((x) => x.instanceId === p.instanceId)!;
        if (r.outcome === 'success') good++;
      }
      return good;
    };
    expect(wins(100)).toBeGreaterThan(wins(10) + 15);
  });

  it('a diverted march ends at a neighbour of the target, never an unconnected place', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const state = newGame(seed);
      const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
      handleMigrationOrder(state, fakeMove('oak-ridge', true), hunter, Rng.fromSeed(seed));
      const to = state.world.travel!.to;
      expect(to).not.toBe('oak-ridge');
      expect(to).not.toBe(state.world.here);
      expect(getNeighbors('oak-ridge')).toContain(to);
    }
  });

  it('an undiverted march goes where it was sent', () => {
    const state = newGame(3);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    handleMigrationOrder(state, fakeMove('oak-ridge', false), hunter, Rng.fromSeed(3));
    expect(state.world.travel!.to).toBe('oak-ridge');
  });

  it('property: hazard trips are deterministic per seed', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), (seed) => {
        const a = startTrip(seed, 'oak-ridge');
        const b = startTrip(seed, 'oak-ridge');
        expect(hashState(a)).toBe(hashState(b));
      }),
      { numRuns: 15 },
    );
  });
});
