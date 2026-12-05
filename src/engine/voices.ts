import { VOICE_TAG_PRODUCERS, VOICES } from '../content/index.ts';
import { THREATENING_MOTIVATORS } from '../content/motivators.ts';
import { clanName } from './clans.ts';
import { log } from './log.ts';
import { clamp, Rng } from './rng.ts';
import type { Character, GameState, VoiceState } from './types.ts';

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

/** Display name of a voice: fixed voices from content, joined voices from the clan's name. */
export function voiceName(state: GameState, voiceId: string): string {
  if (voiceId.startsWith('joined:')) return clanName(state, voiceId.slice(7));
  return VOICES.find((v) => v.id === voiceId)?.name ?? voiceId;
}

/** Fixed voices in canonical order, followed by any joined-clan voices sorted by id. */
function allVoiceIds(state: GameState): string[] {
  const fixed = VOICES.map((v) => v.id).filter((id) => state.voices?.[id]);
  const dynamic = Object.keys(state.voices ?? {})
    .filter((id) => !fixed.includes(id))
    .sort();
  return [...fixed, ...dynamic];
}

/** One season of drift, then the cohesion term on true cohesion. */
export function voicesStep(state: GameState, rng: Rng): void {
  const tags = seasonTags(state);
  for (const id of allVoiceIds(state)) {
    const mood = state.voices[id];
    if (!mood) continue;
    const p = pressureOn(id, tags);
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

/** Claims draw from a third stream, so adding them moves neither `state.rng` nor drift. */
export function voiceClaimRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((seed ^ 0x636c6d73 ^ Math.imul(turn + 1, 0x85ebca6b)) | 0);
}

/** Percent chance an advisor with this honesty bends the truth, before motive. */
const LIE_BASE_PCT = 0.6;
/** Extra percent chance when the advisor's ambition or motive gains from the claim. */
const MOTIVE_PCT = 25;
/** Percent chance even an honest advisor is a step off (they only see from the fireside). */
const NOISE_PCT = 15;

/**
 * What `advisor` tells the chief about a voice. Honest advisors report the true mood, give or
 * take a step. Low honesty skews it; so does a motive that gains from it: the ambitious
 * stoke unrest (they are needed), everyone else flatters (the chief likes good news).
 */
export function claimFor(state: GameState, advisor: Character, voiceId: string, rng: Rng): number {
  const truth = state.voices[voiceId]?.trueMood ?? 0;
  const ambitious =
    (THREATENING_MOTIVATORS as readonly string[]).includes(advisor.motivator) ||
    advisor.traits.ambition >= 70;
  let pct = (100 - advisor.traits.honesty) * LIE_BASE_PCT;
  if (ambitious) pct += MOTIVE_PCT;
  let claimed = truth;
  if (rng.chance(pct)) {
    const size = rng.int(1, 3);
    claimed += ambitious ? -size : size;
  } else if (rng.chance(NOISE_PCT)) {
    claimed += rng.chance(50) ? 1 : -1;
  }
  return clamp(claimed, MOOD_MIN, MOOD_MAX);
}

/**
 * Each season one advisor speaks for one voice. The claim is stored for the summary, and the
 * chief's believed mood moves toward it by as much as they trust the speaker's honesty.
 */
export function claimsStep(state: GameState, rng: Rng): void {
  const council = state.characters.filter((c) => c.alive);
  const voiceIds = allVoiceIds(state);
  if (council.length === 0 || voiceIds.length === 0) return;
  const advisor = rng.pick(council);
  const voiceId = rng.pick(voiceIds);
  const mood = state.voices[voiceId];
  if (!mood) return;
  const claimedMood = claimFor(state, advisor, voiceId, rng);
  state.claims[voiceId] = { advisorId: advisor.id, season: state.turn, claimedMood };
  const trust = clamp(advisor.perceived.honesty, 0, 100);
  mood.believedMood = clamp(
    mood.believedMood + Math.round(((claimedMood - mood.believedMood) * trust) / 100),
    MOOD_MIN,
    MOOD_MAX,
  );
  log(state, 'court', claimLine(advisor.name, voiceName(state, voiceId), claimedMood), advisor.id);
}

/** How a mood is said aloud. */
export function moodWords(mood: number): string {
  return mood <= -4
    ? 'close to open defiance'
    : mood <= -2
      ? 'restless'
      : mood === -1
        ? 'uneasy'
        : mood === 0
          ? 'quiet, giving nothing away'
          : mood === 1
            ? 'content enough'
            : mood <= 3
              ? 'in good heart'
              : 'singing your name at the fires';
}

/** How a claimed mood is said aloud. */
export function claimLine(advisorName: string, voiceName: string, mood: number): string {
  return `${advisorName} says ${voiceName} are ${moodWords(mood)}.`;
}

/** What the chief believes of one voice, and who last spoke for it. Never reads `trueMood`. */
export interface VoiceMark {
  id: string;
  name: string;
  believedMood: number;
  words: string;
  claim?: { advisorName: string; season: number; words: string };
}

/** The voices as the chief believes them (UI and model-talk brief). */
export function voiceMarks(state: GameState): VoiceMark[] {
  return allVoiceIds(state).flatMap((id) => {
    const mood = state.voices?.[id];
    if (!mood) return [];
    const c = state.claims?.[id];
    const who = c && state.characters.find((x) => x.id === c.advisorId);
    return [
      {
        id,
        name: voiceName(state, id),
        believedMood: mood.believedMood,
        words: moodWords(mood.believedMood),
        claim:
          c && who
            ? { advisorName: who.name, season: c.season, words: moodWords(c.claimedMood) }
            : undefined,
      },
    ];
  });
}
