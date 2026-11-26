import { z } from 'zod';

// Content is data, validated with zod. Designers (and agents) add briefings
// by editing src/content/*.ts; `tests/content.test.ts` validates everything.

const office = z.enum(['elder', 'warleader', 'huntmaster', 'speaker']);
const agenda = z.enum(['glory', 'wealth', 'tradition', 'power']);
const resourceKey = z.enum(['food', 'population', 'warriors', 'cohesion', 'knowledge']);
const pct = z.number().int().min(0).max(100);

export const effectsSchema = z
  .object({
    resources: z.partialRecord(resourceKey, z.number().int()).optional(),
    rivalStrength: z.number().int().optional(),
    flags: z.array(z.string().min(1)).optional(),
    techs: z.array(z.string().min(1)).optional(),
    delegate: z
      .object({
        power: z.number().int().optional(),
        loyalty: z.number().int().optional(),
        favor: z.number().int().optional(),
        ambition: z.number().int().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const optionSchema = z
  .object({
    id: z.string().min(1),
    /** The order as the player gives it. */
    label: z.string().min(1),
    /** How easy the order is to understand correctly (0-100). */
    clarity: pct,
    /** How hard it is to carry out well (0-100). */
    difficulty: pct,
    /** Offices allowed to carry it out. First is the natural choice. */
    delegates: z.array(office).min(1),
    /** Agendas that will be tempted to bend this order to their own ends. */
    tempts: z.array(agenda).default([]),
    success: effectsSchema,
    partial: effectsSchema,
    failure: effectsSchema,
    /** Extra effects when the delegate diverts the order for their agenda. */
    divert: effectsSchema.optional(),
    /** Short past-tense phrase used in reports, e.g. "led the hunt north". */
    done: z.string().min(1),
  })
  .strict();

export const conditionSchema = z
  .object({
    minTurn: z.number().int().optional(),
    maxTurn: z.number().int().optional(),
    seasons: z.array(z.number().int().min(0).max(3)).optional(),
    requiresFlags: z.array(z.string()).optional(),
    forbidsFlags: z.array(z.string()).optional(),
    requiresTechs: z.array(z.string()).optional(),
    forbidsTechs: z.array(z.string()).optional(),
    below: z.partialRecord(resourceKey, z.number().int()).optional(),
    above: z.partialRecord(resourceKey, z.number().int()).optional(),
    rivalAbove: z.number().int().optional(),
  })
  .strict();

export const briefingSchema = z
  .object({
    id: z.string().min(1),
    era: z.enum(['tribal', 'chiefdom']),
    title: z.string().min(1),
    presenter: office,
    weight: z.number().int().min(1),
    once: z.boolean().default(false),
    when: conditionSchema.default({}),
    /** Template: {presenter} {tribe} {leader} {rival} are substituted. */
    body: z.string().min(1),
    options: z.array(optionSchema).min(2),
  })
  .strict();

export const techSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    era: z.enum(['tribal', 'chiefdom']),
    description: z.string().min(1),
    requires: z.array(z.string()).default([]),
  })
  .strict();

export const arrivalSchema = z
  .object({
    office: z.enum(['warleader', 'speaker']),
    era: z.enum(['tribal', 'chiefdom']).default('tribal'),
    title: z.string().min(1),
    when: conditionSchema.default({}),
    logText: z.string().min(1),
  })
  .strict();

export type BriefingDef = z.infer<typeof briefingSchema>;
export type OptionDef = z.infer<typeof optionSchema>;
export type TechDef = z.infer<typeof techSchema>;
export type ConditionDef = z.infer<typeof conditionSchema>;
export type ArrivalDef = z.infer<typeof arrivalSchema>;
export type BriefingInput = z.input<typeof briefingSchema>;
export type TechInput = z.input<typeof techSchema>;
export type ConditionInput = z.input<typeof conditionSchema>;
export type ArrivalInput = z.input<typeof arrivalSchema>;
