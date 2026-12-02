import { VOICE_TAG_PRODUCERS, VOICES } from '../content/index.ts';
import { clamp, Rng } from './rng.ts';
import type { GameState, VoiceState } from './types.ts';

export const MOOD_MIN = -5;
export const MOOD_MAX = 5;
/** Most a voice moves in one season. */
export const MAX_DRIFT = 2;
/** Percent chance that an unstirred, unsettled voice eases a step toward 0. */
const SETTLE_PCT = 50;

/** Every voice at rest (0), true and believed. */
export function initVoices(): VoiceState {
  return Object.fromEntries(VOICES.map((v) => [v.id, { trueMood: 0, believedMood: 0 }]));
}

/** The voices draw from their own stream so `state.rng` and replay order are untouched. */
export function voiceSeasonRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((seed ^ 0x766f6963 ^ Math.imul(turn + 1, 0x9e3779b1)) | 0);
}

/**
 * Tags this season's resolved orders stirred (positive clan weights only). Only effects that
 * landed on a clan count: an empty meet resolves but never sets `clanId`, so it stirs nothing.
 */
export function seasonTags(state: GameState): string[] {
  const tags: string[] = [];
  for (const r of state.resolutions) {
    if (r.turn !== state.turn || !r.clanId) continue;
    const clan = r.trueEffects.clan;
    if (!clan || clan.weight <= 0) continue;
    tags.push(...(VOICE_TAG_PRODUCERS[clan.kind] ?? []));
  }
  return tags;
}

/** +1 for each liked tag and -1 for each disliked tag among `tags`. */
export function pressureOn(voiceId: string, tags: readonly string[]): number {
  const v = VOICES.find((x) => x.id === voiceId);
  if (!v) return 0;
  let p = 0;
  for (const t of tags) {
    if (v.likes.some((l) => l === t)) p++;
    else if (v.dislikes.some((d) => d === t)) p--;
  }
  return p;
}

/** The cohesion the people add each season: trunc(sum of true moods / 6), -2..+2. */
export function cohesionTerm(voices: VoiceState): number {
  let sum = 0;
  for (const v of Object.values(voices)) sum += v.trueMood;
  return Math.trunc(sum / 6);
}

/** One season of drift, then the cohesion term on true cohesion. */
export function voicesStep(state: GameState, rng: Rng): void {
  const tags = seasonTags(state);
  for (const v of VOICES) {
    const mood = state.voices[v.id];
    if (!mood) continue;
    const p = pressureOn(v.id, tags);
    if (p !== 0) {
      mood.trueMood = clamp(mood.trueMood + clamp(p, -MAX_DRIFT, MAX_DRIFT), MOOD_MIN, MOOD_MAX);
    } else if (mood.trueMood !== 0 && rng.chance(SETTLE_PCT)) {
      mood.trueMood -= Math.sign(mood.trueMood);
    }
  }
  const term = cohesionTerm(state.voices);
  if (term !== 0) state.resources.cohesion = clamp(state.resources.cohesion + term, 0, 100);
}

/** At the winter count the chief sits with the people and learns how they truly feel. */
export function syncBelievedMoods(state: GameState): void {
  for (const v of Object.values(state.voices)) v.believedMood = v.trueMood;
}
