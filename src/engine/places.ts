import { PLACES, ROUTES, type RouteDef, type SeasonalModifiers } from '../content/index.ts';
import { Rng } from './rng.ts';
import { exposeScoutLie } from './scouting.ts';
import type { GameState, PlaceBelief, PlaceTruth, WorldState } from './types.ts';

export const STARTING_PLACE_ID = 'cane-spring';

/** Most-recent stays kept in `WorldState.trail`, in visit order. */
export const TRAIL_MAX = 12;

function cloneSeasonalModifiers(mods?: SeasonalModifiers): SeasonalModifiers | undefined {
  if (!mods) return undefined;
  const cloned: SeasonalModifiers = {};
  for (const [season, delta] of Object.entries(mods)) {
    const s = Number(season) as 0 | 1 | 2 | 3;
    if (delta) {
      cloned[s] = { ...delta };
    }
  }
  return cloned;
}

/**
 * Initializes world state with ground truth for all places from content.
 * Deterministically selects the starting place.
 */
export function initWorld(_rng: Rng, startingPlaceId = STARTING_PLACE_ID): WorldState {
  const places: Record<string, PlaceTruth> = {};
  // Sort places by id for deterministic object key insertion order
  const sorted = [...PLACES].sort((a, b) => a.id.localeCompare(b.id));
  for (const p of sorted) {
    places[p.id] = {
      ...p,
      traits: { ...p.traits },
      ...(p.seasonalModifiers
        ? { seasonalModifiers: cloneSeasonalModifiers(p.seasonalModifiers) }
        : {}),
      baseGame: p.traits.game,
      seasonsStayed: 0,
    };
  }

  const here = places[startingPlaceId] ? startingPlaceId : (sorted[0]?.id ?? '');

  return {
    here,
    places,
    believed: {},
  };
}

/**
 * Reveals a place in the player's believed world state from ground truth.
 * Attaches report metadata without mutating ground truth or leaking other places.
 * Checks for exposing a lying scout who previously reported this place.
 *
 * When `seen` is true the chief has stood here: the belief is stamped with
 * `seenTurn` and the place is appended to the band's `trail` (capped to the
 * most-recent `TRAIL_MAX` stays). Only the two arrival call sites pass it; scout
 * reports and neighbour reveals leave the place reported-only.
 */
export function revealPlace(
  state: GameState,
  placeId: string,
  reporter?: string,
  rng?: Rng,
  seen = false,
): void {
  const truth = state.world.places[placeId];
  if (!truth) return;

  if (rng || (state.rng && state.rng.length > 0)) {
    const activeRng = rng ?? Rng.fromState(state.rng);
    exposeScoutLie(state, activeRng, placeId);
    if (!rng && state.rng) {
      state.rng = activeRng.state();
    }
  }

  const belief: PlaceBelief = {
    id: truth.id,
    name: truth.name,
    kind: truth.kind,
    traits: { ...truth.traits },
    reportedTurn: state.turn,
    turn: state.turn,
  };

  if (reporter !== undefined) {
    belief.reportedBy = reporter;
  }

  if (seen) {
    belief.seenTurn = state.turn;
    const trail = state.world.trail ?? [];
    trail.push(placeId);
    state.world.trail = trail.slice(-TRAIL_MAX);
  }

  state.world.believed[placeId] = belief;
}

/**
 * Returns outgoing routes from a place (or all routes if omitted), sorted deterministically by id.
 */
export function getRoutes(fromPlaceId?: string): RouteDef[] {
  if (!fromPlaceId) {
    return [...ROUTES].sort((a, b) => a.id.localeCompare(b.id));
  }
  return ROUTES.filter((r) => r.from === fromPlaceId).sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Returns alphabetically sorted unique neighbour place ids directly connected by routes.
 */
export function getNeighbors(placeId: string): string[] {
  const neighbors = new Set<string>();
  for (const r of ROUTES) {
    if (r.from === placeId && r.to !== placeId) neighbors.add(r.to);
    if (r.to === placeId && r.from !== placeId) neighbors.add(r.from);
  }
  return [...neighbors].sort();
}
