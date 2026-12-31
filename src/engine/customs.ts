import { CUSTOMS, getCustom } from '../content/index.ts';
import type { CustomDef } from '../content/schema.ts';
import { living } from './characters.ts';
import { addMemory, createMemory } from './debts.ts';
import { log } from './log.ts';
import { applyResources } from './resolve.ts';
import { clamp } from './rng.ts';
import type { GameState } from './types.ts';
import { MOOD_MAX, MOOD_MIN } from './voices.ts';

const APPROVE_FAVOR_BONUS = 10;
const OFFEND_GRUDGE_WEIGHT = 3;

function findCustom(id: string): CustomDef | undefined {
  if (!CUSTOMS.some((c) => c.id === id)) return undefined;
  return getCustom(id);
}

/** True when `id` is a valid, un-adopted custom whose prerequisites, turn, and season limit are met. */
export function isCustomAvailable(state: GameState, id: string): boolean {
  const def = findCustom(id);
  if (!def) return false;
  if (state.lastCustomTurn === state.turn) return false;
  const active = state.customs ?? [];
  if (active.includes(id)) return false;
  if (def.requires && !active.includes(def.requires)) return false;
  if (def.minTurn !== undefined && state.turn < def.minTurn) return false;
  return true;
}

/** True when `id` can be adopted right now (available and at least 1 attention remains). */
export function canAdoptCustom(state: GameState, id: string): boolean {
  return state.attention >= 1 && isCustomAvailable(state, id);
}

function shiftVoices(
  state: GameState,
  shifts: Partial<Record<string, number>>,
  sign: 1 | -1,
  onlyPositive: boolean,
): void {
  for (const [voiceId, raw] of Object.entries(shifts)) {
    if (raw === undefined || raw === 0) continue;
    if (onlyPositive && raw <= 0) continue;
    const mood = state.voices[voiceId];
    if (!mood) continue;
    const delta = raw * sign;
    mood.trueMood = clamp(mood.trueMood + delta, MOOD_MIN, MOOD_MAX);
    mood.believedMood = clamp(mood.believedMood + delta, MOOD_MIN, MOOD_MAX);
  }
}

function reactCouncil(state: GameState, def: CustomDef): void {
  for (const c of living(state)) {
    if (def.approves.includes(c.motivator)) {
      c.favor = clamp(c.favor + APPROVE_FAVOR_BONUS, -100, 100);
    }
    if (def.offends.includes(c.motivator)) {
      addMemory(
        c,
        createMemory(state, 'betrayed', {
          summary: `You bound the band to "${def.title}"`,
          weight: OFFEND_GRUDGE_WEIGHT,
        }),
      );
    }
  }
}

/** Apply the effects of adopting a custom (without spending attention). */
export function applyCustomAdoption(state: GameState, id: string): boolean {
  if (!isCustomAvailable(state, id)) return false;
  const def = getCustom(id);
  state.customs = [...(state.customs ?? []), id];
  state.lastCustomTurn = state.turn;
  shiftVoices(state, def.voices, 1, false);
  reactCouncil(state, def);
  log(state, 'court', `You proclaim a new custom: ${def.title}.`);
  return true;
}

/** Adopt a custom: costs 1 attention, shifts voices, rewards/offends council by motivator. */
export function adoptCustom(state: GameState, id: string): boolean {
  if (!canAdoptCustom(state, id)) return false;
  state.attention--;
  return applyCustomAdoption(state, id);
}

/** Revoke an adopted custom: costs cohesion and sours voices that liked it. */
export function revokeCustom(state: GameState, id: string): boolean {
  if (!state.customs?.includes(id)) return false;
  const def = getCustom(id);
  state.customs = state.customs.filter((c) => c !== id);
  const delta = { cohesion: def.revoke.cohesion };
  applyResources(state.resources, delta);
  applyResources(state.believed, delta);
  shiftVoices(state, def.voices, -1, true);
  log(state, 'court', `You set aside the custom of ${def.title}.`);
  return true;
}

/** Apply per-season upkeep of all adopted customs to both truth and believed resources. */
export function applyCustomsUpkeep(state: GameState): void {
  const active = state.customs;
  if (!active?.length) return;
  for (const id of active) {
    const def = findCustom(id);
    if (!def) continue;
    applyResources(state.resources, def.upkeep);
    applyResources(state.believed, def.upkeep);
  }
}
