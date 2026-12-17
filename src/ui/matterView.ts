import { getBriefing, SETTLING_CONTENT } from '../content/index.ts';
import {
  type Character,
  fill,
  type GameState,
  type Pending,
  presenterOf,
  type Thread,
} from '../engine/index.ts';

// What a pending matter shows: its presenter and title. A thread come back (#178) has no content
// briefing behind it, so it is read from the thread and the model-written text (#179) instead.

export const threadOf = (state: GameState, p: Pending): Thread | undefined =>
  p.threadId ? state.threads?.find((t) => t.id === p.threadId) : undefined;

export function matterPresenter(state: GameState, p: Pending): Character | undefined {
  if (p.settling) {
    return (
      state.characters.find((c) => c.id === p.settling?.presenterId && c.alive) ??
      state.characters.find((c) => c.alive)
    );
  }
  if (!p.threadId) return presenterOf(state, getBriefing(p.briefingId));
  const alive = (id?: string) => state.characters.find((c) => c.id === id && c.alive);
  return (
    alive(p.threadText?.presenterId) ??
    (threadOf(state, p)?.about ?? []).map(alive).find(Boolean) ??
    state.characters.find((c) => c.alive)
  );
}

export function matterTitle(state: GameState, p: Pending): string {
  if (p.settling) return SETTLING_CONTENT.title;
  if (!p.threadId) return fill(getBriefing(p.briefingId).title, state, undefined, p.clanId);
  return threadOf(state, p)?.title ?? 'An old matter returns';
}
