import type { GameState } from './types.ts';

/** True when a parsed save is a version-3 game whose characters carry the load/fatigue, motivator, and talent fields. */
export function isCurrentSave(s: unknown): s is GameState {
  const g = s as GameState | null;
  if (g?.version !== 3 || !g.world || typeof g.world.here !== 'string') return false;
  if (!Array.isArray(g.characters)) return false;
  return g.characters.every(
    (c) =>
      Number.isFinite(c.load) &&
      Number.isFinite(c.fatigue) &&
      Number.isFinite(c.capacity) &&
      typeof c.burnout === 'boolean' &&
      Number.isFinite(c.idleSeasons) &&
      Number.isFinite(c.experience) &&
      typeof c.motivator === 'string' &&
      Array.isArray(c.talents) &&
      Array.isArray(c.perceived?.talents),
  );
}
