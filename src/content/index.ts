import {
  type ArrivalDef,
  arrivalSchema,
  type BriefingDef,
  briefingSchema,
  type TechDef,
  techSchema,
} from './schema.ts';
import { TRIBAL_ARRIVALS, TRIBAL_BRIEFINGS, TRIBAL_TECHS } from './tribal.ts';

// Parsed and validated once at load. A content error fails fast in tests and dev.
export const BRIEFINGS: readonly BriefingDef[] = TRIBAL_BRIEFINGS.map((b) =>
  briefingSchema.parse(b),
);
export const TECHS: readonly TechDef[] = TRIBAL_TECHS.map((t) => techSchema.parse(t));
export const ARRIVALS: readonly ArrivalDef[] = TRIBAL_ARRIVALS.map((a) => arrivalSchema.parse(a));

const briefingIndex = new Map(BRIEFINGS.map((b) => [b.id, b]));
const techIndex = new Map(TECHS.map((t) => [t.id, t]));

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

export type {
  ArrivalDef,
  ArrivalInput,
  BriefingDef,
  ConditionDef,
  ConditionInput,
  OptionDef,
  TechDef,
} from './schema.ts';
