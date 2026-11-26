import { LEVANT_PLACES, LEVANT_ROUTES } from './places.ts';
import {
  type ArrivalDef,
  arrivalSchema,
  type BriefingDef,
  briefingSchema,
  type PlaceDef,
  placeDefSchema,
  type RouteDef,
  routeDefSchema,
  type TechDef,
  techSchema,
} from './schema.ts';
import { TRIBAL_ARRIVALS, TRIBAL_BRIEFINGS, TRIBAL_TECHS } from './tribal.ts';

// Parsed and validated once at load. A content error fails fast in tests and dev.
export const BRIEFINGS: readonly BriefingDef[] = TRIBAL_BRIEFINGS.map((b) =>
  briefingSchema.parse(b),
);
export const TECHS: readonly TechDef[] = TRIBAL_TECHS.map((t) => techSchema.parse(t));
export const PLACES: readonly PlaceDef[] = LEVANT_PLACES.map((p) => placeDefSchema.parse(p));
export const ROUTES: readonly RouteDef[] = LEVANT_ROUTES.map((r) => routeDefSchema.parse(r));
export const ARRIVALS: readonly ArrivalDef[] = TRIBAL_ARRIVALS.map((a) => arrivalSchema.parse(a));

export * from './motivators.ts';

const briefingIndex = new Map(BRIEFINGS.map((b) => [b.id, b]));
const techIndex = new Map(TECHS.map((t) => [t.id, t]));
const placeIndex = new Map(PLACES.map((p) => [p.id, p]));
const routeIndex = new Map(ROUTES.map((r) => [r.id, r]));

export function getBriefing(id: string): BriefingDef {
  const b = briefingIndex.get(id);
  if (!b) throw new Error(`Unknown briefing ${id}`);
  return b;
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

export type {
  ArrivalDef,
  ArrivalInput,
  BriefingDef,
  ConditionDef,
  ConditionInput,
  OptionDef,
  PlaceDef,
  PlaceKind,
  PlaceTraits,
  RouteDef,
  SeasonalModifiers,
  TechDef,
  TraitDelta,
} from './schema.ts';
