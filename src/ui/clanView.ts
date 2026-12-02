import { CLANS } from '../content/index.ts';
import type { GameState } from '../engine/types.ts';

/** A met clan as the chief believes it. Built from `clans.met` and `clans.believed` only. */
export interface ClanMark {
  id: string;
  name: string;
  placeId: string;
  lastHeard: number;
}

/** Met clans with a believed place the map also knows. */
export function metClanMarks(state: GameState): ClanMark[] {
  const marks: ClanMark[] = [];
  for (const id of state.clans.met) {
    const def = CLANS.find((c) => c.id === id);
    const b = state.clans.believed[id];
    if (!def || !b?.placeId || !state.world.believed[b.placeId]) continue;
    marks.push({ id, name: def.name, placeId: b.placeId, lastHeard: b.lastHeard });
  }
  return marks;
}

/** 0 this season, 1 within the last year, 2 older. */
export function clanAge(turn: number, lastHeard: number): 0 | 1 | 2 {
  const age = turn - lastHeard;
  return age <= 0 ? 0 : age <= 4 ? 1 : 2;
}

export function sizeWords(n: number | undefined): string {
  if (n === undefined) return 'size unknown';
  if (n < 10) return 'a handful of families';
  if (n < 25) return 'a small band';
  if (n < 50) return 'a sizeable band';
  return 'a great gathering';
}

export const REMEMBERED_WORDS: Record<string, string> = {
  gift: 'They took a gift',
  marriage: 'A marriage was made',
  raid: 'They were raided',
  insult: 'They were insulted',
  debt: 'A debt was left',
};
