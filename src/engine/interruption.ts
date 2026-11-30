// Mid-season interruptions (#172). Now and then an open thread near its end does not wait for the
// season to turn: it breaks into the council's talk and comes back as a matter that needs an
// answer this season. It is planned at the season's start with the engine Rng and only in games
// with threads, so games without threads replay exactly as before. It breaks in later, when the
// chief first speaks or gives an order, so it lands in the middle of the season rather than at
// its start.

import { INTERRUPTIONS } from '../content/index.ts';
import { log } from './log.ts';
import type { Rng } from './rng.ts';
import { THREAD_BRIEFING, threadCloseness } from './threads.ts';
import type { GameState, Thread } from './types.ts';

/** Chance, in percent, that a season with a thread near its end plans an interruption. */
export const INTERRUPTION_PCT = 35;
/** Seasons that must pass after one interruption before the next can be planned. */
export const INTERRUPTION_MIN_GAP = 3;

/** The thread an interruption would come from: the oldest close one, else the oldest stirring. */
export function interruptionSource(state: GameState): Thread | undefined {
  const near = (state.threads ?? []).filter(
    (t) => t.status === 'open' && t.clock.filled < t.clock.size,
  );
  return (
    near.find((t) => threadCloseness(t) === 'close') ??
    near.find((t) => threadCloseness(t) === 'stirring')
  );
}

/**
 * At a season's start: forget an interruption that never broke in, then maybe plan one. Draws from
 * the Rng only when a source exists and the gap since the last one has passed.
 */
export function planInterruption(state: GameState, rng: Rng): void {
  delete state.interruption;
  const last = state.lastInterruption;
  if (last !== undefined && state.turn - last < INTERRUPTION_MIN_GAP) return;
  const t = interruptionSource(state);
  if (!t || !rng.chance(INTERRUPTION_PCT)) return;
  const line = rng.pick(INTERRUPTIONS);
  state.interruption = {
    turn: state.turn,
    threadId: t.id,
    text: line.replace('{thread}', () => t.title),
  };
}

/**
 * The planned interruption breaks in: its thread comes back now, as a matter to answer this
 * season, and the event goes in the record. False when nothing is waiting.
 */
export function interrupt(state: GameState): boolean {
  const i = state.interruption;
  if (!i) return false;
  delete state.interruption;
  if (i.turn !== state.turn) return false;
  const t = state.threads?.find((x) => x.id === i.threadId);
  if (t?.status !== 'open') return false;
  t.clock.filled = t.clock.size;
  t.status = 'fired';
  state.pending.push({
    briefingId: THREAD_BRIEFING,
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    threadId: t.id,
    interrupted: true,
  });
  state.lastInterruption = state.turn;
  log(state, 'court', i.text, t.about.find(Boolean));
  return true;
}

/** The text of an interruption that is waiting to break in this season, for the talk. */
export function interruptionDue(state: GameState): string | undefined {
  const i = state.interruption;
  if (!i || i.turn !== state.turn) return undefined;
  const t = state.threads?.find((x) => x.id === i.threadId);
  return t?.status === 'open' ? i.text : undefined;
}
