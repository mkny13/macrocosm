// Season replay (#294): what the chief's own eyes saw change when a season turned.
// UI state only. Built from observe() output; no numbers ever reach a caption.

import type { AwayParty, Observed } from '../engine/index.ts';

/** How long the replay plays before the season summary, in ms. */
export const REPLAY_MS = 3000;

/** What the scene draws per category (kept in step with Scene.tsx). */
export const drawn = {
  tents: (o: Observed) => Math.min(24, Math.max(1, Math.ceil(o.population.draw * 0.6))),
  people: (o: Observed) => Math.min(30, o.population.draw),
  spears: (o: Observed) => Math.min(18, Math.ceil(o.warriors.draw / 2)),
  stores: (o: Observed) => Math.min(12, Math.ceil(o.food.draw / 3)),
};

export type Category = keyof typeof drawn;

export interface Change {
  /** Items present before and after for this category. */
  from: number;
  to: number;
}

export type ReplayDiff = Record<Category, Change>;

export function diffSeen(before: Observed, after: Observed): ReplayDiff {
  const out = {} as ReplayDiff;
  for (const k of Object.keys(drawn) as Category[])
    out[k] = { from: drawn[k](before), to: drawn[k](after) };
  return out;
}

type VisibleKey = Exclude<keyof Observed, 'away' | 'settlement'>;

const CAPTIONS: Record<VisibleKey, [up: string, down: string]> = {
  population: ['More fires than last season', 'Fewer fires than last season'],
  warriors: ['More spears than last season', 'Fewer spears than last season'],
  food: ['The baskets are fuller than last season', 'The baskets are emptier than last season'],
  cohesion: [
    'The camp sits closer than last season',
    'The camp sits further apart than last season',
  ],
};

/** One short caption per quantity whose band moved. Words only. */
export function captionsFor(before: Observed, after: Observed): string[] {
  const out: string[] = [];
  for (const k of Object.keys(CAPTIONS) as VisibleKey[]) {
    const a = before[k].band;
    const b = after[k].band;
    if (a !== b) out.push(CAPTIONS[k][b > a ? 0 : 1]);
  }
  return out;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
}

/** Figures behind the leader in a party. A picture of "some went", never a count of who did. */
export const PARTY_FIGURES = 4;

const partyKey = (p: AwayParty) => `${p.kind}:${p.leaderId}:${p.toPlaceId ?? ''}`;

/** Parties seen leaving before that are no longer away now: they come home in the replay. */
export function homecomings(before: Observed, after: Observed): AwayParty[] {
  const still = new Map<string, number>();
  for (const p of after.away) still.set(partyKey(p), (still.get(partyKey(p)) ?? 0) + 1);
  return before.away.filter((p) => {
    const n = still.get(partyKey(p)) ?? 0;
    if (n > 0) still.set(partyKey(p), n - 1);
    return n === 0;
  });
}

/**
 * Empty places in a returning party, from the drop in the observed band of warriors (war) or
 * people (everything else). Words in, figures out: never the exact loss.
 */
export function figuresLost(party: AwayParty, before: Observed, after: Observed): number {
  const key = party.kind === 'war' ? 'warriors' : 'population';
  const bandsDown = before[key].band - after[key].band;
  if (bandsDown <= 0) return 0;
  return Math.min(PARTY_FIGURES - 1, party.kind === 'war' ? bandsDown * 2 : bandsDown);
}
