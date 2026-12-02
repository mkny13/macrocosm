// Parley: the chief faces another clan's chief at a meet (#238, part of #231). A parley is a
// pending built on the usual matter shape (`Pending.parley` plus a content briefing with its
// offline options). Outcomes are the briefing's own `clan` effects on the clan's true feeling
// and memories, so nothing here decides an outcome. Deterministic: it draws only from its own
// stream (`parleyRng`), never `state.rng`. Rules and caps: docs/decisions/2026-11-30-clan-chief-persona.md.

import { CLANS } from '../content/index.ts';
import { byId } from './characters.ts';
import { clanFeelingWords, nearBand } from './clans.ts';
import { log } from './log.ts';
import { clamp, Rng } from './rng.ts';
import { biteThread } from './threads.ts';
import type { Character, GameState, ParleyCause, Pending, Thread } from './types.ts';

/** Seasons that must pass after a parley opens before the same clan can parley again. */
export const PARLEY_COOLDOWN = 4;
/** Chance, in percent, that a met clan near the band asks to meet in a given season. */
export const PARLEY_ASK_PCT = 10;
/** Largest clan memory weight a judged parley may set, up or down. */
export const PARLEY_CLAN_CAP = 10;

export const parleyBriefingId = (clanId: string): string => `parley-${clanId}`;

/** The stream for clans asking to meet; apart from `state.rng` and the other clan streams. */
export function parleyRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((((seed ^ 0x70617279) | 0) ^ Math.imul(turn + 1, 0xc2b2ae35)) | 0);
}

/** True when the clan is truly at the band's place or next to it, and the band is not on the road. */
export function clanIsNear(state: GameState, clanId: string): boolean {
  const t = state.clans.truth[clanId];
  return Boolean(t && !state.world.travel && nearBand(state, t.placeId));
}

/** The lead a thread-caused meet comes of, while it is still waiting on the meet. */
export function parleyThread(state: GameState, p: Pending): Thread | undefined {
  const id = p.parley?.threadId;
  if (!id) return undefined;
  return state.threads?.find((t) => t.id === id && (t.status === 'fired' || t.status === 'open'));
}

/** A met clan with no parley pending and none opened within the cooldown. */
export function parleyAllowed(state: GameState, clanId: string): boolean {
  if (!state.clans.truth[clanId] || !state.clans.met.includes(clanId)) return false;
  if (!CLANS.some((c) => c.id === clanId)) return false;
  if (state.pending.some((p) => p.parley?.clanId === clanId)) return false;
  const last = state.clans.parleyed?.[clanId];
  return last === undefined || state.turn - last >= PARLEY_COOLDOWN;
}

/** Opens a parley with a clan. Returns false (state untouched) when it is not allowed. */
export function openParley(
  state: GameState,
  clanId: string,
  cause: ParleyCause,
  threadId?: string,
): boolean {
  if (!parleyAllowed(state, clanId)) return false;
  // A clan-initiated meet needs the clan truly near. An ordered meet goes on belief: the
  // chief may walk out to find no one (#284).
  const near = clanIsNear(state, clanId);
  if (cause === 'asked' && !near) return false;
  const p: Pending = {
    briefingId: parleyBriefingId(clanId),
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    parley: {
      clanId,
      cause,
      ...(threadId ? { threadId } : {}),
      ...(cause === 'ordered' && !near ? { emptyMeet: true } : {}),
    },
  };
  state.pending.push(p);
  state.clans.parleyed = { ...(state.clans.parleyed ?? {}), [clanId]: state.turn };
  const def = CLANS.find((c) => c.id === clanId);
  if (def) {
    const why =
      cause === 'asked'
        ? `${def.chief.name} of ${def.name} asks to meet you face to face.`
        : cause === 'ordered'
          ? `You go to meet ${def.chief.name} of ${def.name}.`
          : `The matter with ${def.name} comes to a meet with ${def.chief.name}.`;
    log(state, 'season', why);
  }
  return true;
}

