import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  captureTemperBefore,
  gameStateSchema,
  newGame,
  observe,
  reduce,
  SAVE_VERSION,
  TEMPERAMENT_DATA,
  TEMPERAMENTS,
  temperOf,
  updateTemper,
  upgradeSave,
} from '../../src/engine/index.ts';

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? tsxFiles(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });
}

describe('temper of fortune (slice 1: state model & new-game draw)', () => {
  it('draws a deterministic temperament from the seed with chosen=false', () => {
    const a = newGame(42);
    const b = newGame(42);
    expect(a.temper).toBeDefined();
    expect(a.temper).toEqual(b.temper);
    expect(a.temper).toEqual({
      tension: 0,
      phase: 'building',
      since: 0,
      temperament: a.temper!.temperament,
      chosen: false,
    });
    expect(TEMPERAMENTS).toContain(a.temper!.temperament);
  });

  it('draws all four temperaments across different seeds', () => {
    const seen = new Set<string>();
    for (let s = 1; s <= 50; s++) {
      seen.add(newGame(s).temper!.temperament);
    }
    expect(seen).toEqual(new Set(TEMPERAMENTS));
  });

  it('accepts an explicit temperament option with chosen=true without disturbing main rng', () => {
    const drawn = newGame(7);
    const chosen = newGame(7, { temperament: 'relentless' });
    expect(chosen.temper).toEqual({
      tension: 0,
      phase: 'building',
      since: 0,
      temperament: 'relentless',
      chosen: true,
    });
    expect(chosen.rng).toEqual(drawn.rng);
    expect(chosen.characters).toEqual(drawn.characters);
  });

  it('keeps SAVE_VERSION at 3 and validates temper in saveSchema', () => {
    expect(SAVE_VERSION).toBe(3);
    const valid = newGame(11);
    expect(gameStateSchema.safeParse(valid).success).toBe(true);

    const badTension = {
      ...valid,
      temper: { ...valid.temper!, tension: 1.5 },
    };
    expect(gameStateSchema.safeParse(badTension).success).toBe(false);

    const badPhase = {
      ...valid,
      temper: { ...valid.temper!, phase: 'storm' },
    };
    expect(gameStateSchema.safeParse(badPhase).success).toBe(false);
  });

  it('loads an old save without temper as steady and plays normally', () => {
    const raw = JSON.parse(JSON.stringify(newGame(7))) as Record<string, unknown>;
    delete raw.temper;

    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(loaded!.temper).toBeUndefined();
    expect(temperOf(loaded!)).toEqual({
      tension: 0,
      phase: 'building',
      since: 0,
      temperament: 'steady',
      chosen: false,
    });

    const next = reduce(loaded!, { type: 'endSeason' });
    expect(next.turn).toBe(1);
  });

  it('never exposes temper to observation or UI code', () => {
    const state = newGame(7);
    const obs = observe(state) as unknown as Record<string, unknown>;
    expect('temper' in obs).toBe(false);

    for (const file of tsxFiles('src/ui')) {
      const src = readFileSync(file, 'utf8');
      expect(/\btemper\b/.test(src), `${file} should not reference state.temper`).toBe(false);
    }
  });
});

describe('temper of fortune (slice 2: updateTemper & season-end update)', () => {
  it('(a) raises tension on a raid and deaths, and lowers it on a quiet season', () => {
    const state = newGame(7, { temperament: 'steady' });
    const before = captureTemperBefore(state);

    // Simulate a raid + population/cohesion/food losses
    state.resources.population -= 4;
    state.resources.food -= 15;
    state.resources.cohesion -= 3;
    state.log.push({ turn: state.turn, kind: 'threat', text: 'Raiders struck at dawn.' });

    const { temper: afterLoss, losses } = updateTemper(state, before);
    // 3*4 + floor(15/5) + 2*3 + 12 = 12 + 3 + 6 + 12 = 33
    expect(losses.popLoss).toBe(4);
    expect(losses.foodLoss).toBe(15);
    expect(losses.cohesionLoss).toBe(3);
    expect(losses.raid).toBe(true);
    expect(losses.gain).toBe(33);
    expect(afterLoss.tension).toBe(33);
    expect(Number.isInteger(afterLoss.tension)).toBe(true);

    // Quiet season lowers tension by quietCool (10 for steady)
    state.temper = afterLoss;
    const quietBefore = captureTemperBefore(state);
    state.resources.food += 10; // gains don't raise tension
    const { temper: afterQuiet, losses: quietLosses } = updateTemper(state, quietBefore);
    expect(quietLosses.gain).toBe(0);
    expect(afterQuiet.tension).toBe(33 - TEMPERAMENT_DATA.steady.quietCool);
  });

  it('(b) advances phases building -> peak -> respite -> building with thresholds', () => {
    const def = TEMPERAMENT_DATA.steady;
    const state = newGame(7, { temperament: 'steady' });

    // building -> peak when tension >= peakThreshold (40)
    const b0 = captureTemperBefore(state);
    state.resources.population -= 10; // +30
    state.log.push({ turn: state.turn, kind: 'threat', text: 'Raid.' }); // +12 => 42 >= 40
    state.temper = updateTemper(state, b0).temper;
    expect(state.temper.phase).toBe('peak');
    expect(state.temper.since).toBe(0);

    // peak -> respite after peakDuration (3) seasons
    state.turn = 3;
    const b3 = captureTemperBefore(state);
    // Keep tension above peakExit (25) with a small loss so duration triggers the transition
    state.resources.population -= 1; // +3 => 45
    state.temper = updateTemper(state, b3).temper;
    expect(state.temper.phase).toBe('respite');
    expect(state.temper.since).toBe(3);

    // respite -> building after respiteLength (3) when tension <= buildingResumeThreshold (20)
    // Quiet respite seasons cool by quietCool (10) + respiteCool (12) = 22
    state.turn = 4;
    state.temper = updateTemper(state, captureTemperBefore(state)).temper;
    expect(state.temper.phase).toBe('respite'); // elapsed 1 < 3

    state.turn = 6;
    const b6 = captureTemperBefore(state);
    state.temper = updateTemper(state, b6).temper;
    expect(state.temper.tension).toBeLessThanOrEqual(def.buildingResumeThreshold);
    expect(state.temper.phase).toBe('building');
    expect(state.temper.since).toBe(6);
  });

  it('keeps chaos tension and phase unchanged', () => {
    const state = newGame(7, { temperament: 'chaos' });
    const before = captureTemperBefore(state);
    state.resources.population -= 10;
    state.log.push({ turn: state.turn, kind: 'threat', text: 'Raid.' });

    const { temper } = updateTemper(state, before);
    expect(temper).toEqual(state.temper);
  });

  it('(e) draws no Rng during updateTemper or endSeason temper update', () => {
    const a = newGame(19, { temperament: 'steady' });
    const b = newGame(19, { temperament: 'chaos' });

    const nextA = reduce(a, { type: 'endSeason' });
    const nextB = reduce(b, { type: 'endSeason' });

    // Main RNG stream must be identical regardless of temperament / temper update
    expect(nextA.rng).toEqual(nextB.rng);
    expect(nextA.temper).toBeDefined();
    // Confirm Rng is not even imported/used by updateTemper directly
    const before = captureTemperBefore(nextA);
    const rngBefore = JSON.stringify(nextA.rng);
    updateTemper(nextA, before);
    expect(JSON.stringify(nextA.rng)).toBe(rngBefore);
  });
});
