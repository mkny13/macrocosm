import { ARCS as RAW_ARCS } from './arcs.ts';
import { CLAN_BRIEFINGS } from './briefings-clans.ts';
import { CLAN_SEEDS } from './clanSeeds.ts';
import { RAW_CLAN_POOLS } from './clans.ts';
import { RAW_COUNSEL_LINES } from './counsel.ts';
import { COUP_CRISIS_BRIEFING } from './crisis.ts';
import { ENVIRONMENT_BRIEFINGS, RAW_ENVIRONMENT_EVENTS } from './environment.ts';
import { RAW_FACTORS } from './factors.ts';
import { GROWTH_RULES as RAW_GROWTH_RULES } from './growth.ts';
import { RAW_HABIT_CLUES } from './habits.ts';
import { HAZARD_BRIEFINGS } from './hazards.ts';
import { INSPECTION_RULES, RAW_INSPECTIONS } from './inspections.ts';
import { RAW_INTERRUPTIONS } from './interruptions.ts';
import { RAW_JOURNEY_CONTENT } from './journey.ts';
import { LEGACY_CLANS as RAW_LEGACY_CLANS } from './legacy-clans.ts';
import { makeParleyBriefing, PARLEY_BRIEFINGS } from './parley.ts';
import { LEVANT_PLACES, LEVANT_ROUTES } from './places.ts';
import { RAW_POLITY_CONFIG, RAW_POLITY_DEFS } from './polity.ts';
import {
  type ArcDef,
  type ArrivalDef,
  arcSchema,
  arrivalSchema,
  type BriefingDef,
  type BuildDef,
  briefingSchema,
  buildDefSchema,
  type ClanDef,
  type ClanPools,
  type CounselLineDef,
  type CustomDef,
  clanDefSchema,
  clanPoolsSchema,
  counselLineSchema,
  customSchema,
  type EnvironmentEventDef,
  environmentEventSchema,
  type FactorDef,
  factorSchema,
  type GrowthRuleDef,
  growthRuleSchema,
  type HabitCluesDef,
  habitCluesSchema,
  type InspectionDef,
  inspectionRulesSchema,
  inspectionSchema,
  interruptionLineSchema,
  type JourneyContent,
  journeyContentSchema,
  type PlaceDef,
  type PolityConfig,
  type PolityDef,
  placeDefSchema,
  polityConfigSchema,
  polityDefSchema,
  type RouteDef,
  routeDefSchema,
  type SetPieceDef,
  type SettlementDangerDef,
  type SettlementEconomyConfig,
  type SettlingConfig,
  type SettlingContent,
  type StandingDirectiveDef,
  setPieceDefSchema,
  settlementDangerSchema,
  settlementEconomyConfigSchema,
  settlingConfigSchema,
  settlingContentSchema,
  standingDirectiveSchema,
  type TechDef,
  techSchema,
} from './schema.ts';
import { RAW_SET_PIECES } from './setpieces.ts';
import {
  RAW_SETTLEMENT_BUILDS,
  RAW_SETTLEMENT_DANGERS,
  RAW_SETTLEMENT_ECONOMY_CONFIG,
} from './settlement.ts';
import { RAW_SETTLING_CONFIG, RAW_SETTLING_CONTENT } from './settling.ts';
import { TRIBAL_STANDING } from './standing.ts';
import { SUCCESSION_BRIEFING } from './succession.ts';
import { CLAN_JOIN_REQUEST } from './tribal/briefings-clans.ts';
import { RAW_CUSTOMS } from './tribal/customs.ts';
import {
  ROAD_BRIEFINGS,
  TRIBAL_ARRIVALS,
  TRIBAL_BRIEFINGS,
  TRIBAL_CUSTOM_PITCHES,
  TRIBAL_PITCHES,
  TRIBAL_TECHS,
} from './tribal.ts';

