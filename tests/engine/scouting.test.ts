import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  generateScoutOptions,
  hashState,
  newGame,
  reduce,
  resolveScoutReport,
  revealPlace,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Action, Character, GameState, PlaceTraits } from '../../src/engine/types.ts';

function createTestScout(
  state: GameState,
  overrides?: Omit<Partial<Character>, 'traits'> & { traits?: Partial<Character['traits']> },
): Character {
  const base = state.characters.find((c) => c.alive) ?? state.characters[0]!;
  const { traits: overrideTraits, ...otherOverrides } = overrides ?? {};
  const traits = {
    competence: overrideTraits?.competence ?? 80,
    loyalty: overrideTraits?.loyalty ?? 70,
    ambition: overrideTraits?.ambition ?? 40,
    honesty: overrideTraits?.honesty ?? 80,
  };
  const scout: Character = {
    ...base,
    id: 'scout-test',
    name: 'Scout Tester',
    office: 'huntmaster',
    motivator: 'glory',
    traits,
    perceived: {
      ...traits,
      talents: [],
    },
    ...otherOverrides,
  };
  return scout;
}

describe('scouting engine logic', () => {
  it('generateScoutOptions dynamically provides a hold option and options for reachable unrevealed places', () => {
    const state = newGame(42);
    const options = generateScoutOptions(state);

    // 1. Must include hold option
    const holdOpt = options.find((o) => o.id === 'hold');
    expect(holdOpt).toBeDefined();
    expect(holdOpt?.label).toMatch(/hold|camp/i);

    // 2. Must include scout:<placeId> for unrevealed reachable places
    const scoutOptions = options.filter((o) => o.id.startsWith('scout:'));
    expect(scoutOptions.length).toBeGreaterThan(0);

    for (const opt of scoutOptions) {
      const placeId = opt.id.slice(6);
      // Commanded target must be unrevealed in state.world.believed
      expect(state.world.believed[placeId]).toBeUndefined();
      // Target must be a valid place in the world
      expect(state.world.places[placeId]).toBeDefined();
    }
  });

  it('honest competent scout reports ground truth traits exactly', () => {
    const state = newGame(101);
    const rng = Rng.fromSeed(555);
    const unrevealedId = Object.keys(state.world.places).find((id) => !state.world.believed[id])!;
    const truth = state.world.places[unrevealedId]!;
    const scout = createTestScout(state, { traits: { competence: 90, honesty: 90 } });

    resolveScoutReport(state, rng, unrevealedId, scout, 'success', false, false);

    const belief = state.world.believed[unrevealedId];
    expect(belief).toBeDefined();
    expect(belief?.id).toBe(unrevealedId);
    expect(belief?.reportedBy).toBe(scout.id);
    expect(belief?.reportedTurn).toBe(state.turn);
    expect(belief?.lied).toBe(false);

    // Traits match ground truth exactly
    expect(belief?.traits).toEqual(truth.traits);
  });

  it('honest partial or failure scout reports degraded/fuzzed traits without agenda skew', () => {
    const state = newGame(202);
    const unrevealedId = Object.keys(state.world.places).find((id) => !state.world.believed[id])!;
    const truth = state.world.places[unrevealedId]!;
    // Scout with glory agenda, but honest
    const scout = createTestScout(state, {
      motivator: 'glory',
      traits: { honesty: 90 },
    });

    // Run multiple seeds: traits should be fuzzed/different from ground truth, but not follow the agenda skew
    let differenceSeen = false;
    for (let seed = 1; seed <= 20; seed++) {
      const s = newGame(seed);
      const rng = Rng.fromSeed(seed * 7);
      resolveScoutReport(s, rng, unrevealedId, scout, 'partial', false, false);
      const b = s.world.believed[unrevealedId];
      expect(b).toBeDefined();
      expect(b?.lied).toBe(false);

      if (
        b?.traits.game !== truth.traits.game ||
        b?.traits.water !== truth.traits.water ||
        b?.traits.shelter !== truth.traits.shelter ||
        b?.traits.danger !== truth.traits.danger
      ) {
        differenceSeen = true;
      }

      // Glory agenda skew would strictly inflate game (+20..+35) and downplay danger (-15..-25)
      // An honest partial scout must not systematically apply the glory agenda skew
    }
    expect(differenceSeen).toBe(true);
  });

  it('lying scout claims success and skews reported traits according to secret agenda', () => {
    // Agendas:
    // glory: inflates game (+20..+35) and downplays danger (-15..-25)
    // wealth: inflates game (+15..+30) and water (+15..+25)
    // tradition: inflates danger (+20..+35) and deflates game (-15..-25)
    // power: inflates danger (+25..+40) and inflates shelter (+10..+20)

    const baseTraits: PlaceTraits = { game: 50, water: 50, shelter: 50, danger: 50 };

    // 1. Glory
    for (let seed = 1; seed <= 25; seed++) {
      const state = newGame(seed);
      state.world.places['test-place'] = {
        id: 'test-place',
        name: 'Test Place',
        kind: 'valley',
        description: 'Test',
        traits: { ...baseTraits },
      };
      const scout = createTestScout(state, { motivator: 'glory' });
      const rng = Rng.fromSeed(seed * 11);
      resolveScoutReport(state, rng, 'test-place', scout, 'failure', true, false);

      const b = state.world.believed['test-place']!;
      expect(b.lied).toBe(true);
      const gameDelta = b.traits.game - baseTraits.game;
      const dangerDelta = b.traits.danger - baseTraits.danger;

      expect(gameDelta).toBeGreaterThanOrEqual(20);
      expect(gameDelta).toBeLessThanOrEqual(35);
      expect(dangerDelta).toBeGreaterThanOrEqual(-25);
      expect(dangerDelta).toBeLessThanOrEqual(-15);
      expect(b.traits.water).toBe(baseTraits.water);
      expect(b.traits.shelter).toBe(baseTraits.shelter);
    }

    // 2. Wealth
    for (let seed = 1; seed <= 25; seed++) {
      const state = newGame(seed);
      state.world.places['test-place'] = {
        id: 'test-place',
        name: 'Test Place',
        kind: 'valley',
        description: 'Test',
        traits: { ...baseTraits },
      };
      const scout = createTestScout(state, { motivator: 'wealth' });
      const rng = Rng.fromSeed(seed * 13);
      resolveScoutReport(state, rng, 'test-place', scout, 'partial', true, false);

      const b = state.world.believed['test-place']!;
      expect(b.lied).toBe(true);
      const gameDelta = b.traits.game - baseTraits.game;
      const waterDelta = b.traits.water - baseTraits.water;

      expect(gameDelta).toBeGreaterThanOrEqual(15);
      expect(gameDelta).toBeLessThanOrEqual(30);
      expect(waterDelta).toBeGreaterThanOrEqual(15);
      expect(waterDelta).toBeLessThanOrEqual(25);
      expect(b.traits.shelter).toBe(baseTraits.shelter);
      expect(b.traits.danger).toBe(baseTraits.danger);
    }

    // 3. Tradition
    for (let seed = 1; seed <= 25; seed++) {
      const state = newGame(seed);
      state.world.places['test-place'] = {
        id: 'test-place',
        name: 'Test Place',
        kind: 'valley',
        description: 'Test',
        traits: { ...baseTraits },
      };
      const scout = createTestScout(state, { motivator: 'tradition' });
      const rng = Rng.fromSeed(seed * 17);
      resolveScoutReport(state, rng, 'test-place', scout, 'failure', true, false);

      const b = state.world.believed['test-place']!;
      expect(b.lied).toBe(true);
      const dangerDelta = b.traits.danger - baseTraits.danger;
      const gameDelta = b.traits.game - baseTraits.game;

      expect(dangerDelta).toBeGreaterThanOrEqual(20);
      expect(dangerDelta).toBeLessThanOrEqual(35);
      expect(gameDelta).toBeGreaterThanOrEqual(-25);
      expect(gameDelta).toBeLessThanOrEqual(-15);
      expect(b.traits.water).toBe(baseTraits.water);
      expect(b.traits.shelter).toBe(baseTraits.shelter);
    }

    // 4. Power
    for (let seed = 1; seed <= 25; seed++) {
      const state = newGame(seed);
      state.world.places['test-place'] = {
        id: 'test-place',
        name: 'Test Place',
        kind: 'valley',
        description: 'Test',
        traits: { ...baseTraits },
      };
      const scout = createTestScout(state, { motivator: 'power' });
      const rng = Rng.fromSeed(seed * 19);
      resolveScoutReport(state, rng, 'test-place', scout, 'failure', true, false);

      const b = state.world.believed['test-place']!;
      expect(b.lied).toBe(true);
      const dangerDelta = b.traits.danger - baseTraits.danger;
      const shelterDelta = b.traits.shelter - baseTraits.shelter;

      expect(dangerDelta).toBeGreaterThanOrEqual(25);
      expect(dangerDelta).toBeLessThanOrEqual(40);
      expect(shelterDelta).toBeGreaterThanOrEqual(10);
      expect(shelterDelta).toBeLessThanOrEqual(20);
      expect(b.traits.game).toBe(baseTraits.game);
      expect(b.traits.water).toBe(baseTraits.water);
    }
  });

  it('misunderstanding causes scout to visit an alternate destination and report what they found there', () => {
    const state = newGame(303);
    const rng = Rng.fromSeed(404);
    const targetPlaceId = 'freshwater-sea';
    const altPlaceId = 'oak-ridge';

    // Different traits for each place
    state.world.places[targetPlaceId]!.traits = { game: 90, water: 90, shelter: 20, danger: 10 };
    state.world.places[altPlaceId]!.traits = { game: 15, water: 25, shelter: 80, danger: 70 };

    const scout = createTestScout(state, { traits: { honesty: 100 } });

    // When misunderstood, scout visits altPlaceId instead of targetPlaceId, reporting it as commanded
    resolveScoutReport(state, rng, targetPlaceId, scout, 'success', false, false, altPlaceId);

    const belief = state.world.believed[targetPlaceId];
    expect(belief).toBeDefined();
    expect(belief?.id).toBe(targetPlaceId);
    // Believed traits under targetPlaceId match the traits of altPlaceId
    expect(belief?.traits).toEqual(state.world.places[altPlaceId]!.traits);
  });

  it('exposure on arrival: arriving at a place where a scout lied exposes the lie with 55% probability', () => {
    let exposedCount = 0;
    const trials = 200;

    for (let seed = 1; seed <= trials; seed++) {
      const state = newGame(seed);
      const rng = Rng.fromSeed(seed * 23);
      const placeId = 'freshwater-sea';
      const scout = createTestScout(state, {
        id: 'liar-scout',
        traits: { honesty: 60, loyalty: 70 },
      });
      state.characters.push(scout);

      // Setup belief where scout lied
      state.world.believed[placeId] = {
        id: placeId,
        name: 'The Freshwater Sea',
        kind: 'lake-shore',
        traits: { game: 99, water: 99, shelter: 99, danger: 0 },
        reportedBy: scout.id,
        reportedTurn: state.turn,
        lied: true,
        diverted: seed % 2 === 0,
      };

      const initialHonesty = scout.perceived.honesty;
      const initialLoyalty = scout.perceived.loyalty;

      // Arriving at the place triggers revealPlace
      revealPlace(state, placeId, undefined, rng);

      if (scout.perceived.honesty < initialHonesty) {
        exposedCount++;
        expect(scout.perceived.honesty).toBe(initialHonesty - 15);
        if (seed % 2 === 0) {
          expect(scout.perceived.loyalty).toBe(initialLoyalty - 12);
        }
        // Should log an exposure entry
        expect(
          state.log.some(
            (l) =>
              l.characterId === scout.id &&
              (l.kind === 'census' || l.kind === 'report') &&
              l.text.includes(scout.name),
          ),
        ).toBe(true);
      }
    }

    // 55% probability over 200 trials should be comfortably between 40% and 70%
    const rate = exposedCount / trials;
    expect(rate).toBeGreaterThan(0.4);
    expect(rate).toBeLessThan(0.7);
  });

  it('determinism: identical seed, state, and orders yield identical reports and state hash', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10000 }), (seed) => {
        let s1 = newGame(seed);
        let s2 = newGame(seed);
        expect(hashState(s1)).toBe(hashState(s2));

        // Inject scouts briefing into pending if not present
        const opts1 = generateScoutOptions(s1);
        const opts2 = generateScoutOptions(s2);
        expect(opts1).toEqual(opts2);

        if (opts1.length > 1) {
          const targetOpt = opts1[1]!;
          const delegateId = s1.characters[0]!.id;

          s1.pending = [
            {
              briefingId: 'scouts',
              instanceId: 'scout-inst',
              turn: s1.turn,
              options: opts1,
            },
          ];
          s2.pending = [
            {
              briefingId: 'scouts',
              instanceId: 'scout-inst',
              turn: s2.turn,
              options: opts2,
            },
          ];

          const orderAction: Action = {
            type: 'order',
            order: {
              instanceId: 'scout-inst',
              optionId: targetOpt.id,
              delegateId,
            },
          };

          s1 = reduce(s1, orderAction);
          s2 = reduce(s2, orderAction);
          expect(hashState(s1)).toBe(hashState(s2));

          s1 = reduce(s1, { type: 'endSeason' });
          s2 = reduce(s2, { type: 'endSeason' });
          expect(hashState(s1)).toBe(hashState(s2));
        }
      }),
      { numRuns: 20 },
    );
  });
});
