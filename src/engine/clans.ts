import { CLAN_POOLS, CLAN_SLOT_IDS, LEGACY_CLANS } from '../content/index.ts';
import type { ClanFit } from '../content/schema.ts';
import {
  ALL_OFFICES,
  assignRivals,
  byId,
  createCharacter,
  hasOffice,
  living,
  OFFICE_TITLE,
  officeForEra,
  rollImpressions,
  rollQuirks,
} from './characters.ts';
import { createMemory, MAX_MEMORIES_PER_CHARACTER } from './debts.ts';
import { createAppointmentPending } from './lifecycle.ts';
import { log, seasonsOfState } from './log.ts';
import { getNeighbors } from './places.ts';
import { applyResources } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { capitalize } from './text.ts';
import type {
  Candidate,
  Character,
  ClanBelief,
  ClanIdentity,
  ClanMemory,
  ClanMemoryKind,
  ClanReportFacts,
  ClanSetting,
  ClanState,
  ClanTemperament,
  ClanTruth,
  Effects,
  GameState,
  Memory,
  MemoryKind,
  Motivator,
  NeighbourDoctrine,
  Traits,
  TribalOffice,
} from './types.ts';

export const CLAN_FEELING_MIN = -100;
export const CLAN_FEELING_MAX = 100;
export const CLAN_SIZE_MIN = 1;
export const CLAN_SIZE_MAX = 100;
const CLAN_MEMORY_CAP = 12;

/** Clans draw from their own stream so the main `state.rng` order is untouched. */
export function clanStreamSeed(seed: number): number {
  return (seed ^ 0x636c616e) | 0;
}

/** The stream used by `moveClans` for one season; a pure function of seed and turn. */
export function clanSeasonRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((clanStreamSeed(seed) ^ Math.imul(turn + 1, 0x9e3779b1)) | 0);
}

/** #239: the stream for who drifts to the Ash Clan after a refusal, one season at a time. */
export function refusedClanRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((clanStreamSeed(seed) ^ 0x6a6f696e ^ Math.imul(turn + 1, 0x9e3779b1)) | 0);
}

/** Starting feeling by temperament: hot-headed lowest, generous highest; a small roll on top. */
const TEMPERAMENT_FEELING: Record<ClanTemperament, number> = {
  'hot-headed': -12,
  proud: -6,
  grasping: -2,
  wary: 2,
  generous: 10,
};

/** Temperaments whose lowest-feeling clan can start as the raider (#273). */
const RAIDER_TEMPERAMENTS: readonly ClanTemperament[] = ['hot-headed', 'grasping', 'proud'];
/** Percent chance the drawn clan, if of a raiding temperament, raids from the start. */
export const START_RAIDER_PCT = 75;
/** A clan whose true feeling is at or below this turns raider (#273). */
export const HOSTILE_FEELING = -40;
/** A raider whose true feeling climbs above this stops raiding: well past the hostile line. */
export const RECOVER_FEELING = 20;
/** Percent chance per season that an eligible clan turns raider, so it is not instant. */
export const TURN_RAIDER_PCT = 50;

/** #239: a clan must feel at least this well-disposed to ask to join the band. */
export const JOIN_REQUEST_MIN_FEELING = 40;
/** #239: no join request may fire in the first two seasons (turns 0 and 1). */
export const JOIN_REQUEST_FIRST_SEASONS = 2;
/** #239: a clan that refused will not ask again until this many seasons have passed. */
export const REFUSAL_AGE_SEASONS = 8;
/** #239: per-season chance a recently-refused clan drifts to the Ash Clan instead. */
export const REFUSAL_DRIFT_PCT = 33;
/** #239: how far back a raid or refusal memory counts as "recent". */
export const RECENT_MEMORY_SEASONS = 4;
/** #239: one-off food cost per person who joins (this season only). */
export const JOIN_FOOD_PER_PERSON = 1;
/** #239: share of the clan's size that arrives as warriors. */
export const JOIN_WARRIOR_PCT = 30;
/** #239: a clan cannot add more people than the band already has (cap relative to population). */
export const JOIN_POPULATION_CAP_PCT = 100;
/** #239: feeling a refused clan drops (applied as a refusal memory weight). */
export const REFUSAL_FEELING_WEIGHT = 8;
/** #239: feeling a joined clan records (a join memory weight; moot once they are part of us). */
export const JOIN_FEELING_WEIGHT = 5;

/** #240: minimum true feeling for a met clan to count as warm for the Gathering of Clans. */
export const GATHERING_WARM_FEELING = 20;
/** #240: minimum number of warm, kin, or joined met clans needed for the Gathering of Clans. */
export const GATHERING_MIN_GUESTS = 2;

/** #387: guest threshold capped by the number of clans in the game (1 in a 1-clan game, 2 otherwise). */
export function gatheringMinGuests(state: GameState): number {
  return Math.min(GATHERING_MIN_GUESTS, Object.keys(state.clans.truth).length);
}

/** #240: met clans that are warm, kin (marriage memory), or joined. Engine-side truth only. */
export function gatheringGuests(state: GameState): string[] {
  return Object.keys(state.clans.truth)
    .sort()
    .filter((id) => {
      if (!state.clans.met.includes(id)) return false;
      const t = state.clans.truth[id];
      if (!t || t.status === 'gone') return false;
      return (
        t.status === 'joined' ||
        t.feeling >= GATHERING_WARM_FEELING ||
        t.memories.some((m) => m.kind === 'marriage')
      );
    });
}