// Parsed and validated once at load. A content error fails fast in tests and dev.
export const BRIEFINGS: readonly BriefingDef[] = [
  ...TRIBAL_BRIEFINGS,
  ...TRIBAL_PITCHES,
  ...TRIBAL_CUSTOM_PITCHES,
  ...ROAD_BRIEFINGS,
  ...ENVIRONMENT_BRIEFINGS,
  ...HAZARD_BRIEFINGS,
  ...CLAN_BRIEFINGS,
  CLAN_JOIN_REQUEST,
  ...CLAN_SEEDS,
  ...PARLEY_BRIEFINGS,
  COUP_CRISIS_BRIEFING,
  SUCCESSION_BRIEFING,
].map((b) => briefingSchema.parse(b));
export const FACTORS: readonly FactorDef[] = RAW_FACTORS.map((f) => factorSchema.parse(f));
export const INTERRUPTIONS: readonly string[] = RAW_INTERRUPTIONS.map((l) =>
  interruptionLineSchema.parse(l),
);
export const TECHS: readonly TechDef[] = TRIBAL_TECHS.map((t) => techSchema.parse(t));
export const ARCS: readonly ArcDef[] = RAW_ARCS.map((a) => arcSchema.parse(a));

export const GROWTH_RULES: readonly GrowthRuleDef[] = RAW_GROWTH_RULES.map((r) =>
  growthRuleSchema.parse(r),
);
export const PLACES: readonly PlaceDef[] = LEVANT_PLACES.map((p) => placeDefSchema.parse(p));
export const ROUTES: readonly RouteDef[] = LEVANT_ROUTES.map((r) => routeDefSchema.parse(r));
const placeIndexIds = new Set(PLACES.map((p) => p.id));
/** Clans of saves from before #253 (ids like `ash`); new games draw from `CLAN_POOLS`. */
export const LEGACY_CLANS: readonly ClanDef[] = RAW_LEGACY_CLANS.map((c) => clanDefSchema.parse(c));
export const CLAN_POOLS: ClanPools = clanPoolsSchema.parse(RAW_CLAN_POOLS);
for (const range of [...LEGACY_CLANS.map((c) => c.range), ...CLAN_POOLS.ranges]) {
  for (const id of range) {
    if (!placeIndexIds.has(id)) throw new Error(`A clan range names unknown place ${id}`);
  }
}
export const ARRIVALS: readonly ArrivalDef[] = TRIBAL_ARRIVALS.map((a) => arrivalSchema.parse(a));
export const ENVIRONMENT_EVENTS: readonly EnvironmentEventDef[] = RAW_ENVIRONMENT_EVENTS.map((e) =>
  environmentEventSchema.parse(e),
);
export const STANDING_DIRECTIVES: readonly StandingDirectiveDef[] = TRIBAL_STANDING.map((s) =>
  standingDirectiveSchema.parse(s),
);
export const INSPECTIONS: readonly InspectionDef[] = RAW_INSPECTIONS.map((i) =>
  inspectionSchema.parse(i),
);
export const INSPECTION_CONFIG = inspectionRulesSchema.parse(INSPECTION_RULES);
export const SET_PIECES: readonly SetPieceDef[] = RAW_SET_PIECES.map((sp) =>
  setPieceDefSchema.parse(sp),
);
export const CUSTOMS: readonly CustomDef[] = RAW_CUSTOMS.map((c) => customSchema.parse(c));
export const SETTLING_CONFIG: SettlingConfig = settlingConfigSchema.parse(RAW_SETTLING_CONFIG);
export const SETTLING_CONTENT: SettlingContent = settlingContentSchema.parse(RAW_SETTLING_CONTENT);
export const POLITY_DEFS: readonly PolityDef[] = RAW_POLITY_DEFS.map((p) =>
  polityDefSchema.parse(p),
);
export const POLITY_CONFIG: PolityConfig = polityConfigSchema.parse(RAW_POLITY_CONFIG);

export function getPolityDef(id: PolityDef['id']): PolityDef {
  const def = POLITY_DEFS.find((p) => p.id === id);
  if (!def) throw new Error(`Unknown polity: ${id}`);
  return def;
}

