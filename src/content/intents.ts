import { type IntentId, intentIdSchema } from './schema.ts';

export type { IntentId };

export interface IntentDef {
  id: IntentId;
  /** Verb phrase that reads grammatically after "to" (e.g. "to feed the band"). */
  label: string;
}

export const INTENT_IDS: readonly IntentId[] = intentIdSchema.options;

export const INTENTS: Record<IntentId, IntentDef> = {
  'feed-band': { id: 'feed-band', label: 'feed the band' },
  'keep-peace': { id: 'keep-peace', label: 'keep the peace' },
  'show-strength': { id: 'show-strength', label: 'show strength' },
  'learn-more': { id: 'learn-more', label: 'learn more' },
  'keep-old-ways': { id: 'keep-old-ways', label: 'keep the old ways' },
  'protect-people': { id: 'protect-people', label: 'protect the people' },
};

export function isIntentId(value: unknown): value is IntentId {
  return typeof value === 'string' && Object.hasOwn(INTENTS, value);
}

export function getIntent(id: IntentId): IntentDef {
  const def = INTENTS[id];
  if (!def) throw new Error(`Unknown intent: ${id}`);
  return def;
}
