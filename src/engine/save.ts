import type { Character, GameState, Motivator, Office } from './types.ts';

const VALID_MOTIVATORS = new Set<string>([
  'duty',
  'kin',
  'faith',
  'craft',
  'recognition',
  'glory',
  'wealth',
  'power',
  'tradition',
]);

const FALLBACK_TALENTS: Record<Office, Office> = {
  elder: 'warleader',
  warleader: 'huntmaster',
  huntmaster: 'speaker',
  speaker: 'elder',
};

interface RawCharacter extends Partial<Character> {
  agenda?: string;
}

/**
 * Upgrades a version-3 game state if characters lack motivator or talent fields
 * (e.g. saves created before motivators and hidden talents existed).
 * Returns the upgraded state, or null if the save is not a valid version-3 game.
 */
export function upgradeSave(s: unknown): GameState | null {
  const g = s as GameState | null;
  if (g?.version !== 3 || !g.world || typeof g.world.here !== 'string') return null;
  if (!Array.isArray(g.characters)) return null;

  const validBase = g.characters.every(
    (c) =>
      Number.isFinite(c.load) &&
      Number.isFinite(c.fatigue) &&
      Number.isFinite(c.capacity) &&
      typeof c.burnout === 'boolean' &&
      Number.isFinite(c.idleSeasons) &&
      Number.isFinite(c.experience),
  );
  if (!validBase) return null;

  for (const c of g.characters as unknown as RawCharacter[]) {
    if (typeof c.motivator !== 'string' || !VALID_MOTIVATORS.has(c.motivator)) {
      c.motivator =
        typeof c.agenda === 'string' && VALID_MOTIVATORS.has(c.agenda)
          ? (c.agenda as Motivator)
          : 'duty';
    }
    if (!Array.isArray(c.talents) || c.talents.length === 0) {
      c.talents = [FALLBACK_TALENTS[c.office as Office] ?? 'elder'];
    }
    if (!Array.isArray(c.quirks) || c.quirks.length === 0) {
      c.quirks = ['cautious'];
    }
    if (!Array.isArray(c.memories)) {
      c.memories = [];
    }
    const traits = c.traits ?? {
      competence: 50,
      loyalty: 50,
      ambition: 50,
      honesty: 50,
    };
    if (!c.perceived || typeof c.perceived !== 'object') {
      c.perceived = { ...traits, talents: [], quirks: [...c.quirks] };
    } else {
      if (!Array.isArray(c.perceived.talents)) {
        c.perceived.talents = [];
      }
      if (!Array.isArray(c.perceived.quirks)) {
        c.perceived.quirks = [...c.quirks];
      }
    }
  }

  return g;
}

/** True when a parsed save is a version-3 game whose characters carry the load/fatigue, motivator, and talent fields. */
export function isCurrentSave(s: unknown): s is GameState {
  return upgradeSave(s) !== null;
}
