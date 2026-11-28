// Public engine API. UI and tools import from here only.

export { getMotivator } from '../content/index.ts';
export {
  drawBriefings,
  eligible,
  matchesCondition,
  presenterOf,
} from './briefings.ts';
export {
  CLAN_FACTIONS,
  describeFatigue,
  describeLevel,
  effectiveCompetence,
  generateCandidates,
  MOTIVATOR_HINT,
  makeCharacter,
  OFFICE_DOMAIN,
  OFFICE_TITLE,
  rollImpressions,
} from './characters.ts';
export { court } from './court.ts';
export { dossierOf } from './dossier.ts';
export {
  matchesEnvironmentCondition,
  resolveEnvironment,
} from './environment.ts';
export {
  ATTENTION_PER_SEASON,
  BACKSTORY_FLAGS,
  type BackstoryFlag,
  BRIEFINGS_PER_SEASON,
  CHRONICLE_KEEP,
  CHRONICLE_PER_SEASON,
  hashState,
  JUDGED_CAP,
  JUDGED_PER_SEASON,
  log,
  MAX_TURNS,
  matterLimits,
  newGame,
  OFFICES,
  reduce,
  SEASONS,
  STARTING_OFFICES,
  seasonOf,
  settledOnlyByOptions,
  TRIUMPH_GATHERING,
  VENTURE_STEP,
  VENTURES_ACTIVE,
  WIN_POPULATION,
  yearOf,
} from './game.ts';
export {
  appointCandidate,
  createAppointmentPending,
  reassignDeadBackers,
  removeCharacter,
} from './lifecycle.ts';
export {
  BREAK_CAMP_BRIEFING_ID,
  buildMigrationOptions,
  currentRouteHazards,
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
export {
  getNeighbors,
  getRoutes,
  initWorld,
  revealPlace,
  STARTING_PLACE_ID,
} from './places.ts';
export { type Odds, odds, resolveOrder } from './resolve.ts';
export {
  isCurrentSave,
  MIGRATIONS,
  SAVE_VERSION,
  type SaveMigration,
  upgradeSave,
} from './save.ts';
export { gameStateSchema } from './saveSchema.ts';
export {
  exposeScoutLie,
  generateScoutOptions,
  handleScoutOrder,
  resolveScoutReport,
  SCOUTS_BRIEFING_ID,
} from './scouting.ts';
export { endSeason } from './season.ts';
export {
  canTriggerSetPiece,
  getSetPieceStep,
  reduceSetPieceChoice,
  resolveSetPiece,
  triggerSetPiece,
} from './setpiece.ts';
export { resolveStanding } from './standing.ts';
export { deltaText, fill, RIVAL_NAME, reportText, scoutExposureText } from './text.ts';

export type * from './types.ts';
