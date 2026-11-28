import type { GameState, LogEntry, LogKind } from './types.ts';

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const ATTENTION_PER_SEASON = 2;
export const BRIEFINGS_PER_SEASON = 2;
export const MAX_TURNS = 80;
export const WIN_POPULATION = 110;
export const TRIUMPH_GATHERING = 'gathering-of-clans';

export const seasonOf = (turn: number) => turn % 4;
export const yearOf = (turn: number) => Math.floor(turn / 4) + 1;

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