/** #240: met free clans holding a grudge that may come to make trouble at the Gathering. */
export function gatheringGrudges(state: GameState): string[] {
  const guests = new Set(gatheringGuests(state));
  return Object.keys(state.clans.truth)
    .sort()
    .filter((id) => {
      if (guests.has(id) || !state.clans.met.includes(id)) return false;
      const t = state.clans.truth[id];
      if (!t || t.status === 'gone' || t.status === 'joined') return false;
      return (
        t.feeling <= -20 ||
        id === state.clans.rivalId ||
        (t.feeling < 0 &&
          t.memories.some((m) => m.kind === 'insult' || m.kind === 'raid' || m.kind === 'refusal'))
      );
    });
}

/** #240: total positive goodwill among Gathering guests. */
export function gatheringGoodwill(state: GameState): number {
  return gatheringGuests(state).reduce(
    (sum, id) => sum + Math.max(0, state.clans.truth[id]?.feeling ?? 0),
    0,
  );
}

/** #240: hosting success bonus from total guest goodwill (integer, capped at 30). */
export function gatheringSuccessBonus(state: GameState): number {
  return Math.min(30, Math.floor(gatheringGoodwill(state) / 5));
}

/** #240: formats a list of clan ids into prose ("the A and the B"). */
export function formatClanList(state: GameState, ids: string[]): string {
  const names = ids.map((id) => clanName(state, id));
  if (names.length === 0) return 'the neighbouring clans';
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

/** #240: scales Gathering population gain by guest count and adds trouble for grudge-holding clans. */
export function gatheringEffects(state: GameState, fx: Effects): Effects {
  const guests = gatheringGuests(state);
  const grudges = gatheringGrudges(state);
  const resources = { ...(fx.resources ?? {}) };
  if (resources.population !== undefined && resources.population > 0) {
    resources.population = Math.floor((resources.population * Math.max(2, guests.length)) / 2);
  }
  if (grudges.length > 0) {
    resources.cohesion = (resources.cohesion ?? 0) - 3 * grudges.length;
  }
  return {
    ...fx,
    resources,
    ...(grudges.length > 0 ? { rivalStrength: (fx.rivalStrength ?? 0) + 3 * grudges.length } : {}),
  };
}

/** Whether a clan is raiding the band right now. At most one clan ever is. */
export function hasRaider(state: GameState): boolean {
  const id = state.clans?.rivalId;
  return id !== undefined && state.clans.truth[id] !== undefined;
}

/** Moves the raider's strength; with no raider there is nothing to move (stays 0). */
export function addRivalStrength(state: GameState, delta: number | undefined): void {
  if (hasRaider(state)) state.rivalStrength = clamp(state.rivalStrength + (delta ?? 0), 0, 999);
}

/** A briefing condition on the raider: whether one exists, and how strong it is. */
export function raiderMatches(
  state: GameState,
  w: { hasRaider?: boolean; rivalAbove?: number },
): boolean {
  if (w.hasRaider !== undefined && hasRaider(state) !== w.hasRaider) return false;
  return w.rivalAbove === undefined || state.rivalStrength > w.rivalAbove;
}

/** Takes one item out of `pool` (mutating it), so a game never repeats a name or chief. */
function drawOut<T>(rng: Rng, pool: T[]): T {
  return pool.splice(rng.int(0, pool.length - 1), 1)[0] as T;
}

/**
 * Draws the neighbouring clans for a new game: slot ids `clan-1`..`clan-N`, each with a name,
 * chief, temperament, motivator, needs and range from the content pools (no repeated name or
 * chief). The clan with the lowest starting feeling (ties by `rng`) is drawn as the raider, but it
 * raids from the start only if it is hot-headed or grasping and `START_RAIDER_PCT` comes up;
 * otherwise the game starts raider-free (#273). Never more than one.
 */
export function initClans(rng: Rng, setting: ClanSetting = 'random'): ClanState {
  const count = Math.min(setting === 'random' ? rng.int(1, 4) : setting, CLAN_SLOT_IDS.length);
  const names = [...CLAN_POOLS.names];
  const chiefs = [...CLAN_POOLS.chiefs];
  const truth: Record<string, ClanTruth> = {};
  for (const id of CLAN_SLOT_IDS.slice(0, count)) {
    const temperament = rng.pick(CLAN_POOLS.temperaments);
    const needs = [...CLAN_POOLS.needs];
    const first = drawOut(rng, needs);
    const identity: ClanIdentity = {
      name: drawOut(rng, names),
      chief: { name: drawOut(rng, chiefs), motivator: rng.pick(CLAN_POOLS.motivators) },
      temperament,
      needs: rng.chance(50) ? [first, drawOut(rng, needs)] : [first],
      range: [...rng.pick(CLAN_POOLS.ranges)],
    };
    truth[id] = {
      identity,
      placeId: rng.pick(identity.range),
      size: 12 + rng.int(0, 10),
      feeling: TEMPERAMENT_FEELING[temperament] + rng.int(-2, 2),
      memories: [],
    };
  }
  const ids = Object.keys(truth);
  const lowest = Math.min(...ids.map((id) => truth[id]!.feeling));
  const rivals = ids.filter((id) => truth[id]!.feeling === lowest);
  const drawn = rivals.length > 1 ? rng.pick(rivals) : (rivals[0] as string);
  const fit = RAIDER_TEMPERAMENTS.includes(truth[drawn]!.identity!.temperament);
  const raids = fit && rng.chance(START_RAIDER_PCT);
  return { setting, truth, ...(raids ? { rivalId: drawn } : {}), believed: {}, met: [] };
}

/** Who a clan is: drawn identity, or the fixed legacy clan in saves from before #253. */
export function clanIdentity(state: GameState, id: string): ClanIdentity | undefined {
  const drawn = state.clans.truth[id]?.identity;
  if (drawn) return drawn;
  const def = LEGACY_CLANS.find((c) => c.id === id);
  if (!def) return undefined;
  return {
    name: def.name,
    chief: def.chief,
    temperament: def.temperament,
    needs: def.needs,
    range: def.range,
  };
}

/** A clan's name as the player knows it ("the Heron Folk"), or the id if it is unknown. */
export function clanName(state: GameState, id: string): string {
  return clanIdentity(state, id)?.name ?? id;
}

/**
 * How text names the rival after "the": the clan's name once met, else "raiders". Saves from
 * before #253 always name their Ash Clan, as they always did.
 */
export function rivalName(state: GameState): string {
  const id = state.clans?.rivalId;
  const t = id ? state.clans.truth[id] : undefined;
  if (!id || !t) return 'raiders';
  if (t.identity && !state.clans.met.includes(id)) return 'raiders';
  return clanName(state, id).replace(/^the /i, '');
}

/** Percent weight of each doctrine (#236). Even odds; change here and in the decision file. */
export const DOCTRINE_WEIGHTS: Record<NeighbourDoctrine, number> = { generosity: 50, strength: 50 };

/** Rolls the hidden neighbour doctrine from the clan stream, so `state.rng` is untouched. */
export function rollDoctrine(rng: Rng): NeighbourDoctrine {
  const total = DOCTRINE_WEIGHTS.generosity + DOCTRINE_WEIGHTS.strength;
  return rng.int(1, total) <= DOCTRINE_WEIGHTS.generosity ? 'generosity' : 'strength';
}

/**
 * Percent by which the doctrine scales how far a memory moves a clan's feeling: the clans that
 * prize generosity warm to gifts (+50%) and shrug at shows of strength (-25%); the clans that
 * respect strength are the mirror. No doctrine (an old save) means no scaling.
 */
export function doctrineScalePct(state: GameState, kind: ClanMemoryKind): number {
  const d = state.neighbourDoctrine;
  if (!d) return 100;
  const strong = kind === 'insult' || kind === 'raid';
  if (kind !== 'gift' && !strong) return 100;
  const likes = (d === 'generosity') === (kind === 'gift');
  return likes ? 150 : 75;
}

/** Seasonal game at a place: base plus this season's modifier. */
function seasonGame(state: GameState, placeId: string, season: 0 | 1 | 2 | 3): number {
  const p = state.world.places[placeId];
  if (!p) return 0;
  return Math.max(0, p.traits.game + (p.seasonalModifiers?.[season]?.game ?? 0));
}

/**
 * Once per season: clans drift between places in their range, preferring places with game.
 * Integers and `rng` only. The rival clan's size mirrors `state.rivalStrength`, never the reverse.
 */
export function moveClans(state: GameState, rng: Rng): void {
  const seasons = seasonsOfState(state);
  for (const id of Object.keys(state.clans.truth).sort()) {
    const t = state.clans.truth[id];
    if (!t) continue;
    // A joined clan lives with the band now; a gone clan is removed from play. Neither roams.
    if (t.status === 'joined' || t.status === 'gone') continue;
    const range = clanIdentity(state, id)?.range;
    if (!t || !range) continue;
    const options = range.map((placeId) => {
      let gameSum = 0;
      for (const s of seasons) gameSum += seasonGame(state, placeId, s);
      return {
        item: placeId,
        weight: 10 + Math.floor(gameSum / seasons.length) + (placeId === t.placeId ? 40 : 0),
      };
    });
    t.placeId = rng.weighted(options) ?? t.placeId;
    if (id === state.clans.rivalId) {
      t.size = clamp(state.rivalStrength, CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    } else {
      t.size = clamp(t.size + rng.int(-1, 1), CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    }
    t.feeling = clamp(t.feeling + rng.int(-1, 1), CLAN_FEELING_MIN, CLAN_FEELING_MAX);
  }
}

/** The stream for who turns raider or stands down in one season; apart from every other stream. */
export function raiderRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((clanStreamSeed(seed) ^ 0x72616964 ^ Math.imul(turn + 1, 0xc2b2ae35)) | 0);
}

/** A clan that is hungry and already sour: its place has thin game and it needs game. */
function isStarving(state: GameState, id: string, t: ClanTruth): boolean {
  if (t.feeling >= -15) return false;
  if (!clanIdentity(state, id)?.needs.includes('game')) return false;
  return seasonsOfState(state).some((s) => seasonGame(state, t.placeId, s) <= 35);
}

/**
 * Once per season (#273): with no raider, a clan whose true feeling is at or below
 * `HOSTILE_FEELING`, or that is starving, may turn raider (`TURN_RAIDER_PCT`); the lowest feeling
 * goes first. A raider whose true feeling has climbed above `RECOVER_FEELING` stands down. The
 * gap between the two lines keeps it from flip-flopping. The log speaks only in believed terms:
 * who saw it, and the clan's name once met, never its feeling. Draws only from `rng`.
 */
/** True when the raider's true feeling is already past `RECOVER_FEELING` (or the clan is gone): it is standing down. */
export function raiderRecovered(state: GameState): boolean {
  const id = state.clans.rivalId;
  if (!id) return false;
  const t = state.clans.truth[id];
  return !t || t.feeling > RECOVER_FEELING;
}

export function raiderStep(state: GameState, rng: Rng): void {
  const ids = Object.keys(state.clans.truth).sort();
  const raiderId = state.clans.rivalId;
  if (raiderId) {
    const t = state.clans.truth[raiderId];
    if (raiderRecovered(state)) {
      if (t) log(state, 'season', `The ${rivalName(state)} have gone quiet. No smoke, no spears.`);
      delete state.clans.rivalId;
      state.rivalStrength = 0;
    }
    return;
  }
  const candidates = ids.filter((id) => {
    const t = state.clans.truth[id]!;
    if (t.status === 'joined' || t.status === 'gone') return false;
    if (t.brokenUntil !== undefined && state.turn < t.brokenUntil) return false;
    return t.feeling <= HOSTILE_FEELING || isStarving(state, id, t);
  });
  if (!candidates.length) return;
  const lowest = Math.min(...candidates.map((id) => state.clans.truth[id]!.feeling));
  const pool = candidates.filter((id) => state.clans.truth[id]!.feeling === lowest);
  const id = pool.length > 1 ? rng.pick(pool) : (pool[0] as string);
  if (!rng.chance(TURN_RAIDER_PCT)) return;
  const t = state.clans.truth[id]!;
  state.clans.rivalId = id;
  state.rivalStrength = clamp(t.size, CLAN_SIZE_MIN, CLAN_SIZE_MAX);
  const seer = whoSaw(state);
  const who = seer ? `${seer.name} says` : 'Word comes that';
  log(
    state,
    'season',
    `${who} the ${rivalName(state)} are painting their faces and sharpening spears along the border.`,
    seer?.id,
  );
}

const FEELING_WORDS: readonly [number, string][] = [
  [-60, 'hostile'],
  [-20, 'cold'],
  [20, 'wary'],
  [60, 'warm'],
  [101, 'devoted'],
];

/** A hidden feeling in words. */
export function clanFeelingWords(n: number): string {
  for (const [limit, word] of FEELING_WORDS) if (n < limit) return word;
  return 'devoted';
}

const MEMORY_FEELING: Record<ClanMemoryKind, number> = {
  gift: 1,
  debt: 0,
  insult: -1,
  raid: -1,
  marriage: 1,
  join: 1,
  refusal: -1,
};

/** Appends what the chief was told (or did) to a met clan's dossier, capped at CLAN_MEMORY_CAP. */
function appendClanDossier(state: GameState, clanId: string, kind: ClanMemoryKind | null): void {
  const b = state.clans.believed[clanId];
  if (b && kind && state.clans.met.includes(clanId)) {
    b.remembered = [...(b.remembered ?? []), { kind, turn: state.turn }].slice(-CLAN_MEMORY_CAP);
  }
}

/** Remembers a gift, debt, insult, raid or marriage; the clan's feeling moves with its weight. */
export function recordClanMemory(
  state: GameState,
  clanId: string,
  kind: ClanMemoryKind,
  summary: string,
  weight = 5,
  feelingPct = 100,
  /** What the chief was told happened: a kind, or null when he was told nothing of it. */
  told?: ClanMemoryKind | null,
): void {
  const t = state.clans.truth[clanId];
  if (!t) return;
  const w = clamp(weight, -20, 20);
  const memory: ClanMemory = {
    id: `${clanId}-${state.turn}-${t.memories.length}`,
    kind,
    summary,
    turn: state.turn,
    weight: w,
  };
  t.memories = [...t.memories, memory].slice(-CLAN_MEMORY_CAP);
  // What the band itself did or was told, for the dossier; only for a clan already met.
  appendClanDossier(state, clanId, told === undefined ? kind : told);
  // The memory keeps its weight; only how far it moves the feeling is scaled (the doctrine).
  const move = Math.trunc((MEMORY_FEELING[kind] * w * feelingPct) / 100);
  t.feeling = clamp(t.feeling + move, CLAN_FEELING_MIN, CLAN_FEELING_MAX);
}

/** The stream for who-saw-what reports in one season; apart from `moveClans` and `state.rng`. */
export function clanReportRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((clanStreamSeed(seed) ^ 0x72657074 ^ Math.imul(turn + 1, 0x85ebca6b)) | 0);
}

const MOOD_ORDER = ['hostile', 'cold', 'wary', 'warm', 'devoted'];
/** Speakers with these motivators want a friendly clan to be a bigger friend than it is. */
const WANTS_ALLIANCE = new Set(['kin', 'power', 'wealth']);

export const nearBand = (state: GameState, placeId: string): boolean =>
  placeId === state.world.here || getNeighbors(state.world.here).includes(placeId);

/**
 * Whether a met clan fits a situation. Reads only what the chief believes (the speaker's word)
 * and what the band itself did (gifts, debts, marriages): never `truth.feeling` or `truth.placeId`.
 */
export function clanFits(state: GameState, clanId: string, fit: ClanFit): boolean {
  if (!state.clans.met.includes(clanId)) return false;
  const t = state.clans.truth[clanId];
  if (!t) return false;
  // Joined clans are part of the band and gone clans are gone: neither is a neighbour situation.
  if (t.status === 'joined' || t.status === 'gone') return false;
  const b = state.clans.believed[clanId];
  const has = (kind: ClanMemoryKind) => t.memories.some((m) => m.kind === kind);
  switch (fit) {
    case 'near':
      return b?.placeId !== undefined && nearBand(state, b.placeId);
    case 'angry':
      return b?.mood === 'hostile' || b?.mood === 'cold';
    case 'warm':
      return b?.mood === 'warm' || b?.mood === 'devoted';
    case 'owes':
      return has('gift');
    case 'you-owe':
      return has('debt');
    case 'kin':
      return has('marriage');
    case 'hungry': {
      const def = clanIdentity(state, clanId);
      if (!def?.needs.some((n) => n === 'game' || n === 'water')) return false;
      const game = b?.placeId ? state.world.believed[b.placeId]?.traits.game : undefined;
      return seasonsOfState(state).includes(3) || (game !== undefined && game < 45);
    }
  }
}

/** Ids of met clans that fit, sorted. */
export function fittingClans(state: GameState, fit: ClanFit): string[] {
  return Object.keys(state.clans.truth)
    .sort()
    .filter((id) => clanFits(state, id, fit));
}

const factsOf = (t: ClanTruth): ClanReportFacts => ({
  mood: clanFeelingWords(t.feeling),
  size: t.size,
  placeId: t.placeId,
});

/**
 * What `teller` says of a clan. Same odds as the raid report in `threats()`: a lie comes from
 * `100 - honesty` and fear. An angry clan is softened, a friendly one inflated if the teller wants
 * the alliance, otherwise the teller misses that the clan moved.
 */
function tellOf(
  rng: Rng,
  truth: ClanTruth,
  teller: Character,
  prior: ClanBelief | undefined,
): { told: ClanReportFacts; lied: boolean } {
  const real = factsOf(truth);
  const told = { ...real };
  const chance = Math.floor(((100 - teller.traits.honesty) * 6) / 10 + teller.fear / 3);
  if (rng.chance(chance)) {
    if (truth.feeling < -20) {
      told.mood = MOOD_ORDER[Math.min(MOOD_ORDER.indexOf(real.mood) + 1, MOOD_ORDER.length - 1)]!;
    } else if (truth.feeling >= 20 && WANTS_ALLIANCE.has(teller.motivator)) {
      told.size = clamp(Math.floor((real.size * 3) / 2) + 2, CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    } else if (prior?.placeId && prior.placeId !== real.placeId) {
      told.placeId = prior.placeId;
    } else {
      told.size = clamp(Math.floor(real.size / 2), CLAN_SIZE_MIN, CLAN_SIZE_MAX);
    }
  }
  const lied = told.mood !== real.mood || told.size !== real.size || told.placeId !== real.placeId;
  return { told, lied };
}

function hear(
  state: GameState,
  rng: Rng,
  clanId: string,
  teller: Character,
): { told: ClanReportFacts; lied: boolean } {
  const truth = state.clans.truth[clanId]!;
  const prior = state.clans.believed[clanId];
  const out = tellOf(rng, truth, teller, prior);
  state.clans.believed[clanId] = {
    placeId: out.told.placeId,
    sizeGuess: out.told.size,
    mood: out.told.mood,
    lastHeard: state.turn,
    reporterId: teller.id,
    ...(prior?.remembered ? { remembered: prior.remembered } : {}),
  };
  if (out.lied) {
    // Same shape as the raid entry, so the game-over screen and the census can show the trail.
    state.resolutions.push({
      turn: state.turn,
      instanceId: `clanrep${state.turn}-${clanId}`,
      briefingId: `clan-report:${clanId}`,
      orderedOptionId: 'report',
      executedOptionId: 'report',
      delegateId: teller.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
      clanReport: { clanId, truth: factsOf(truth), told: out.told },
    });
  }
  return out;
}

/** Who saw the strangers first: a scout sent this season, else the march leader, else a hunter. */
function whoSaw(state: GameState): Character | undefined {
  const scouted = state.resolutions.find(
    (r) => r.turn === state.turn && r.executedOptionId.startsWith('scout:'),
  );
  const scout = scouted ? byId(state, scouted.delegateId) : undefined;
  if (scout?.alive) return scout;
  const leader = byId(state, state.world.travel?.leaderId ?? '');
  if (leader?.alive) return leader;
  return living(state).find((c) => hasOffice(c, 'huntmaster')) ?? living(state)[0];
}

/**
 * Once per season: the band meets any clan at or next to its place (the first sighting comes
 * through whoever saw them), then the speaker, if alive, refreshes what the chief believes of
 * every met clan nearby. With no speaker, beliefs go stale. Draws only from `rng`, never `state.rng`.
 */
export function clanContactStep(state: GameState, rng: Rng): void {
  if (state.world.travel) return;
  const ids = Object.keys(state.clans.truth).sort();
  for (const id of ids) {
    const t = state.clans.truth[id]!;
    if (
      state.clans.met.includes(id) ||
      !nearBand(state, t.placeId) ||
      t.status === 'gone' ||
      t.status === 'joined'
    )
      continue;
    const def = clanIdentity(state, id);
    const seer = whoSaw(state);
    if (!def || !seer) continue;
    state.clans.met = [...state.clans.met, id];
    if (!state.flags.includes('stranger-contact')) state.flags.push('stranger-contact');
    hear(state, rng, id, seer);
    log(
      state,
      'season',
      `Strangers stand at the edge of the firelight. ${seer.name} says they are ${def.name}, and their chief is ${def.chief.name}.`,
      seer.id,
    );
  }
  const speaker = living(state).find((c) => hasOffice(c, 'speaker'));
  if (!speaker) return;
  for (const id of ids) {
    const t = state.clans.truth[id]!;
    if (
      !state.clans.met.includes(id) ||
      !nearBand(state, t.placeId) ||
      t.status === 'gone' ||
      t.status === 'joined'
    )
      continue;
    if (state.clans.believed[id]?.lastHeard === state.turn) continue;
    hear(state, rng, id, speaker);
  }
}

const CLAN_MEMORY_TEXT: Record<ClanMemoryKind, string> = {
  gift: 'Word came with gifts from',
  debt: 'They are owed by',
  insult: 'A harsh word came from',
  raid: 'They were raided by',
  marriage: 'Talk of marriage came from',
  join: 'They have joined our band',
  refusal: 'They asked to join and we turned them away',
};

/**
 * Lands a delegate's word on a clan's true feeling and memories, scaled by the hidden doctrine.
 * A weight of 0 does nothing.
 */
export function applyClanEffect(
  state: GameState,
  clanId: string,
  fx: Effects['clan'] | undefined,
  /** False for a spoken parley verdict, which the judge already capped: no doctrine scaling. */
  doctrineScaled = true,
  /** The effect the chief was told of when a delegate lied; null if it carried no clan effect. */
  told?: Effects['clan'] | null,
): void {
  if (!state.clans.truth[clanId]) return;
  const toldKind = told === undefined ? undefined : (told?.kind ?? null);
  // The true effect is absent (or carries no weight) but the chief was told of a clan effect:
  // a lie about a clan effect. Record only what he was told, for the dossier; nothing to
  // truth.memories or truth.feeling.
  if ((!fx || fx.weight === 0) && toldKind) {
    appendClanDossier(state, clanId, toldKind);
    return;
  }
  if (!fx || fx.weight === 0) return;
  recordClanMemory(
    state,
    clanId,
    fx.kind,
    `${CLAN_MEMORY_TEXT[fx.kind]} ${state.tribeName}.`,
    fx.weight,
    doctrineScaled ? doctrineScalePct(state, fx.kind) : 100,
    toldKind,
  );
}

/** #239: Map a clan memory kind to an advisor memory kind for copying into the newcomer chief. */
function clanMemoryToCharacterKind(kind: ClanMemoryKind): MemoryKind {
  switch (kind) {
    case 'gift':
      return 'praised';
    case 'raid':
      return 'betrayed';
    case 'insult':
      return 'rebuked';
    case 'marriage':
    case 'join':
      return 'promised';
    case 'debt':
    case 'refusal':
      return 'rebuked';
  }
}

/** #239: A short, clan-neutral summary of one of the clan's own past memories. */
function clanMemorySummary(m: ClanMemory): string {
  switch (m.kind) {
    case 'gift':
      return 'They shared what they had with us when times were thin.';
    case 'raid':
      return 'Raiders struck their camp and kin were lost.';
    case 'insult':
      return 'Hard words passed between our fires.';
    case 'marriage':
      return 'A marriage was once promised between our people.';
    case 'debt':
      return 'A debt stood unpaid between our fires.';
    case 'join':
      return 'They asked to join our band.';
    case 'refusal':
      return 'We turned them away once before.';
  }
}

/** #239: Traits for a newcomer chief: real competence, but a divided heart. */
function newcomerTraits(rng: Rng): Traits {
  return {
    competence: rng.int(45, 85),
    loyalty: rng.int(30, 70),
    ambition: rng.int(35, 80),
    honesty: rng.int(30, 80),
  };
}

/** #239: Whether a free clan is hungry enough to consider joining (needs unmet, place thin, or winter). */
function clanIsHungry(
  state: GameState,
  def: ClanIdentity,
  t: ClanTruth,
  seasons: readonly (0 | 1 | 2 | 3)[],
): boolean {
  return (
    def.needs.some((n) => n === 'game' || n === 'water') &&
    (seasons.includes(3) || seasons.some((s) => seasonGame(state, t.placeId, s) <= 35))
  );
}

/** #239: Decide whether a clan asks to join this season, and which one. Deterministic for a fixed seed. */
export function joinRequestReady(state: GameState, rng: Rng): { clanId: string } | undefined {
  if (state.turn < JOIN_REQUEST_FIRST_SEASONS) return undefined;
  // At most one open request at a time.
  if (state.pending.some((p) => p.joinRequest)) return undefined;

  const seasons = seasonsOfState(state);
  const eligible: { item: string; weight: number }[] = [];
  for (const id of Object.keys(state.clans.truth).sort()) {
    const t = state.clans.truth[id];
    if (!t) continue;
    if (t.status === 'joined' || t.status === 'gone') continue;
    // A raiding clan does not ask to join; it is already at war.
    if (id === state.clans.rivalId) continue;
    if (!state.clans.met.includes(id)) continue;
    if (t.feeling < JOIN_REQUEST_MIN_FEELING) continue;
    // A clan refused within the last REFUSAL_AGE_SEASONS does not ask again.
    const refusedRecently = t.memories.some(
      (m) => m.kind === 'refusal' && state.turn - m.turn <= REFUSAL_AGE_SEASONS,
    );
    if (refusedRecently) continue;
    const def = clanIdentity(state, id);
    if (!def) continue;
    const hungry = clanIsHungry(state, def, t, seasons);
    const recentRaid = t.memories.some(
      (m) => m.kind === 'raid' && state.turn - m.turn <= RECENT_MEMORY_SEASONS,
    );
    const firedThread = (state.threads ?? []).some(
      (th) => th.clanId === id && th.status === 'fired',
    );
    if (!(hungry || recentRaid || firedThread)) continue;
    eligible.push({ item: id, weight: Math.max(1, t.feeling) });
  }
  if (eligible.length === 0) return undefined;
  const picked = rng.weighted(eligible);
  return picked ? { clanId: picked } : undefined;
}

/** #239: Refuse a clan's request to join. Record the refusal, drop feeling, no voice is added. */
export function refuseJoin(state: GameState, clanId: string): void {
  const t = state.clans.truth[clanId];
  if (!t || (t.status ?? 'free') !== 'free') return;
  recordClanMemory(
    state,
    clanId,
    'refusal',
    `${CLAN_MEMORY_TEXT.refusal} (${clanName(state, clanId)}).`,
    REFUSAL_FEELING_WEIGHT,
  );
  log(state, 'season', `You turned ${clanName(state, clanId)} away. They nurse the insult.`);
}

/** #239: Each season, a recently-refused clan may drift to the Ash Clan, swelling rivalStrength. */
export function refusedClansDrift(state: GameState, rng: Rng): void {
  for (const id of Object.keys(state.clans.truth).sort()) {
    const t = state.clans.truth[id];
    if (!t || (t.status ?? 'free') !== 'free') continue;
    const refusedRecently = t.memories.some(
      (m) => m.kind === 'refusal' && state.turn - m.turn <= REFUSAL_AGE_SEASONS,
    );
    if (!refusedRecently) continue;
    if (!rng.chance(REFUSAL_DRIFT_PCT)) continue;
    if (state.clans.rivalId) {
      addRivalStrength(state, t.size);
      t.status = 'gone';
      log(
        state,
        'season',
        `${capitalize(clanName(state, id))}, spurned by us, have gone over to the rival.`,
      );
    } else {
      state.clans.rivalId = id;
      state.rivalStrength = clamp(t.size, CLAN_SIZE_MIN, CLAN_SIZE_MAX);
      log(
        state,
        'season',
        `${capitalize(clanName(state, id))}, spurned by us, have turned rival against us.`,
      );
    }
  }
}

/** #239: Accept a clan's request to join. Population and warriors grow, food is strained this season,
 * the clan becomes `joined`, its people form a new voice, and its chief takes a council seat. */
export function acceptJoin(state: GameState, rng: Rng, clanId: string): void {
  const t = state.clans.truth[clanId];
  if (!t || (t.status ?? 'free') !== 'free') return;
  const def = clanIdentity(state, clanId);
  if (!def) return;

  const population = state.resources.population;
  const cap = Math.floor((population * JOIN_POPULATION_CAP_PCT) / 100);
  const joinPop = Math.max(0, Math.min(t.size, cap));
  applyResources(state.resources, { population: joinPop });
  applyResources(state.believed, { population: joinPop });

  const joinWarriors = Math.max(1, Math.trunc((t.size * JOIN_WARRIOR_PCT) / 100));
  applyResources(state.resources, { warriors: joinWarriors });
  applyResources(state.believed, { warriors: joinWarriors });

  // One-off food strain this season; ongoing consumption rises automatically through population.
  applyResources(state.resources, { food: -joinPop * JOIN_FOOD_PER_PERSON });
  applyResources(state.believed, { food: -joinPop * JOIN_FOOD_PER_PERSON });

  t.status = 'joined';
  recordClanMemory(
    state,
    clanId,
    'join',
    `${CLAN_MEMORY_TEXT.join} (${def.name}).`,
    JOIN_FEELING_WEIGHT,
  );
  if (!state.flags.includes('clans-joined')) state.flags.push('clans-joined');

  // The joiners' people form a new voice; true and believed mood start at rest.
  const voiceId = `joined:${clanId}`;
  state.voices[voiceId] = { trueMood: 0, believedMood: 0 };

  // The chief's motivator is kin or power, drawn from the chief's data.
  const motivator: Motivator =
    def.chief.motivator === 'kin' || def.chief.motivator === 'power'
      ? def.chief.motivator
      : rng.pick(['kin', 'power'] as [Motivator, Motivator]);

  // Pre-join memories of the clan's own past, copied into the character (newest first, capped).
  const memories: Memory[] = [];
  for (const m of [...t.memories].reverse()) {
    memories.push(
      createMemory(state, clanMemoryToCharacterKind(m.kind), {
        summary: clanMemorySummary(m),
        weight: Math.max(1, Math.abs(m.weight)),
      }),
    );
    if (memories.length >= MAX_MEMORIES_PER_CHARACTER) break;
  }

  // If a council office is vacant, put the chief forward as an appointment candidate backed by the
  // joined voice; otherwise seat them directly as a plain council member with no office (never duplicate an office).
  const vacantTribal = ALL_OFFICES.find(
    (o) => !state.characters.some((c) => c.alive && hasOffice(c, o as TribalOffice)),
  );
  const vacantOffice = vacantTribal
    ? officeForEra(vacantTribal as TribalOffice, state.era)
    : undefined;
  if (vacantOffice) {
    const traits = newcomerTraits(rng);
    const talent = rng.pick(ALL_OFFICES.filter((o) => o !== vacantTribal));
    const quirks = rollQuirks(rng);
    const impressions = rollImpressions(rng, traits, motivator);
    const cand: Candidate = {
      id: `cand-${state.nextId++}`,
      name: def.chief.name,
      office: vacantOffice,
      traits,
      motivator,
      talents: [talent],
      quirks,
      backer: { kind: 'voice', id: voiceId, name: def.name },
      impressions,
      clanId,
      memories,
    };

    createAppointmentPending(state, rng, vacantOffice);
    const pending = state.pending.find(
      (p) => p.office === vacantOffice || p.briefingId === `appoint-${vacantOffice}`,
    );
    if (pending) {
      pending.candidates = [...(pending.candidates ?? []), cand];
      pending.options = [
        ...(pending.options ?? []),
        {
          id: cand.id,
          label: `Appoint ${cand.name} (${cand.backer.name})`,
          clarity: 100,
          difficulty: 0,
          delegates: [vacantOffice],
          tempts: [],
          offends: [],
          success: {},
          partial: {},
          failure: {},
          done: `appointed ${cand.name} as ${OFFICE_TITLE[vacantOffice]}`,
        },
      ];
    }

    log(
      state,
      'season',
      `${def.chief.name} of ${def.name} stands for ${OFFICE_TITLE[vacantOffice]}, and their people join our fires.`,
    );
    return;
  }

  const talent = rng.pick(ALL_OFFICES);
  const chief = createCharacter(rng, state, undefined, {
    name: def.chief.name,
    traits: newcomerTraits(rng),
    motivator,
    talents: [talent],
    quirks: rollQuirks(rng),
    memories,
    clanId,
  });
  state.characters.push(chief);
  assignRivals(rng, state.characters);

  log(
    state,
    'season',
    `${def.chief.name} of ${def.name} takes a seat on the council, and their people join our fires.`,
    chief.id,
  );
}

/**
 * Forms a new met neighbouring clan from families or a faction that split off at settling (#401),
 * carrying a grudge memory (`refusal`) and negative feeling.
 */
export function addSplinterClan(
  state: GameState,
  rng: Rng,
  opts: {
    size: number;
    chiefName?: string;
    chiefMotivator?: Motivator;
    temperament: ClanTemperament;
    feeling: number;
    weight: number;
    summary: string;
  },
): string {
  const id = `splinter-${state.nextId++}`;
  const usedNames = new Set(
    Object.values(state.clans.truth)
      .map((t) => t.identity?.name)
      .filter((n): n is string => Boolean(n)),
  );
  const availableNames = CLAN_POOLS.names.filter((n) => !usedNames.has(n));
  const chiefName = opts.chiefName ?? rng.pick(CLAN_POOLS.chiefs);
  const chiefMotivator = opts.chiefMotivator ?? rng.pick(CLAN_POOLS.motivators);
  const name = availableNames.length > 0 ? rng.pick(availableNames) : `${chiefName}'s Folk`;
  const neighbors = getNeighbors(state.world.here);
  const placeId = neighbors.length > 0 ? rng.pick(neighbors) : state.world.here;
  const identity: ClanIdentity = {
    name,
    chief: { name: chiefName, motivator: chiefMotivator },
    temperament: opts.temperament,
    needs: ['game', 'water'],
    range: neighbors.length > 0 ? [placeId, ...neighbors.slice(0, 2)] : [placeId],
  };
  state.clans.truth[id] = {
    identity,
    placeId,
    size: clamp(opts.size, CLAN_SIZE_MIN, CLAN_SIZE_MAX),
    feeling: clamp(opts.feeling, CLAN_FEELING_MIN, CLAN_FEELING_MAX),
    memories: [],
  };
  if (!state.clans.met.includes(id)) state.clans.met = [...state.clans.met, id];
  state.clans.believed[id] = {
    placeId,
    sizeGuess: state.clans.truth[id]!.size,
    mood: clanFeelingWords(state.clans.truth[id]!.feeling),
    lastHeard: state.turn,
    remembered: [],
  };
  recordClanMemory(state, id, 'refusal', opts.summary, opts.weight, 100);
  state.clans.believed[id]!.mood = clanFeelingWords(state.clans.truth[id]!.feeling);
  return id;
}
