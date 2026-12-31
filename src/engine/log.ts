import type { GameState, LogEntry, LogKind, Settlement } from './types.ts';

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const ATTENTION_PER_SEASON = 2;
export const BRIEFINGS_PER_SEASON = 2;
export const WIN_POPULATION = 110;
export const TRIUMPH_GATHERING = 'gathering-of-clans';

export const seasonOf = (turn: number) => turn % 4;
export const yearOf = (turn: number) => Math.floor(turn / 4) + 1;

/** The settled era's half-year beats (docs/decisions/2026-12-09-settled-era-state.md). */
export const BEATS = ['Sowing', 'Harvest'] as const;

/** What the calendar reads: a turn means a season in the tribal era and a half-year once settled. */
export type CalendarState = Pick<GameState, 'era' | 'turn' | 'yearOffset'> & {
  settlement?: Pick<Settlement, 'sinceTurn' | 'placeId'>;
};

/** Beats since settling, or null in the tribal era and before settling in a chiefdom. */
function beatsSettled(s: CalendarState): number | null {
  if (s.era !== 'chiefdom') return null;
  const since = s.settlement?.sinceTurn ?? 0;
  if (s.turn < since) return null;
  return s.turn - since;
}

/** The season (tribal) or beat (settled) this turn is, by name. */
export function beatName(s: CalendarState): string {
  const b = beatsSettled(s);
  return b === null ? SEASONS[seasonOf(s.turn)]! : BEATS[b % 2]!;
}

/** The year of this turn: four seasons a year on the road, two beats a year once settled. */
export function yearOfState(s: CalendarState): number {
  const offset = s.yearOffset ?? 0;
  const b = beatsSettled(s);
  if (b === null) return yearOf(s.turn) + offset;
  const since = s.settlement?.sinceTurn ?? 0;
  const first = yearOf(since) + (seasonOf(since) === 0 ? 0 : 1);
  return first + Math.floor(b / 2) + offset;
}

/** The year's last turn, when the count is taken: Winter on the road, Harvest once settled. */
export function isHarvestBeat(s: CalendarState): boolean {
  const b = beatsSettled(s);
  return b === null ? seasonOf(s.turn) === 3 : b % 2 === 1;
}

/** The seasons covered by this turn: one on the road, two per half-year beat when settled. */
export function seasonsOfState(s: CalendarState): readonly (0 | 1 | 2 | 3)[] {
  const b = beatsSettled(s);
  if (b === null) return [seasonOf(s.turn) as 0 | 1 | 2 | 3];
  return b % 2 === 0 ? [0, 1] : [2, 3];
}

/** "Sowing of year 5" (settled) or "Spring of year 1" (tribal), for `turn` (default `s.turn`). */
export function turnLabel(s: CalendarState, turn = s.turn): string {
  const at = turn === s.turn ? s : { ...s, turn };
  return `${beatName(at)} of year ${yearOfState(at)}`;
}

export function log(
  state: GameState,
  kind: LogKind,
  text: string,
  characterId?: string,
  targetCharacterId?: string,
): void {
  const entry: LogEntry = { turn: state.turn, kind, text };
  if (characterId) entry.characterId = characterId;
  if (targetCharacterId) entry.targetCharacterId = targetCharacterId;
  state.log.push(entry);
}
