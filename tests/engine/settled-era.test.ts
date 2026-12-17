import { describe, expect, it } from 'vitest';
import {
  BEATS,
  beatName,
  CHIEFDOM_OFFICES,
  type GameState,
  hashState,
  isHarvestBeat,
  newGame,
  reduce,
  SEASONS,
  seasonOf,
  yearOf,
  yearOfState,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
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
});
