// Public engine API. UI and tools import from here only.

export {
  ALL_QUIRKS,
  getMotivator,
  getQuirk,
  getQuirkModifiers,
  MEMORY_KINDS,
  QUIRKS,
} from '../content/index.ts';
export {
  drawBriefings,
  eligible,
  matchesCondition,
  presenterOf,
} from './briefings.ts';
export {
  CHIEFDOM_OFFICES,
  CHIEFDOM_TO_TRIBAL,
  CLAN_FACTIONS,
  createCharacter,
  describeFatigue,
  describeLevel,
  describeStrain,
  effectiveCompetence,
  generateCandidates,
  hasOffice,
  MOTIVATOR_HINT,
  makeCharacter,
  nudgeRein,
  OFFICE_DOMAIN,
  OFFICE_TITLE,
  officeForEra,
  officeTitle,
  type ReinSignal,
  reinOf,
  rollImpressions,
  rollQuirks,
  sameSeat,
  TRIBAL_TO_CHIEFDOM,
  tribalOfficeOf,
} from './characters.ts';
export {
  acceptJoin,
  applyClanEffect,
  CLAN_FEELING_MAX,
  CLAN_FEELING_MIN,
  CLAN_SIZE_MAX,
  CLAN_SIZE_MIN,
  clanContactStep,
  clanFeelingWords,
  clanFits,
  clanIdentity,
  clanName,
  clanReportRng,
  clanSeasonRng,
  clanStreamSeed,
  DOCTRINE_WEIGHTS,
  doctrineScalePct,
  fittingClans,
  formatClanList,
  GATHERING_MIN_GUESTS,
  GATHERING_WARM_FEELING,
  gatheringEffects,
  gatheringGoodwill,
  gatheringGrudges,
  gatheringGuests,
  gatheringMinGuests,
  gatheringSuccessBonus,
  HOSTILE_FEELING,
  hasRaider,
  initClans,
  JOIN_FOOD_PER_PERSON,
  JOIN_POPULATION_CAP_PCT,
  JOIN_REQUEST_FIRST_SEASONS,
  JOIN_REQUEST_MIN_FEELING,
  joinRequestReady,
  moveClans,
  RECOVER_FEELING,
  REFUSAL_AGE_SEASONS,
  REFUSAL_FEELING_WEIGHT,
  raiderRng,
  raiderStep,
  recordClanMemory,
  refusedClansDrift,
  refuseJoin,
  rivalName,
  rollDoctrine,
  START_RAIDER_PCT,
  TURN_RAIDER_PCT,
} from './clans.ts';
export {
  composedScalePct,
  composeMatter,
  cooledWeight,
  lastSettledOf,
  pickFactors,
  SEED_COOLDOWN,
  scaleEffects,
} from './compose.ts';
export { court } from './court.ts';
export {
  bargainRefusal,
  COUP_LOSS_MARKER,
  CRISIS_BRIEFING_ID,
  crisisPending,
  fightOdds,
  isCoupLoss,
} from './crisis.ts';
export { adoptCustom, applyCustomsUpkeep, canAdoptCustom, revokeCustom } from './customs.ts';
export {
  addMemory,
  createMemory,
  getMemoryDecay,
  MAX_MEMORIES_PER_CHARACTER,
} from './debts.ts';
export { dossierOf } from './dossier.ts';
export {
  matchesEnvironmentCondition,
  resolveEnvironment,
} from './environment.ts';
export {
  BACKSTORY_FLAGS,
  CHRONICLE_KEEP,
  CHRONICLE_PER_SEASON,
  hashState,
  newGame,
  OFFICES,
  reduce,
  SETTLING_TURN,
  STARTING_OFFICES,
  type StartPoint,
  TEMPERAMENTS,
} from './game.ts';
export { briefHabitLine, candor, fireClue, habitsOf } from './habits.ts';
export { inspectRefusal } from './inspect.ts';
export {
  INTERRUPTION_MIN_GAP,
  INTERRUPTION_PCT,
  interruptionDue,
  interruptionSource,
} from './interruption.ts';
export {
  applyScribeBias,
  buildScribeReport,
  eligibleRegents,
  isEligibleRegent,
  JOURNEY_FOOD_COST,
  returnHome,
  scribeBiasOf,
  startJourney,
} from './journey.ts';
export {
  JUDGED_CAP,
  JUDGED_PER_SEASON,
  judgedRoll,
  matterLimits,
  PLAUSIBILITY,
  type Plausibility,
  settledOnlyByOptions,
  tierFor,
} from './judged.ts';
export {
  appointCandidate,
  createAppointmentPending,
  reassignDeadBackers,
  removeCharacter,
} from './lifecycle.ts';
export {
  ATTENTION_PER_SEASON,
  BEATS,
  BRIEFINGS_PER_SEASON,
  beatName,
  isHarvestBeat,
  log,
  SEASONS,
  seasonOf,
  seasonsOfState,
  TRIUMPH_GATHERING,
  turnLabel,
  WIN_POPULATION,
  yearOf,
  yearOfState,
} from './log.ts';
export {
  addSeasonSummary,
  memoryBriefSection,
  type RecallArgs,
  recall,
  type Summarizer,
  summarizeSeason,
  type TalkLine,
  withTalkMemory,
} from './memory.ts';
export {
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
export { bandOf, NEAR_FIELDS_CAP, observe, observeDirect } from './observation.ts';
export { attachOpinions } from './opinions.ts';
export {
  askToMeetStep,
  clanIsNear,
  openParley,
  PARLEY_ASK_PCT,
  PARLEY_CLAN_CAP,
  PARLEY_COOLDOWN,
  parleyAllowed,
  parleyBriefingId,
  parleyRng,
  parleyThread,
  settleParley,
} from './parley.ts';
export {
  getNeighbors,
  getRoutes,
  initWorld,
  revealPlace,
  STARTING_PLACE_ID,
} from './places.ts';
export {
  defaultPolityForSeed,
  demoteTribalOffices,
  eldersVetoRoll,
  initPolity,
  POLITIES,
  type PolityAdvisorStance,
  polityAdvisorStances,
  polityVoteWeight,
  promoteChiefdomOffices,
  stepPolity,
} from './polity.ts';
export { type Odds, odds, resolveOrder } from './resolve.ts';
export {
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
} from './scouting.ts';
export { endSeason } from './season.ts';
export {
  canTriggerSetPiece,
  getSetPieceStep,
  reduceSetPieceChoice,
  resolveSetPiece,
  triggerSetPiece,
} from './setpiece.ts';
export {
  abandonSettlement,
  activeBuildLabour,
  advanceSettlement,
  createSettlement,
  hasBuild,
  orderBuild,
  resolveSettlementDangers,
  settledProduction,
  settlementDefenseBonus,
  settlementRaidChanceBonus,
  settlementRaidLossDivisor,
  sowFields,
  storageCapacity,
} from './settlement.ts';
export {
  answerSettling,
  openSettlingMatter,
  SETTLING_BRIEFING_ID,
  settlingConditions,
  settlingPending,
} from './settling.ts';
export { resolveStanding } from './standing.ts';
export {
  ageChief,
  answerSuccession,
  chiefHealthWord,
  chiefRng,
  deathChance,
  deathRoll,
  describeChiefHealth,
  recoverChief,
  SUCCESSION_BRIEFING_ID,
  successionPending,
  wound,
} from './succession.ts';
export {
  captureTemperBefore,
  TEMPERAMENT_DATA,
  type TemperamentDef,
  type TemperBefore,
  type TemperLosses,
  type TemperPhaseWeights,
  type TemperUpdateResult,
  temperOf,
  updateTemper,
} from './temper.ts';
export {
  capitalize,
  deltaText,
  fill,
  introSlideText,
  reportText,
  scoutExposureText,
} from './text.ts';
export {
  CLAN_AMENDS_FOOD,
  type Closeness,
  DEFAULT_THREAD_PENALTY,
  fireThreads,
  openClanThreads,
  openThreadLimit,
  settleClanThread,
  THREAD_BRIEFING,
  THREAD_SIZE_MAX,
  THREAD_SIZE_MIN,
  THREAD_TICK_PCT,
  threadCloseness,
} from './threads.ts';
export { clanMeetRng, MAX_PUSHES, meetCandidates } from './trading.ts';
export { coupPlotterId, hindsightTrail, type TrailClue, type TrailClueKind } from './trail.ts';
export type * from './types.ts';
export { VENTURE_STEP, VENTURES_ACTIVE, VENTURES_KEPT } from './ventures.ts';
export { claimLine, MOOD_MAX, MOOD_MIN, moodWords, type VoiceMark, voiceMarks } from './voices.ts';
export { canWageWar, startWar, WAR_MIN_WARRIORS, WAR_SETPIECE_ID, warRng } from './war.ts';
