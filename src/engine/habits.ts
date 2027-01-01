import { getBriefing, HABIT_CLUES } from '../content/index.ts';
import { sameSeat } from './characters.ts';
import { clamp, Rng } from './rng.ts';
import type { Character, CouncilHabits, GameState, Pending, Resolution } from './types.ts';

export type HabitKey = keyof CouncilHabits;

const EMPTY_HABITS: CouncilHabits = {
  heeded: 0,
  overruled: 0,
  messengersPunished: 0,
  initiativePraised: 0,
};

const CANDOR_MIN = -30;
const CANDOR_MAX = 30;
const HABIT_STRONG_CANDOR = 12;

function ensureHabits(state: GameState): CouncilHabits {
  if (!state.habits) state.habits = { ...EMPTY_HABITS };
  return state.habits;
}

/** Read-only view of the council's habits toward the chief (zeros when absent). */
export function habitsOf(state: GameState): CouncilHabits {
  return state.habits ?? { ...EMPTY_HABITS };
}

/**
 * How freely the council speaks up, from -30 (cowed yes-men) to +30 (frank counsel).
 * Integer-only; derived from the hidden habit counters.
 */
export function candor(state: GameState): number {
  const h = habitsOf(state);
  const raw = 3 * h.heeded + 4 * h.initiativePraised - 3 * h.overruled - 5 * h.messengersPunished;
  return clamp(raw, CANDOR_MIN, CANDOR_MAX);
}

/** Update heeded/overruled when the chief's order on a matter with second opinions resolves. */
export function recordOrderHabit(
  state: GameState,
  pending: Pending,
  orderedOptionId: string,
): void {
  const counsel = (pending.opinions ?? []).filter((op) => op.kind !== 'agenda');
  if (counsel.length === 0) return;
  const h = ensureHabits(state);
  if (counsel.some((op) => op.optionId === orderedOptionId)) {
    h.heeded += 1;
  } else {
    h.overruled += 1;
  }
}

/** Rebuking an advisor who honestly reported a bad outcome teaches the council to hide trouble. */
export function recordRebukeHabit(state: GameState, advisor: Character): void {
  const recentHonestBad = state.resolutions.some(
    (r) =>
      r.delegateId === advisor.id && r.turn >= state.turn - 1 && r.outcome !== 'success' && !r.lied,
  );
  if (recentHonestBad) {
    ensureHabits(state).messengersPunished += 1;
  }
}

function isOutsideOffice(advisor: Character, r: Resolution): boolean {
  if (!advisor.office) return false;
  try {
    const b = getBriefing(r.briefingId);
    const opt = b.options.find((o) => o.id === r.executedOptionId);
    return opt !== undefined && !opt.delegates.some((d) => sameSeat(advisor.office, d));
  } catch {
    return false;
  }
}

/** Praising an advisor after a recent success involving initiative or out-of-office work. */
export function recordPraiseHabit(state: GameState, advisor: Character): void {
  const recentInitiative = state.resolutions.some(
    (r) =>
      r.delegateId === advisor.id &&
      r.turn >= state.turn - 1 &&
      r.outcome === 'success' &&
      (r.diverted || isOutsideOffice(advisor, r)),
  );
  if (recentInitiative) {
    ensureHabits(state).initiativePraised += 1;
  }
}

/** Decay every habit counter by a quarter (floored) at the winter census. */
export function decayHabits(state: GameState): void {
  if (!state.habits) return;
  state.habits.heeded = Math.floor((state.habits.heeded * 3) / 4);
  state.habits.overruled = Math.floor((state.habits.overruled * 3) / 4);
  state.habits.messengersPunished = Math.floor((state.habits.messengersPunished * 3) / 4);
  state.habits.initiativePraised = Math.floor((state.habits.initiativePraised * 3) / 4);
}

/** Returns the dominant habit key only when council candor has crossed a strong threshold. */
export function dominantHabit(state: GameState): HabitKey | undefined {
  const c = candor(state);
  if (Math.abs(c) < HABIT_STRONG_CANDOR) return undefined;
  const h = habitsOf(state);
  if (c <= -HABIT_STRONG_CANDOR) {
    return h.messengersPunished * 5 >= h.overruled * 3 ? 'messengersPunished' : 'overruled';
  }
  return h.initiativePraised * 4 >= h.heeded * 3 ? 'initiativePraised' : 'heeded';
}

/** Plain-words summary for the LLM director brief when a habit is strong; never states numbers. */
export function briefHabitLine(state: GameState): string | undefined {
  const key = dominantHabit(state);
  return key ? HABIT_CLUES.brief[key] : undefined;
}

/** Non-verbal demeanor line for a living advisor's dossier when candor is noticeably high or low. */
export function demeanorClue(state: GameState, characterId: string): string | undefined {
  const c = candor(state);
  if (Math.abs(c) < HABIT_STRONG_CANDOR) return undefined;
  const pool = c <= -HABIT_STRONG_CANDOR ? HABIT_CLUES.demeanour.low : HABIT_CLUES.demeanour.high;
  let charHash = 0;
  for (let i = 0; i < characterId.length; i++)
    charHash = (charHash * 31 + characterId.charCodeAt(i)) | 0;
  return Rng.fromSeed((state.seed ^ charHash) | 0).pick(pool);
}

/** At most one non-verbal fire-side sentence for the season summary when a habit is strong. */
export function fireClue(state: GameState): string | undefined {
  const key = dominantHabit(state);
  if (!key) return undefined;
  const pool = HABIT_CLUES.fire[key];
  return Rng.fromSeed((state.seed ^ Math.imul(state.turn + 1, 0x9e3779b1)) | 0).pick(pool);
}
