import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLACES } from '../../src/content/index.ts';
import {
  getNeighbors,
  getRoutes,
  hashState,
  initWorld,
  newGame,
  reduce,
  revealPlace,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';

describe('places engine logic', () => {
  it('initWorld isolates traits and seasonalModifiers references between game instances and static PLACES', () => {
    const rng1 = Rng.fromSeed(1);
    const rng2 = Rng.fromSeed(2);
    const world1 = initWorld(rng1);
    const world2 = initWorld(rng2);

    for (const placeDef of PLACES) {
      const p1 = world1.places[placeDef.id];
      const p2 = world2.places[placeDef.id];
      expect(p1).toBeDefined();
      expect(p2).toBeDefined();
      if (!p1 || !p2) continue;

      // Traits must not share references between instances or with PLACES
      expect(p1.traits).not.toBe(p2.traits);
      expect(p1.traits).not.toBe(placeDef.traits);
      expect(p2.traits).not.toBe(placeDef.traits);

      // Seasonal modifiers must not share references if present
      if (placeDef.seasonalModifiers) {
        expect(p1.seasonalModifiers).toBeDefined();
        expect(p2.seasonalModifiers).toBeDefined();
        expect(p1.seasonalModifiers).not.toBe(p2.seasonalModifiers);
        expect(p1.seasonalModifiers).not.toBe(placeDef.seasonalModifiers);
        expect(p2.seasonalModifiers).not.toBe(placeDef.seasonalModifiers);

        for (const [seasonStr, delta] of Object.entries(placeDef.seasonalModifiers)) {
          const s = Number(seasonStr) as 0 | 1 | 2 | 3;
          expect(p1.seasonalModifiers![s]).toBeDefined();
          expect(p2.seasonalModifiers![s]).toBeDefined();
          expect(p1.seasonalModifiers![s]).not.toBe(p2.seasonalModifiers![s]);
          expect(p1.seasonalModifiers![s]).not.toBe(delta);
          expect(p2.seasonalModifiers![s]).not.toBe(delta);
        }
      }
    }

    // Mutating traits in world1 does not alter world2 or static PLACES
    const firstPlace = PLACES[0];
    expect(firstPlace).toBeDefined();
    const testPlaceId = firstPlace!.id;
    const originalPlacesGame = firstPlace!.traits.game;
    const world2Place = world2.places[testPlaceId];
    expect(world2Place).toBeDefined();
    const originalWorld2Game = world2Place!.traits.game;

    world1.places[testPlaceId]!.traits.game = 999;
    expect(world2.places[testPlaceId]!.traits.game).toBe(originalWorld2Game);
    expect(firstPlace!.traits.game).toBe(originalPlacesGame);

    // Mutating seasonalModifiers in world1 does not alter world2 or static PLACES
    const seasonalPlace = PLACES.find(
      (p) => p.seasonalModifiers && p.seasonalModifiers[0]?.water !== undefined,
    );
    expect(seasonalPlace).toBeDefined();
    const season0OriginalWater = seasonalPlace!.seasonalModifiers![0]!.water!;
    const world2SeasonalPlace = world2.places[seasonalPlace!.id];
    expect(world2SeasonalPlace).toBeDefined();
    const world2OriginalWater = world2SeasonalPlace!.seasonalModifiers![0]!.water!;

    world1.places[seasonalPlace!.id]!.seasonalModifiers![0]!.water = 999;
    expect(world2.places[seasonalPlace!.id]!.seasonalModifiers![0]!.water).toBe(
      world2OriginalWater,
    );
    expect(seasonalPlace!.seasonalModifiers![0]!.water).toBe(season0OriginalWater);
  });

  it('initWorld populates places from PLACES and selects starting place', () => {
    const rng = Rng.fromSeed(99);
    const world = initWorld(rng);
    expect(world.here).toBe('cane-spring');
    expect(world.places[world.here]).toBeDefined();
    expect(Object.keys(world.places).length).toBe(PLACES.length);
    expect(world.believed).toEqual({});
  });

  it('newGame reveals starting place and immediate neighbours honestly, other places are undefined', () => {
    const s = newGame(42);
    const here = s.world.here;
    const neighbors = getNeighbors(here);

    expect(neighbors.length).toBeGreaterThan(0);

    // Starting place is believed honestly
    const hereBelief = s.world.believed[here];
    expect(hereBelief).toBeDefined();
    expect(hereBelief?.id).toBe(here);
    expect(hereBelief?.traits).toEqual(s.world.places[here]?.traits);
    expect(hereBelief?.name).toBe(s.world.places[here]?.name);
    expect(hereBelief?.kind).toBe(s.world.places[here]?.kind);

    // Immediate neighbours are believed honestly
    for (const n of neighbors) {
      const nBelief = s.world.believed[n];
      expect(nBelief).toBeDefined();
      expect(nBelief?.id).toBe(n);
      expect(nBelief?.traits).toEqual(s.world.places[n]?.traits);
      expect(nBelief?.name).toBe(s.world.places[n]?.name);
      expect(nBelief?.kind).toBe(s.world.places[n]?.kind);
    }

    // Non-neighbours are undefined in believed
    const knownSet = new Set([here, ...neighbors]);
    for (const placeId of Object.keys(s.world.places)) {
      if (!knownSet.has(placeId)) {
        expect(s.world.believed[placeId]).toBeUndefined();
      }
    }
  });

  it('revealPlace sets believed entry from ground truth with report metadata without side effects', () => {
    const s = newGame(10);
    const unrevealedId = Object.keys(s.world.places).find((id) => !s.world.believed[id]);
    expect(unrevealedId).toBeDefined();

    const truth = s.world.places[unrevealedId!];
    expect(truth).toBeDefined();

    revealPlace(s, unrevealedId!, 'scout-1');

    const belief = s.world.believed[unrevealedId!];
    expect(belief).toBeDefined();
    expect(belief?.id).toBe(unrevealedId);
    expect(belief?.name).toBe(truth?.name);
    expect(belief?.kind).toBe(truth?.kind);
    expect(belief?.traits).toEqual(truth?.traits);
    expect(belief?.reportedTurn).toBe(s.turn);
    expect(belief?.reportedBy).toBe('scout-1');

    // Modifying belief traits does not mutate ground truth
    if (belief) {
      belief.traits.game = 999;
      expect(s.world.places[unrevealedId!]?.traits.game).not.toBe(999);
    }
  });

  it('newGame marks the starting place seen with seenTurn and a one-entry trail', () => {
    const s = newGame(42);
    const here = s.world.here;

    expect(s.world.believed[here]!.seenTurn).toBe(s.turn);
    expect(s.world.trail).toEqual([here]);

    // Neighbours revealed at the start are reported-only: no seenTurn, not on the trail.
    const neighbors = getNeighbors(here);
    expect(neighbors.length).toBeGreaterThan(0);
    for (const n of neighbors) {
      expect(s.world.believed[n]!.seenTurn).toBeUndefined();
      expect(s.world.trail).not.toContain(n);
    }
  });

  it('a place revealed only by a scout has no seenTurn and never enters the trail', () => {
    const s = newGame(10);
    const unrevealedId = Object.keys(s.world.places).find((id) => !s.world.believed[id]);
    expect(unrevealedId).toBeDefined();

    revealPlace(s, unrevealedId!, 'scout-1');

    const belief = s.world.believed[unrevealedId!];
    expect(belief).toBeDefined();
    expect(belief?.reportedBy).toBe('scout-1');
    expect(belief?.seenTurn).toBeUndefined();
    expect(s.world.trail ?? []).not.toContain(unrevealedId!);
  });

  it('revealPlace with seen appends to the trail in visit order, capped at the most recent 12', () => {
    const s = newGame(7);
    const ids = Object.keys(s.world.places);
    const visits: string[] = [];
    for (let i = 0; i < 15; i++) {
      const id = ids[i % ids.length]!;
      revealPlace(s, id, undefined, undefined, true);
      visits.push(id);
      // The just-visited place is marked seen at the current turn.
      expect(s.world.believed[id]!.seenTurn).toBe(s.turn);
    }

    expect(s.world.trail!.length).toBe(12);
    expect(s.world.trail).toEqual(visits.slice(-12));
    expect(s.world.trail![s.world.trail!.length - 1]).toBe(visits[visits.length - 1]);
  });

  it('getNeighbors returns alphabetically sorted unique neighbours', () => {
    const s = newGame(1);
    const neighbors = getNeighbors(s.world.here);
    expect(neighbors.length).toBeGreaterThan(0);
    const sorted = [...neighbors].sort();
    expect(neighbors).toEqual(sorted);
    expect(new Set(neighbors).size).toBe(neighbors.length);
    expect(neighbors).not.toContain(s.world.here);
  });

  it('getRoutes returns outgoing routes sorted by id', () => {
    const s = newGame(1);
    const routes = getRoutes(s.world.here);
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) {
      expect(r.from).toBe(s.world.here);
      expect(r.days).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(r.hazards)).toBe(true);
    }
    const routeIds = routes.map((r) => r.id);
    expect(routeIds).toEqual([...routeIds].sort());
  });

  it('modulates food upkeep with place game trait relative to baseline 50', () => {
    const s1 = newGame(5);
    const baselineFoodBefore = s1.resources.food;
    const after1 = reduce(s1, { type: 'endSeason' });
    const baselineDelta = after1.resources.food - baselineFoodBefore;

    // Simulate being in a place with double game (100 vs baseline 50)
    const s2 = newGame(5);
    s2.world.places[s2.world.here]!.traits.game = 100;
    const after2 = reduce(s2, { type: 'endSeason' });
    const highGameDelta = after2.resources.food - baselineFoodBefore;
    expect(PLACES.find((p) => p.id === s2.world.here)!.traits.game).not.toBe(100);

    // Simulate being in a place with zero game (0 vs baseline 50)
    const s3 = newGame(5);
    s3.world.places[s3.world.here]!.traits.game = 0;
    const after3 = reduce(s3, { type: 'endSeason' });
    const zeroGameDelta = after3.resources.food - baselineFoodBefore;
    expect(PLACES.find((p) => p.id === s3.world.here)!.traits.game).not.toBe(0);

    expect(highGameDelta).toBeGreaterThan(baselineDelta);
    expect(baselineDelta).toBeGreaterThan(zeroGameDelta);
  });

  it('hashState determinism holds with world state', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10000 }), (seed) => {
        const a = newGame(seed);
        const b = newGame(seed);
        expect(hashState(a)).toBe(hashState(b));
      }),
      { numRuns: 30 },
    );
  });
});
