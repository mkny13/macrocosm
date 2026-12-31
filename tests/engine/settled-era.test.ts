import { describe, expect, it } from 'vitest';
import {
  BEATS,
  beatName,
  CHIEFDOM_OFFICES,
  clanFits,
  clanIdentity,
  type GameState,
  hashState,
  isHarvestBeat,
  joinRequestReady,
  matchesCondition,
  matchesEnvironmentCondition,
  moveClans,
  newGame,
  reduce,
  SEASONS,
  seasonOf,
  seasonsOfState,
  yearOf,
  yearOfState,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { selectCounselPool } from '../../src/engine/text.ts';
import { playGame, sensibleBot } from '../../src/sim/bots.ts';

const settling = (seed: number) => newGame(seed, { start: 'settling' });

describe('the settled era (#399)', () => {
  it('a settling start is deterministic: same seed, same hash', () => {
    expect(hashState(settling(7))).toBe(hashState(settling(7)));
    expect(hashState(settling(7))).not.toBe(hashState(settling(8)));
    expect(hashState(settling(7))).not.toBe(hashState(newGame(7)));
  });

  it('starts in the chiefdom, settled where the band stands, with all four offices filled', () => {
    for (const seed of [1, 2, 3, 42]) {
      const s = settling(seed);
      expect(s.era).toBe('chiefdom');
      expect(s.settlement).toMatchObject({ sinceTurn: s.turn, placeId: s.world.here });
      expect(s.turn % 2).toBe(0);
      expect(s.turn).toBeGreaterThan(0);
      const offices = s.characters.filter((c) => c.alive).map((c) => c.office);
      for (const o of CHIEFDOM_OFFICES) expect(offices).toContain(o);
      expect(s.world.travel).toBeUndefined();
      expect(s.pending.some((p) => p.briefingId === 'migration')).toBe(false);
      expect(s.pending.some((p) => p.office)).toBe(false);
      expect(beatName(s)).toBe('Sowing');
      expect(s.status.kind).toBe('playing');
    }
  });

  it('the road start is still tribal with no settlement', () => {
    const s = newGame(7);
    expect(s.era).toBe('tribal');
    expect(s.settlement).toBeUndefined();
    expect(newGame(7, { start: 'road' })).toEqual(s);
  });

  it('beats alternate Sowing and Harvest, and the year turns every two beats', () => {
    // A sensible chief answers what the beat brings (a coup in the night blocks the beat's end).
    let s: GameState = settling(5);
    const rng = Rng.fromSeed(1);
    const startYear = yearOfState(s);
    for (let i = 1; i <= 20; i++) {
      for (const a of sensibleBot(s, rng)) s = reduce(s, a);
      const turn = s.turn;
      s = reduce(s, { type: 'endSeason' });
      expect(s.turn).toBe(turn + 1);
      expect(beatName(s)).toBe(BEATS[i % 2]);
      expect(isHarvestBeat(s)).toBe(i % 2 === 1);
      expect(yearOfState(s)).toBe(startYear + Math.floor(i / 2));
      const last = s.log.filter((e) => e.kind === 'season' && / begins\.$/.test(e.text)).at(-1);
      expect(last?.text).toBe(`${BEATS[i % 2]} of year ${yearOfState(s)} begins.`);
    }
    expect(s.status.kind).toBe('playing');
  });

  it('the year-end count runs on the harvest beat', () => {
    let s: GameState = settling(9);
    s = reduce(s, { type: 'endSeason' }); // Sowing ends: no count
    expect(s.log.some((e) => e.kind === 'census')).toBe(false);
    s = reduce(s, { type: 'endSeason' }); // Harvest ends: the count
    expect(s.log.some((e) => e.kind === 'census')).toBe(true);
  });

  it('tribal calendar helpers match the old season and year', () => {
    const s = newGame(3);
    for (let t = 0; t < 12; t++) {
      const at = { ...s, turn: t };
      expect(yearOfState(at)).toBe(yearOf(t));
      expect(beatName(at)).toBe(['Spring', 'Summer', 'Autumn', 'Winter'][t % 4]);
      expect(isHarvestBeat(at)).toBe(t % 4 === 3);
    }
  });

  it('pre-settlement turns on a chiefdom use the tribal calendar', () => {
    const s = settling(7);
    const since = s.settlement!.sinceTurn;
    expect(since).toBeGreaterThan(0);
    for (let t = 0; t < since; t++) {
      const at = { ...s, turn: t };
      expect(beatName(at)).toBe(SEASONS[seasonOf(t)]!);
      expect(yearOfState(at)).toBe(yearOf(t));
      expect(isHarvestBeat(at)).toBe(t % 4 === 3);
    }
    // At and after settling, settled beats and years apply.
    const settled = { ...s, turn: since };
    expect(beatName(settled)).toBe(BEATS[0]);
    expect(isHarvestBeat(settled)).toBe(false);
    expect(yearOfState(settled)).toBeGreaterThan(0);
  });

  it('bots play the settled era without crashing', () => {
    const { state: s } = playGame(settling(11), sensibleBot, 1, 20);
    expect(s.era).toBe('chiefdom');
    expect(s.turn).toBeGreaterThan(settling(11).turn);
  });

  it('seasonsOfState returns one season on the road/pre-settlement and two per settled beat', () => {
    const road = newGame(3);
    for (let t = 0; t < 12; t++) {
      expect(seasonsOfState({ ...road, turn: t })).toEqual([t % 4]);
    }

    const chiefdom = settling(7);
    const since = chiefdom.settlement!.sinceTurn;
    for (let t = 0; t < since; t++) {
      expect(seasonsOfState({ ...chiefdom, turn: t })).toEqual([t % 4]);
    }
    for (let i = 0; i < 6; i++) {
      const at = { ...chiefdom, turn: since + i };
      expect(seasonsOfState(at)).toEqual(i % 2 === 0 ? [0, 1] : [2, 3]);
    }
  });

  it('every settled year covers spring/summer on Sowing and autumn/winter on Harvest', () => {
    const base = settling(7);
    const since = base.settlement!.sinceTurn;

    for (let i = 0; i < 4; i++) {
      const at: GameState = { ...base, turn: since + i };
      const isSowing = i % 2 === 0;

      // Environment conditions
      expect(matchesEnvironmentCondition(at, { seasons: [0] })).toBe(isSowing);
      expect(matchesEnvironmentCondition(at, { seasons: [1] })).toBe(isSowing);
      expect(matchesEnvironmentCondition(at, { seasons: [2] })).toBe(!isSowing);
      expect(matchesEnvironmentCondition(at, { seasons: [3] })).toBe(!isSowing);

      // Briefing conditions
      expect(matchesCondition(at, { seasons: [0] })).toBe(isSowing);
      expect(matchesCondition(at, { seasons: [1] })).toBe(isSowing);
      expect(matchesCondition(at, { seasons: [2] })).toBe(!isSowing);
      expect(matchesCondition(at, { seasons: [3] })).toBe(!isSowing);

      // Counsel lines (e.g., huntmaster winter counsel)
      const speaker = { ...at.characters.find((c) => c.alive)!, office: 'huntmaster' as const };
      const pool = selectCounselPool(at, speaker, 'honest', undefined);
      const seasonsMatched = pool.map((l) => l.when?.season).filter((x) => x !== undefined);
      if (isSowing) {
        expect(seasonsMatched.every((x) => x === 0 || x === 1)).toBe(true);
        expect(seasonsMatched).not.toContain(3);
      } else {
        expect(seasonsMatched).toContain(3);
      }
    }
  });

  it('settled clan hunger and movement checks follow the half-year beat every year', () => {
    const base = settling(7);
    const since = base.settlement!.sinceTurn;
    const clanId = Object.keys(base.clans.truth).sort()[0]!;
    const placeId = base.world.here;

    // Give the clan high believed game so only winter (season 3) triggers 'hungry' and joinRequestReady.
    const makeState = (turn: number): GameState => {
      const s = structuredClone(base);
      s.turn = turn;
      s.clans.met = [clanId];
      s.clans.rivalId = undefined;
      const t = s.clans.truth[clanId]!;
      t.status = 'free';
      t.feeling = 40;
      t.memories = [];
      t.placeId = placeId;
      s.clans.believed[clanId] = {
        ...s.clans.believed[clanId],
        mood: 'warm',
        placeId,
        lastHeard: turn,
      };
      s.world.places[placeId]!.traits.game = 80;
      s.world.places[placeId]!.seasonalModifiers = undefined;
      s.world.believed[placeId] = {
        ...s.world.believed[placeId]!,
        name: s.world.places[placeId]!.name,
        kind: s.world.places[placeId]!.kind,
        traits: { ...s.world.places[placeId]!.traits, game: 80 },
        reportedTurn: turn,
      };
      return s;
    };

    for (let i = 0; i < 4; i++) {
      const s = makeState(since + i);
      const isHarvest = i % 2 === 1;
      expect(clanFits(s, clanId, 'hungry')).toBe(isHarvest);
      expect(joinRequestReady(s, Rng.fromSeed(1))).toEqual(isHarvest ? { clanId } : undefined);
    }

    // Movement: on Sowing (turn % 4 === 0), a summer-only (+60 in season 1) bonus still counts
    // equally with a spring-only (+60 in season 0) bonus.
    const sMoveA = makeState(since);
    const tA = sMoveA.clans.truth[clanId]!;
    const range = clanIdentity(sMoveA, clanId)!.range.slice(0, 2);
    if (range.length === 2) {
      const [p0, p1] = range as [string, string];
      sMoveA.world.places[p0]!.traits.game = 20;
      sMoveA.world.places[p1]!.traits.game = 20;
      sMoveA.world.places[p0]!.seasonalModifiers = { 0: { game: 60 } };
      sMoveA.world.places[p1]!.seasonalModifiers = { 1: { game: 60 } };
      tA.placeId = p0;
      const movedA = structuredClone(sMoveA);
      // Compare against swapping p0/p1 modifiers: if both seasons 0 and 1 are averaged,
      // both places have identical weight apart from current-place bonus, so RNG picks identically.
      const sMoveB = structuredClone(sMoveA);
      sMoveB.world.places[p0]!.seasonalModifiers = { 1: { game: 60 } };
      sMoveB.world.places[p1]!.seasonalModifiers = { 0: { game: 60 } };
      moveClans(movedA, Rng.fromSeed(42));
      moveClans(sMoveB, Rng.fromSeed(42));
      expect(movedA.clans.truth[clanId]!.placeId).toBe(sMoveB.clans.truth[clanId]!.placeId);
    }
  });
});
