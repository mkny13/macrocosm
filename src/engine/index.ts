// Public engine API. UI and tools import from here only.
export { AGENDA_HINT, describeLevel, effectiveCompetence, OFFICE_TITLE } from './characters.ts';
export { dossierOf } from './dossier.ts';
export {
  ATTENTION_PER_SEASON,
  BACKSTORY_FLAGS,
  type BackstoryFlag,
  hashState,
  MAX_TURNS,
  newGame,
  OFFICES,
  presenterOf,
  reduce,
  SEASONS,
  STARTING_OFFICES,
  seasonOf,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
  yearOf,
} from './game.ts';
export {
  getNeighbors,
  getRoutes,
  initWorld,
  revealPlace,
  STARTING_PLACE_ID,
} from './places.ts';
export {
  BREAK_CAMP_BRIEFING_ID,
  buildMigrationOptions,
  DAYS_PER_SEASON,
  GAME_DEPLETION_RATE,
  GAME_FLOOR,
  GAME_RECOVERY_RATE,
  getRouteBetween,
  handleMigrationOrder,
  processTravel,
  ROAD_FOOD_COST,
  travelSeasons,
  updatePlaceDepletion,
} from './migration.ts';
export { type Odds, odds } from './resolve.ts';
export { fill, RIVAL_NAME } from './text.ts';
export type * from './types.ts';
