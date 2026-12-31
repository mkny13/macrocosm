import { living } from './characters.ts';
import { crisisPending } from './crisis.ts';
import { clamp } from './rng.ts';
import { successionPending } from './succession.ts';
import type { GameState, Temperament, TemperPhase, TemperState } from './types.ts';

const DEFAULT_TEMPER: TemperState = {
  tension: 0,
  phase: 'building',
  since: 0,
  temperament: 'steady',
  chosen: false,
};

/** Read-only view of the hidden temper of fortune; absent on old saves reads as steady. */
export function temperOf(state: GameState): TemperState {
  return state.temper ?? { ...DEFAULT_TEMPER };
}

export interface TemperPhaseWeights {
  trial: number;
  respite: number;
}

export interface TemperamentDef {
  peakThreshold: number;
  peakExit: number;
  peakDuration: number;
  respiteLength: number;
  buildingResumeThreshold: number;
  quietCool: number;
  respiteCool: number;
  /** Percentage weight factors (100 = neutral) per phase for trial and respite seeds. */
  weights: Record<TemperPhase, TemperPhaseWeights>;
}

/** Pacing parameters per temperament (integers only; 100 = neutral weight). */
export const TEMPERAMENT_DATA: Record<Temperament, TemperamentDef> = {
  gentle: {
    peakThreshold: 55,
    peakExit: 35,
    peakDuration: 2,
    respiteLength: 4,
    buildingResumeThreshold: 25,
    quietCool: 14,
    respiteCool: 15,
    weights: {
      building: { trial: 90, respite: 110 },
      peak: { trial: 120, respite: 90 },
      respite: { trial: 40, respite: 160 },
    },
  },
  steady: {
    peakThreshold: 40,
    peakExit: 25,
    peakDuration: 3,
    respiteLength: 3,
    buildingResumeThreshold: 20,
    quietCool: 10,
    respiteCool: 12,
    weights: {
      building: { trial: 100, respite: 100 },
      peak: { trial: 140, respite: 70 },
      respite: { trial: 50, respite: 150 },
    },
  },
  relentless: {
    peakThreshold: 25,
    peakExit: 15,
    peakDuration: 4,
    respiteLength: 2,
    buildingResumeThreshold: 15,
    quietCool: 6,
    respiteCool: 8,
    weights: {
      building: { trial: 115, respite: 85 },
      peak: { trial: 165, respite: 55 },
      respite: { trial: 70, respite: 130 },
    },
  },
  chaos: {
    peakThreshold: 100,
    peakExit: 0,
    peakDuration: 0,
    respiteLength: 0,
    buildingResumeThreshold: 100,
    quietCool: 0,
    respiteCool: 0,
    weights: {
      building: { trial: 100, respite: 100 },
      peak: { trial: 100, respite: 100 },
      respite: { trial: 100, respite: 100 },
    },
  },
};

/** Pre-season snapshot of true state used by `updateTemper` at season end. */
export interface TemperBefore {
  population: number;
  food: number;
  cohesion: number;
  logLength: number;
  hadCrisis: boolean;
  hadSuccession: boolean;
  livingCount: number;
}

/** True seasonal losses read from `before` vs `state`. */
export interface TemperLosses {
  popLoss: number;
  foodLoss: number;
  cohesionLoss: number;
  raid: boolean;
  crisis: boolean;
  councilDeaths: number;
  gain: number;
}

export interface TemperUpdateResult {
  temper: TemperState;
  losses: TemperLosses;
}

/** Capture true resource and council counts before `endSeason` resolves. */
export function captureTemperBefore(state: GameState): TemperBefore {
  return {
    population: state.resources.population,
    food: state.resources.food,
    cohesion: state.resources.cohesion,
    logLength: state.log.length,
    hadCrisis: Boolean(crisisPending(state)),
    hadSuccession: Boolean(successionPending(state)),
    livingCount: living(state).length,
  };
}

function measureLosses(state: GameState, before: TemperBefore): TemperLosses {
  const popLoss = Math.max(0, before.population - state.resources.population);
  const foodLoss = Math.max(0, before.food - state.resources.food);
  const cohesionLoss = Math.max(0, before.cohesion - state.resources.cohesion);
  const raid = state.log.slice(before.logLength).some((e) => e.kind === 'threat');
  const crisis =
    (!before.hadCrisis && Boolean(crisisPending(state))) ||
    (!before.hadSuccession && Boolean(successionPending(state)));
  const councilDeaths = Math.max(0, before.livingCount - living(state).length);
  const gain =
    3 * popLoss +
    Math.floor(foodLoss / 5) +
    2 * cohesionLoss +
    (raid ? 12 : 0) +
    (crisis ? 15 : 0) +
    8 * councilDeaths;
  return { popLoss, foodLoss, cohesionLoss, raid, crisis, councilDeaths, gain };
}

function nextPhase(
  prev: TemperState,
  tension: number,
  turn: number,
  def: TemperamentDef,
): { phase: TemperPhase; since: number } {
  const elapsed = turn - prev.since;
  if (prev.phase === 'building') {
    if (tension >= def.peakThreshold) return { phase: 'peak', since: turn };
    return { phase: 'building', since: prev.since };
  }
  if (prev.phase === 'peak') {
    if (elapsed >= def.peakDuration || tension <= def.peakExit) {
      return { phase: 'respite', since: turn };
    }
    return { phase: 'peak', since: prev.since };
  }
  const cooledEnough = elapsed >= def.respiteLength && tension <= def.buildingResumeThreshold;
  const maxElapsed = elapsed >= def.respiteLength + 2;
  if (cooledEnough || maxElapsed) return { phase: 'building', since: turn };
  return { phase: 'respite', since: prev.since };
}

/**
 * Pure season-end update for the hidden temper of fortune (#412).
 * Integers only; draws no Rng.
 */
export function updateTemper(state: GameState, before: TemperBefore): TemperUpdateResult {
  const prev = temperOf(state);
  const losses = measureLosses(state, before);
  if (prev.temperament === 'chaos') {
    return { temper: { ...prev }, losses };
  }
  const def = TEMPERAMENT_DATA[prev.temperament];
  let tension = clamp(prev.tension + losses.gain, 0, 100);
  if (losses.gain === 0) tension = clamp(tension - def.quietCool, 0, 100);
  if (prev.phase === 'respite') tension = clamp(tension - def.respiteCool, 0, 100);
  const { phase, since } = nextPhase(prev, tension, state.turn, def);
  return {
    temper: {
      tension,
      phase,
      since,
      temperament: prev.temperament,
      chosen: prev.chosen,
    },
    losses,
  };
}
