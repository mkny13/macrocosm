// Ventures (#155): undertakings the chief invents in talk ("find the people across the river"),
// held by one advisor and judged one step per season. Ported from PR #57.

import { byId } from './characters.ts';
import { log } from './log.ts';
import { clamp, type Rng } from './rng.ts';
import type { GameState, JudgedAction, Venture } from './types.ts';

/** How far one season's verdict can move a venture, each way. */
export const VENTURE_STEP = 40;
/** How many ventures may run at once. */
export const VENTURES_ACTIVE = 3;
/** How many ventures (running or ended) the state keeps. */
export const VENTURES_KEPT = 12;

const clip = (s: unknown, n: number) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/** Starts a venture. Returns false (state untouched) when it must be refused. */
export function startVenture(
  state: GameState,
  a: { title: string; goal: string; holderId: string },
): boolean {
  const holder = byId(state, a.holderId);
  if (!holder?.alive) return false;
  const title = clip(a.title, 80);
  const goal = clip(a.goal, 240);
  if (!title || !goal) return false;
  const active = (state.ventures ?? []).filter((v) => v.status === 'active');
  if (active.length >= VENTURES_ACTIVE) return false;
  if (active.some((v) => v.title.toLowerCase() === title.toLowerCase())) return false;
  const v: Venture = {
    id: `v${state.nextId++}`,
    title,
    goal,
    holderId: holder.id,
    since: state.turn,
    progress: 0,
    status: 'active',
  };
  state.ventures = keep([...(state.ventures ?? []), v]);
  holder.load++;
  log(state, 'court', `${holder.name} takes up a venture of your own: ${title}.`, holder.id);
  return true;
}

/** Keeps every active venture and only the newest ended ones, up to VENTURES_KEPT in all. */
function keep(list: Venture[]): Venture[] {
  const room = Math.max(0, VENTURES_KEPT - list.filter((v) => v.status === 'active').length);
  const ended = list.filter((v) => v.status !== 'active').slice(-room);
  return list.filter((v) => v.status === 'active' || (room > 0 && ended.includes(v)));
}

/** Calls off an active venture. Returns false when there is none by that id. */
export function dropVenture(state: GameState, id: string): boolean {
  const v = state.ventures?.find((x) => x.id === id && x.status === 'active');
  if (!v) return false;
  v.status = 'dropped';
  v.ended = state.turn;
  release(state, v);
  log(state, 'court', `You let the venture drop: ${v.title}.`, v.holderId);
  return true;
}

/** The active venture a verdict steps, if the verdict may step it this season. */
export function steppable(state: GameState, a: JudgedAction): Venture | undefined {
  const v = state.ventures?.find((x) => x.id === a.ventureId && x.status === 'active');
  if (!v || v.holderId !== a.characterId) return undefined;
  if (state.log.some((e) => e.turn === state.turn && e.judged && e.venture === v.id))
    return undefined;
  return v;
}

/** Applies one season's judged step to a venture. */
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

function release(state: GameState, v: Venture): void {
  const holder = byId(state, v.holderId);
  if (holder) holder.load = Math.max(0, holder.load - 1);
}

function finishVenture(state: GameState, v: Venture, end: 'done' | 'failed'): void {
  v.status = end;
  v.ended = state.turn;
  if (end === 'done') v.progress = 100;
  release(state, v);
  log(
    state,
    'court',
    end === 'done' ? `The venture is done: ${v.title}.` : `The venture has failed: ${v.title}.`,
    v.holderId,
  );
}

/**
 * Ventures no verdict reached this season (no model, or the judge could not be reached) still
 * move: the holder works on alone, slowly, as skill allows, and never to completion. A dead
 * holder ends the venture. Draws from `rng` only when a venture is active, so games without
 * ventures replay exactly as before.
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
