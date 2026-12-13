import { describe, expect, it } from 'vitest';
import {
  captureTemperBefore,
  newGame,
  reduce,
  TEMPERAMENT_DATA,
  updateTemper,
} from '../../src/engine/index.ts';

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
