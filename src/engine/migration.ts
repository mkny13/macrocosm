import { type OptionDef, ROUTES, type RouteDef } from '../content/index.ts';
import { getNeighbors, revealPlace } from './places.ts';
import { applyResources } from './resolve.ts';
import type { Rng } from './rng.ts';
import type { GameState, Resolution } from './types.ts';

export const DAYS_PER_SEASON = 4;
export const ROAD_FOOD_COST = 3;
export const GAME_DEPLETION_RATE = 1;
export const GAME_FLOOR = 35;
export const GAME_RECOVERY_RATE = 1;
export const BREAK_CAMP_BRIEFING_ID = 'break-camp';

/**
 * Calculates travel duration in seasons for a route with the given days.
 * Formula: max(1, ceil(days / DAYS_PER_SEASON))
 */
export function travelSeasons(days: number): number {
  return Math.max(1, Math.ceil(days / DAYS_PER_SEASON));
}

/**
 * Finds a direct route connecting two places.
 */
export function getRouteBetween(from: string, to: string): RouteDef | undefined {
  return ROUTES.find((r) => (r.from === from && r.to === to) || (r.from === to && r.to === from));
}

/**
 * Dynamically builds migration options for a "Break camp?" briefing:
 * - One `stay` option (natural delegate: elder)
 * - One `move:<placeId>` option per known neighbour of `here` (natural delegate: huntmaster)
 */
export function buildMigrationOptions(state: GameState): OptionDef[] {
  const here = state.world.here;
  const hereBelief = state.world.believed[here];
  const hereName = hereBelief?.name ?? 'our current camp';

  const stayOption: OptionDef = {
    id: 'stay',
    label: `Stay at ${hereName}.`,
    clarity: 90,
    difficulty: 20,
    delegates: ['elder', 'huntmaster'],
    tempts: ['tradition'],
    success: {},
    partial: {},
    failure: {},
    done: 'kept camp where it was',
  };

  const options: OptionDef[] = [stayOption];

  const neighbors = getNeighbors(here);
  for (const n of neighbors) {
    const belief = state.world.believed[n];
    if (!belief) continue;

    const route = getRouteBetween(here, n);
    const days = route?.days ?? 2;
    const seasons = travelSeasons(days);
    const durationLabel = seasons === 1 ? '1 season' : `${seasons} seasons`;

    options.push({
      id: `move:${n}`,
      label: `Break camp for ${belief.name} (${durationLabel}).`,
      clarity: 80,
      difficulty: 40,
      delegates: ['huntmaster', 'elder'],
      tempts: ['glory'],
      success: {},
      partial: {},
      failure: {},
      done: `led the band toward ${belief.name}`,
    });
  }

  return options;
}

/**
 * Handles the migration outcome from resolving an order.
 * If move succeeded or partial, initiates travel along the route.
 * Failure means the band does not leave this season.
 */
export function handleMigrationOrder(state: GameState, r: Resolution): void {
  if (!r.executedOptionId.startsWith('move:')) return;
  if (r.outcome === 'failure') return;

  const to = r.executedOptionId.slice(5);
  const route = getRouteBetween(state.world.here, to);
  const days = route?.days ?? 2;
  const seasons = travelSeasons(days);

  state.world.travel = {
    to,
    seasonsLeft: seasons,
  };
}

/**
 * Updates depletion for places:
 * - If staying at a place: true game falls by GAME_DEPLETION_RATE down to GAME_FLOOR.
 * - For places where the band is away: true game recovers by GAME_RECOVERY_RATE up to baseGame.
 */
export function updatePlaceDepletion(state: GameState): void {
  const isTravelling = state.world.travel !== undefined;
  const here = state.world.here;

  for (const [id, place] of Object.entries(state.world.places)) {
    const baseGame = place.baseGame ?? place.traits.game;

    if (!isTravelling && id === here) {
      place.seasonsStayed = (place.seasonsStayed ?? 0) + 1;
      place.traits.game = Math.max(GAME_FLOOR, place.traits.game - GAME_DEPLETION_RATE);
      const hereBelief = state.world.believed[here];
      if (hereBelief) {
        hereBelief.traits.game = place.traits.game;
      }
    } else {
      place.seasonsStayed = 0;
      place.traits.game = Math.min(baseGame, place.traits.game + GAME_RECOVERY_RATE);
    }
  }
}

/**
 * End-of-season travel step:
 * - Decrements seasonsLeft
 * - Applies road food cost to resources and believed
 * - On arrival (seasonsLeft <= 0): sets world.here, clears travel, calls revealPlace, and logs report
 */
export function processTravel(state: GameState, rng?: Rng): void {
  if (!state.world.travel) return;

  state.world.travel.seasonsLeft--;

  applyResources(state.resources, { food: -ROAD_FOOD_COST });
  applyResources(state.believed, { food: -ROAD_FOOD_COST });

  if (state.world.travel.seasonsLeft <= 0) {
    const destination = state.world.travel.to;
    const priorBelief = state.world.believed[destination]?.traits
      ? { ...state.world.believed[destination]!.traits }
      : undefined;
    state.world.here = destination;
    state.world.travel = undefined;
    revealPlace(state, destination, undefined, rng);

    const destBelief = state.world.believed[destination];
    const revealedTraits = destBelief?.traits ? { ...destBelief.traits } : undefined;
    const destName = destBelief?.name ?? destination;
    const presenter =
      state.characters.find((c) => c.office === 'huntmaster' && c.alive) ??
      state.characters.find((c) => c.alive);
    state.log.push({
      turn: state.turn,
      kind: 'report',
      text: `The band arrives at ${destName}. The journey is complete.`,
      characterId: presenter?.id,
      priorBelief,
      revealedTraits,
    });
  }
}