/** Once per season, after clans move: a met clan near the band may ask to meet. */
export function askToMeetStep(state: GameState, rng: Rng): void {
  for (const id of Object.keys(state.clans.truth).sort()) {
    if (!parleyAllowed(state, id) || !clanIsNear(state, id)) continue;
    if (rng.chance(PARLEY_ASK_PCT)) openParley(state, id, 'asked');
  }
}

/** A told size counts as contradicted only when the clan is now far from it (drift is small). */
const sizeContradicted = (told: number, real: number): boolean =>
  Math.abs(told - real) * 4 > Math.max(real, 1);

/** Nobody was there: nothing was said and no speaker is exposed; the chief learns where they went. */
function settleEmptyMeet(
  state: GameState,
  clanId: string,
  def: NonNullable<ReturnType<typeof CLANS.find>>,
  truth: GameState['clans']['truth'][string],
): void {
  log(
    state,
    'season',
    `You went to meet ${def.chief.name} of ${def.name} but found their camp empty. They have moved on.`,
  );
  const prior = state.clans.believed[clanId];
  state.clans.believed[clanId] = {
    ...(prior ?? {}),
    placeId: truth.placeId,
    lastHeard: state.turn,
  };
  delete state.clans.believed[clanId]!.reporterId;
}

/** Only speaking with them answers a clan thread; leaving (or being made to leave) does not. */
function settleThread(
  state: GameState,
  parley: NonNullable<Pending['parley']>,
  spoke: boolean,
): void {
  const thread = parley.threadId ? state.threads?.find((x) => x.id === parley.threadId) : undefined;
  if (!thread || thread.status !== 'fired') return;
  if (spoke) {
    thread.status = 'resolved';
    thread.ended = state.turn;
  } else biteThread(state, thread);
}

/**
 * A parley is settled (#238). If the chief spoke (anything but leaving), they have seen the
 * other chief with their own eyes: each un-exposed speaker report on this clan whose false
 * mood or size still contradicts how the clan is NOW is exposed with one line naming the
 * speaker, whose standing drops, and the chief's belief is refreshed. A report the clan has
 * since grown out of is not a contradiction. A clan thread this meet came from ends.
 */
export function settleParley(
  state: GameState,
  parley: NonNullable<Pending['parley']>,
  spoke = true,
): void {
  const { clanId } = parley;
  settleThread(state, parley, spoke);
  const def = CLANS.find((c) => c.id === clanId);
  const truth = state.clans.truth[clanId];
  if (def && truth && parley.emptyMeet) {
    settleEmptyMeet(state, clanId, def, truth);
    return;
  }
  if (!def || !truth || !spoke) return;
  const mood = clanFeelingWords(truth.feeling);
  for (const r of state.resolutions) {
    if (!r.lied || r.exposed || r.clanReport?.clanId !== clanId) continue;
    const { told, truth: reportedTruth } = r.clanReport;
    const byMood = told.mood !== reportedTruth.mood && told.mood !== mood;
    const bySize = told.size !== reportedTruth.size && sizeContradicted(told.size, truth.size);
    if (!byMood && !bySize) continue;
    r.exposed = true;
    const speaker: Character | undefined = byId(state, r.delegateId);
    const what = byMood
      ? `${def.chief.name} spoke of ${def.name} as ${mood} toward you, not ${told.mood}`
      : `${def.chief.name} showed that ${def.name} number ${truth.size < told.size ? 'far fewer' : 'far more'} than you were told`;
    log(
      state,
      'census',
      `${what}. ${speaker?.name ?? 'Your speaker'} had told you otherwise.`,
      speaker?.id,
    );
    if (speaker) speaker.perceived.honesty = clamp(speaker.perceived.honesty - 15, 0, 100);
  }
  const prior = state.clans.believed[clanId];
  state.clans.believed[clanId] = {
    ...(prior ?? {}),
    placeId: truth.placeId,
    sizeGuess: truth.size,
    mood,
    lastHeard: state.turn,
  };
  delete state.clans.believed[clanId]!.reporterId;
}