export { CLAN_SLOT_IDS } from './clans.ts';
export * from './crisis.ts';
export * from './intents.ts';
export * from './intro.ts';
export { LEGACY_RIVAL_ID } from './legacy-clans.ts';
export * from './memories.ts';
export * from './motivators.ts';
export * from './quirks.ts';
export * from './succession.ts';
export { VOICE_OF_FACTION, VOICE_TAG_PRODUCERS, VOICE_TAGS, VOICES } from './voices.ts';

const briefingIndex = new Map(BRIEFINGS.map((b) => [b.id, b]));
const techIndex = new Map(TECHS.map((t) => [t.id, t]));
const customIndex = new Map(CUSTOMS.map((c) => [c.id, c]));
for (const b of BRIEFINGS) {
  if (!b.pitch) continue;
  const backOptions = b.options.filter((o) => o.id === 'back' || o.id.startsWith('back-'));
  if (backOptions.length === 0) {
    throw new Error(`Pitch ${b.id} has no back option`);
  }
  if (b.pitch.tech) {
    if (!techIndex.has(b.pitch.tech)) {
      throw new Error(`Pitch ${b.id} names unknown tech ${b.pitch.tech}`);
    }
    for (const o of backOptions) {
      if (!o.success.techs?.includes(b.pitch.tech)) {
        throw new Error(`Pitch ${b.id} option ${o.id} success must grant ${b.pitch.tech}`);
      }
    }
  }
  if (b.pitch.custom && !customIndex.has(b.pitch.custom)) {
    throw new Error(`Pitch ${b.id} names unknown custom ${b.pitch.custom}`);
  }
}
for (const r of GROWTH_RULES) {
  if (!techIndex.has(r.tech)) throw new Error(`Growth rule names unknown tech ${r.tech}`);
}
const placeIndex = new Map(PLACES.map((p) => [p.id, p]));
const routeIndex = new Map(ROUTES.map((r) => [r.id, r]));
const environmentEventIndex = new Map(ENVIRONMENT_EVENTS.map((e) => [e.id, e]));
const standingDirectiveIndex = new Map(STANDING_DIRECTIVES.map((s) => [s.id, s]));
const setPieceIndex = new Map(SET_PIECES.map((s) => [s.id, s]));

export const HABIT_CLUES: HabitCluesDef = habitCluesSchema.parse(RAW_HABIT_CLUES);

export const COUNSEL_LINES: readonly CounselLineDef[] = RAW_COUNSEL_LINES.map((l) =>
  counselLineSchema.parse(l),
);
const counselIds = new Set<string>();
for (const l of COUNSEL_LINES) {
  if (counselIds.has(l.id)) throw new Error(`Duplicate counsel line id ${l.id}`);
  counselIds.add(l.id);
}
for (const kind of ['honest', 'agenda', 'undercut'] as const) {
  const fallbacks = COUNSEL_LINES.filter((l) => l.kind === kind && !l.when);
  if (fallbacks.length < 3) {
    throw new Error(
      `Counsel kind ${kind} needs at least 3 fallback lines, found ${fallbacks.length}`,
    );
  }
}

export function findBriefing(id: string): BriefingDef | undefined {
  let b = briefingIndex.get(id);
  if (!b && id.startsWith('parley-splinter-')) {
    b = briefingSchema.parse(makeParleyBriefing(id.slice('parley-'.length)));
    briefingIndex.set(id, b);
  }
  return b;
}

export function getBriefing(id: string): BriefingDef {
  const b = findBriefing(id);
  if (!b) throw new Error(`Unknown briefing ${id}`);
  return b;
}

export function getFactor(id: string): FactorDef | undefined {
  return FACTORS.find((f) => f.id === id);
}

export function getTech(id: string): TechDef {
  const t = techIndex.get(id);
  if (!t) throw new Error(`Unknown tech ${id}`);
  return t;
}

