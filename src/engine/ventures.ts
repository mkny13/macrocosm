import { byId } from './characters.ts';
import { log } from './log.ts';
import { clamp, type Rng } from './rng.ts';
import type { GameState, JudgedAction, Venture } from './types.ts';

/** Ventures: undertakings the chief invents in talk (D-044). */

export const VENTURE_STEP = 40;

export function stepVenture(state: GameState, v: Venture, a: JudgedAction): void {
  const step =
    typeof a.progress === 'number' && Number.isFinite(a.progress)
      ? clamp(Math.trunc(a.progress), -VENTURE_STEP, VENTURE_STEP)
      : 0;
  v.progress = clamp(v.progress + step, 0, 100);
  const end =
    a.ventureEnd === 'failed'
      ? 'failed'
      : a.ventureEnd === 'done' || v.progress >= 100
        ? 'done'
        : undefined;
  if (end) finishVenture(state, v, end);
}

function finishVenture(state: GameState, v: Venture, end: 'done' | 'failed'): void {
  v.status = end;
  v.ended = state.turn;
  if (end === 'done') v.progress = 100;
  const holder = byId(state, v.holderId);
  if (holder) holder.load = Math.max(0, holder.load - 1);
  log(
    state,
    'court',
    end === 'done' ? `The venture is done: ${v.title}.` : `The venture has failed: ${v.title}.`,
    v.holderId,
  );
}

/**
 * Ventures no verdict reached this season (no Claude, or the judge could not be reached) still
 * move: the holder works on alone, slowly, as skill allows. A dead holder ends the venture.
 */
export function tendVentures(state: GameState, rng: Rng): void {
  for (const v of state.ventures ?? []) {
    if (v.status !== 'active') continue;
    const holder = byId(state, v.holderId);
    if (!holder?.alive) {
      finishVenture(state, v, 'failed');
      continue;
    }
    if (state.log.some((e) => e.turn === state.turn && e.judged && e.venture === v.id)) continue;
    v.progress = clamp(
      v.progress + rng.int(1, 4) + Math.trunc(holder.traits.competence / 25),
      0,
      99,
    );
  }
}
