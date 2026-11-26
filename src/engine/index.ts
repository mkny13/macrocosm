// Public engine API. UI and tools import from here only.
export { AGENDA_HINT, describeLevel, effectiveCompetence, OFFICE_TITLE } from './characters.ts';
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
  WIN_POPULATION,
  yearOf,
} from './game.ts';
export { type Odds, odds } from './resolve.ts';
export { fill, RIVAL_NAME } from './text.ts';
export type * from './types.ts';