export function getPlace(id: string): PlaceDef {
  const p = placeIndex.get(id);
  if (!p) throw new Error(`Unknown place ${id}`);
  return p;
}

export function getRoute(id: string): RouteDef {
  const r = routeIndex.get(id);
  if (!r) throw new Error(`Unknown route ${id}`);
  return r;
}

export function getEnvironmentEvent(id: string): EnvironmentEventDef {
  const e = environmentEventIndex.get(id);
  if (!e) throw new Error(`Unknown environment event ${id}`);
  return e;
}

export function getStandingDirective(id: string): StandingDirectiveDef {
  const s = standingDirectiveIndex.get(id);
  if (!s) throw new Error(`Unknown standing directive ${id}`);
  return s;
}

export function registerStandingDirective(directive: StandingDirectiveDef): void {
  standingDirectiveIndex.set(directive.id, standingDirectiveSchema.parse(directive));
}

export function registerSetPiece(setPiece: SetPieceDef): void {
  setPieceIndex.set(setPiece.id, setPieceDefSchema.parse(setPiece));
}

export function unregisterSetPiece(id: string): void {
  setPieceIndex.delete(id);
}

export function getSetPiece(id: string): SetPieceDef {
  const s = setPieceIndex.get(id) ?? SET_PIECES.find((sp) => sp.id === id);
  if (!s) throw new Error(`Unknown set piece ${id}`);
  return s;
}

export function getCustom(id: string): CustomDef {
  const c = customIndex.get(id);
  if (!c) throw new Error(`Unknown custom ${id}`);
  return c;
}

export const SETTLEMENT_ECONOMY_CONFIG: SettlementEconomyConfig =
  settlementEconomyConfigSchema.parse(RAW_SETTLEMENT_ECONOMY_CONFIG);
export const SETTLEMENT_BUILDS: readonly BuildDef[] = RAW_SETTLEMENT_BUILDS.map((b) =>
  buildDefSchema.parse(b),
);
export const SETTLEMENT_DANGERS: readonly SettlementDangerDef[] = RAW_SETTLEMENT_DANGERS.map((d) =>
  settlementDangerSchema.parse(d),
);
export const JOURNEY_CONTENT: JourneyContent = journeyContentSchema.parse(RAW_JOURNEY_CONTENT);
const buildIndex = new Map(SETTLEMENT_BUILDS.map((b) => [b.kind, b]));
export function getBuildDef(kind: BuildDef['kind']): BuildDef {
  const b = buildIndex.get(kind);
  if (!b) throw new Error(`Unknown build kind ${kind}`);
  return b;
}

export type {
  AdvisorGreetingBeat,
  ArrivalDef,
  ArrivalInput,
  BriefingDef,
  BuildDef,
  ClanDef,
  CoachedStepBeat,
  ConditionDef,
  ConditionInput,
  CounselLineDef,
  CounselLineInput,
  CounselWhenDef,
  CustomDef,
  CustomInput,
  CustomPath,
  EnvironmentConditionDef,
  EnvironmentEffectsDef,
  EnvironmentEventDef,
  EnvironmentEventInput,
  FactorDef,
  FactorInput,
  GrowthRuleDef,
  GrowthRuleInput,
  HabitCluesDef,
  IntroBeatDef,
  IntroContentDef,
  IntroSlideBeat,
  JourneyContent,
  OptionDef,
  PlaceDef,
  PlaceKind,
  PlaceTraitKey,
  PlaceTraits,
  PolityConfig,
  PolityDef,
  PracticeKey,
  RouteDef,
  SeasonalModifiers,
  SetPieceDef,
  SetPieceInput,
  SetPieceOptionDef,
  SetPieceOptionInput,
  SetPieceStepDef,
  SetPieceStepInput,
  SettlementDangerDef,
  SettlementEconomyConfig,
  SettlingConfig,
  SettlingContent,
  StandingDirectiveDef,
  StandingDirectiveInput,
  TechDef,
  TraitDelta,
} from './schema.ts';
