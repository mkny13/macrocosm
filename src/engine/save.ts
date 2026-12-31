import { LEGACY_RIVAL_ID, motivatorSchema } from '../content/index.ts';
import { clanStreamSeed, initClans } from './clans.ts';
import { bandOf, NEAR_FIELDS_CAP, sight } from './observation.ts';
import { Rng } from './rng.ts';
import { gameStateSchema } from './saveSchema.ts';
import type { Character, GameState, Motivator, Office } from './types.ts';
import { initVoices } from './voices.ts';

export const SAVE_VERSION = 3 as const;

export type SaveMigration = (raw: unknown) => unknown;

const VALID_MOTIVATORS = new Set<string>(motivatorSchema.options);

const FALLBACK_TALENTS: Record<Office, Office> = {
  elder: 'warleader',
  warleader: 'huntmaster',
  huntmaster: 'speaker',
  speaker: 'elder',
  priest: 'champion',
  champion: 'steward',
  steward: 'envoy',
  envoy: 'priest',
};

interface RawCharacter extends Partial<Character> {
  agenda?: string;
}

/**
 * In-place v3 save upgrade step: backfills motivator, talents, perceived.talents,
 * and standing defaults for v3 saves created before those fields existed.
 */
function migrateV3Defaults(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (g?.version !== SAVE_VERSION || !g.world || typeof g.world.here !== 'string') return null;
  if (!Array.isArray(g.characters)) return null;

  const validBase = g.characters.every(
    (c): c is Character =>
      c !== null &&
      typeof c === 'object' &&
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

  if (!Array.isArray(g.standing)) {
    g.standing = [];
  }

  return g;
}

/**
 * Saves from before clans: draw them from a fresh stream of the seed (never `state.rng`), so the
 * same save always loads to the same clans. The rival's size follows `rivalStrength`.
 */
function migrateClans(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (!g || g.clans) return g;
  g.clans = initClans(Rng.fromSeed(clanStreamSeed(g.seed)), 'random');
  // These saves had a rival band: keep one (the lowest-feeling clan) so they play as before.
  const ids = Object.keys(g.clans.truth);
  const lowest = ids.reduce((a, b) =>
    g.clans.truth[b]!.feeling < g.clans.truth[a]!.feeling ? b : a,
  );
  g.clans.rivalId = lowest;
  const rival = g.clans.truth[lowest];
  if (rival && Number.isFinite(g.rivalStrength)) {
    rival.size = Math.max(1, Math.round(g.rivalStrength));
  }
  return g;
}

/**
 * Saves from before #253 have fixed clans and no `rivalId`: their rival is the Ash Clan (`ash`),
 * or, if somehow absent, the first clan by id. Nothing else about them changes.
 */
function migrateRival(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (!g?.clans || g.clans.rivalId) return g;
  // Guard against malformed clans or clans.truth (non-object, null, array)
  const clans = g.clans;
  if (
    typeof clans !== 'object' ||
    clans === null ||
    Array.isArray(clans) ||
    typeof clans.truth !== 'object' ||
    clans.truth === null ||
    Array.isArray(clans.truth)
  ) {
    return null;
  }
  // Only saves from before #253 (fixed clans, no drawn identity) lack a rival by accident; a
  // newer save without one is a raider-free game (#273) and stays so.
  if (Object.values(clans.truth).some((t) => t?.identity)) return g;
  const ids = Object.keys(clans.truth).sort();
  g.clans.rivalId = g.clans.truth[LEGACY_RIVAL_ID] ? LEGACY_RIVAL_ID : (ids[0] ?? '');
  return g;
}

/** Saves from before the voices of the people: all at rest. Deterministic, no Rng. */
function migrateVoices(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (!g || g.voices) return g;
  g.voices = initVoices();
  return g;
}

/** Saves from before advisor claims: none made yet. */
function migrateClaims(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (!g || g.claims) return g;
  g.claims = {};
  return g;
}

/** Saves from before the chief aged: a middle-aged chief in decent health, one reign from turn 0. No rng draw. */
function migrateChief(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (!g) return g;
  if (!g.chief) g.chief = { age: 34, health: 75, reignStart: 0 };
  if (!g.reigns) g.reigns = [{ name: g.leaderName, from: 0 }];
  return g;
}

/**
 * Journeys saved before #550 hold a scribe report with no near fields or buildings. Near fields are
 * the reported fields, capped at the settlement edge; no buildings until the next report arrives.
 */
function migrateScribeSettlement(raw: unknown): unknown {
  const g = raw as GameState | null;
  const seen = g?.journey?.scribeReport?.observed?.settlement;
  if (!g || !seen) return g;
  if (!seen.nearFields && seen.fields) {
    const edge = bandOf(g.seed, 'fields', NEAR_FIELDS_CAP);
    seen.nearFields = sight('fields', Math.min(seen.fields.band, edge));
  }
  seen.builds ??= [];
  seen.completed ??= [];
  return g;
}

export const MIGRATIONS: readonly SaveMigration[] = [
  migrateV3Defaults,
  migrateClans,
  migrateRival,
  migrateVoices,
  migrateClaims,
  migrateChief,
  migrateGameId,
  migrateScribeSettlement,
  migrateYearOffsetAndJourney,
];

function migrateYearOffsetAndJourney(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (!g) return g;
  if (typeof g.yearOffset !== 'number') {
    g.yearOffset = 0;
  }
  if (g.journey && (!g.settlement || g.era !== 'chiefdom')) {
    g.journey = undefined;
  }
  return g;
}

function migrateGameId(raw: unknown): unknown {
  const g = raw as GameState | null;
  if (!g) return g;
  if (typeof g.gameId !== 'number') {
    g.gameId = 0;
  }
  return g;
}

function preserveKeyOrder<T>(raw: unknown, parsed: T): T {
  if (Array.isArray(parsed) && Array.isArray(raw)) {
    return parsed.map((item, i) => preserveKeyOrder(raw[i], item)) as unknown as T;
  }
  if (
    parsed &&
    raw &&
    typeof parsed === 'object' &&
    typeof raw === 'object' &&
    !Array.isArray(parsed) &&
    !Array.isArray(raw)
  ) {
    const rawObj = raw as Record<string, unknown>;
    const parsedObj = parsed as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(rawObj)) {
      if (Object.hasOwn(parsedObj, key)) {
        out[key] = preserveKeyOrder(rawObj[key], parsedObj[key]);
      }
    }
    for (const key of Object.keys(parsedObj)) {
      if (!Object.hasOwn(out, key)) {
        out[key] = parsedObj[key];
      }
    }
    return out as T;
  }
  return parsed;
}

/**
 * Upgrades and validates a saved game state against the SAVE_VERSION contract and full schema.
 * Returns the validated state, or null if the save is not a valid version-3 game.
 */
export function upgradeSave(s: unknown): GameState | null {
  if (!s || typeof s !== 'object' || (s as { version?: unknown }).version !== SAVE_VERSION) {
    return null;
  }

  let current: unknown = s;
  for (const step of MIGRATIONS) {
    current = step(current);
    if (current === null) return null;
  }

  const parsed = gameStateSchema.safeParse(current);
  if (!parsed.success) return null;

  return preserveKeyOrder(current, parsed.data) as GameState;
}
