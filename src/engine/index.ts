// Public engine API. UI and tools import from here only.
export {
  AGENDA_HINT,
  describeFatigue,
  describeLevel,
  effectiveCompetence,
  makeCharacter,
  OFFICE_TITLE,
} from './characters.ts';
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
export { type Odds, odds, resolveOrder } from './resolve.ts';
export { isCurrentSave } from './save.ts';
export { fill, RIVAL_NAME } from './text.ts';
export type * from './types.ts';
