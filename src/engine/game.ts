import {
  addMemory,
  createMemory,
  getBriefing,
  getMotivator,
  getQuirkModifiers,
  getStandingDirective,
  isIntentId,
  type StandingDirectiveDef,
} from '../content/index.ts';
import { drawBriefings, eligible, matchesCondition, presenterOf } from './briefings.ts';
import {
  assignRivals,
  byId,
  living,
  makeCharacter,
  makeName,
  nudgeRein,
  reinOf,
} from './characters.ts';
import { clanStreamSeed, initClans, rollDoctrine } from './clans.ts';
import { answerCrisis } from './crisis.ts';
import { adoptCustom, revokeCustom } from './customs.ts';
import { recordPraiseHabit, recordRebukeHabit } from './habits.ts';
import { inspect } from './inspect.ts';
import { interrupt } from './interruption.ts';
import { returnHome, startJourney } from './journey.ts';
import { applyJudged } from './judged.ts';
import {
  appointCandidate,
  createAppointmentPending,
  reassignDeadBackers,
  removeCharacter,
} from './lifecycle.ts';
import {
  ATTENTION_PER_SEASON,
  BEATS,
  BRIEFINGS_PER_SEASON,
  beatName,
  isHarvestBeat,
  log,
  MAX_TURNS,
  SEASONS,
  seasonOf,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
  yearOf,
  yearOfState,
} from './log.ts';
import { openParley } from './parley.ts';
import { getNeighbors, initWorld, revealPlace } from './places.ts';
import { defaultPolityForSeed, initPolity } from './polity.ts';
import { applyResources } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { endSeason } from './season.ts';
import { reduceSetPieceChoice } from './setpiece.ts';
import { abandonSettlement, createSettlement, orderBuild, sowFields } from './settlement.ts';
import { answerSettling } from './settling.ts';
import { answerSuccession, chiefRng } from './succession.ts';
import {
  endThread,
  openClanThreads,
  openThread,
  setThreadText,
  settleClanThread,
  tickThread,
} from './threads.ts';
import type {
  Action,
  Character,
  ClanSetting,
  GameState,
  Office,
  Resources,
  Temperament,
  TemperState,
  Treatment,
} from './types.ts';
import { dropVenture, startVenture } from './ventures.ts';
import { initVoices } from './voices.ts';
import { startWar } from './war.ts';

export {
  ATTENTION_PER_SEASON,
  appointCandidate,
  BEATS,
  BRIEFINGS_PER_SEASON,
  beatName,
  createAppointmentPending,
  drawBriefings,
  eligible,
  isHarvestBeat,
  log,
  MAX_TURNS,
  matchesCondition,
  presenterOf,
  reassignDeadBackers,
  removeCharacter,
  SEASONS,
  seasonOf,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
  yearOf,
  yearOfState,
};

export const STARTING_OFFICES: Office[] = ['elder', 'huntmaster'];
export const OFFICES: Office[] = ['elder', 'warleader', 'huntmaster', 'speaker'];
export const BACKSTORY_FLAGS = [
  'predecessor_favoured_hunter',
  'elder_owed_a_debt',
  'elder_resented_predecessor',
] as const;
export type BackstoryFlag = (typeof BACKSTORY_FLAGS)[number];

export const TEMPERAMENTS: readonly Temperament[] = ['gentle', 'steady', 'relentless', 'chaos'];

const DEFAULT_TEMPER: TemperState = {
  tension: 0,
  phase: 'building',
  since: 0,
  temperament: 'steady',
  chosen: false,
};

/** Read-only view of the hidden temper of fortune; absent on old saves reads as steady. */
export function temperOf(state: GameState): TemperState {
  return state.temper ?? { ...DEFAULT_TEMPER };
}

function temperStreamSeed(seed: number): number {
  return (seed ^ 0x74656d70) | 0;
}

const START: Resources = { food: 120, population: 60, warriors: 10, cohesion: 55, knowledge: 10 };

/** Where a new game begins: on the road (the tribal game) or just settled (#399). */
export type StartPoint = 'road' | 'settling';

/** The settling start: four years on the clock, so a settled game begins on a Sowing. */
export const SETTLING_TURN = 16;
const SETTLED_START: Resources = {
  food: 160,
  population: 75,
  warriors: 12,
  cohesion: 55,
  knowledge: 20,
};

export function newGame(
  seed: number,
  opts?: { clanCount?: ClanSetting; temperament?: Temperament; start?: StartPoint },
): GameState {
  const state = newRoadGame(seed, opts);
  if (opts?.start === 'settling') settleAtStart(state);
  return state;
}

/**
 * Turn a fresh road game into one that has just settled: deterministic from the seed alone,
 * with the four tribal offices filled and nothing on the road (docs/decisions/2026-12-09-settled-era-state.md).
 */
function settleAtStart(state: GameState): void {
  const rng = Rng.fromState(state.rng);
  state.pending = [];
  state.orders = [];
  state.log = [];
  for (const office of OFFICES) {
    if (state.characters.some((c) => c.office === office)) continue;
    state.characters.push(makeCharacter(rng, state, office));
    state.nextId++;
  }
  assignRivals(rng, state.characters);
  state.turn = SETTLING_TURN;
  state.era = 'chiefdom';
  state.settlement = createSettlement(state.world.here, SETTLING_TURN);
  initPolity(state, rng, defaultPolityForSeed(state.seed));
  state.resources = { ...SETTLED_START };
  state.believed = { ...SETTLED_START };
  if (state.chief) state.chief.age += yearOf(SETTLING_TURN) - 1;
  log(
    state,
    'era',
    `${state.tribeName} have stopped wandering. The fires are banked for good, and the first huts stand. You are ${state.leaderName}, and your council is whole.`,
  );
  log(state, 'season', `${beatName(state)} of year ${yearOfState(state)} begins.`);
  drawBriefings(state, rng);
  state.rng = rng.state();
}

function newRoadGame(
  seed: number,
  opts?: { clanCount?: ClanSetting; temperament?: Temperament },
): GameState {
  const rng = Rng.fromSeed(seed);
  const world = initWorld(rng);
  const clanRng = Rng.fromSeed(clanStreamSeed(seed));
  const clans = initClans(clanRng, opts?.clanCount ?? 'random');
  const temperament = opts?.temperament ?? Rng.fromSeed(temperStreamSeed(seed)).pick(TEMPERAMENTS);
  const state: GameState = {
    version: 3,
    seed,
    gameId: 0,
    rng: [],
    turn: 0,
    era: 'tribal',
    tribeName: '',
    leaderName: '',
    resources: { ...START },
    believed: { ...START },
    world,
    clans,
    neighbourDoctrine: rollDoctrine(clanRng),
    voices: initVoices(),
    claims: {},
    rivalStrength: clans.rivalId ? 12 : 0,
    characters: [],
    techs: [],
    flags: [],
    pending: [],
    orders: [],
    attention: ATTENTION_PER_SEASON,
    resolutions: [],
    log: [],
    status: { kind: 'playing' },
    nextId: 1,
    triumphs: [],
    activeTriumph: null,
    standing: [],
    practice: {},
    temper: {
      tension: 0,
      phase: 'building',
      since: 0,
      temperament,
      chosen: opts?.temperament !== undefined,
    },
  };

  revealPlace(state, state.world.here, undefined, undefined, true);
  for (const n of getNeighbors(state.world.here)) {
    revealPlace(state, n);
  }
  state.tribeName = `the ${makeName(rng)} people`;
  state.leaderName = makeName(rng);
  const chiefRoll = chiefRng(seed, -1, 0);
  state.chief = { age: chiefRoll.int(28, 38), health: chiefRoll.int(70, 90), reignStart: 0 };
  state.reigns = [{ name: state.leaderName, from: 0 }];
  const backstoryFlag = rng.pick([...BACKSTORY_FLAGS]);
  state.flags.push(backstoryFlag);
  for (const office of STARTING_OFFICES) {
    state.characters.push(makeCharacter(rng, state, office));
    state.nextId++;
  }
  assignRivals(rng, state.characters);
  log(
    state,
    'season',
    `You are ${state.leaderName}, inheriting the seat of your predecessor as leader of ${state.tribeName}. The Keeper of Lore and Hunt Master await your word.`,
  );
  drawBriefings(state, rng);
  state.rng = rng.state();
  return state;
}

// ---------------------------------------------------------------- actions

/** Deep copy of plain JSON data (objects, arrays, primitives); much faster than structuredClone here. */
function cloneData<T>(v: T): T {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return v.map(cloneData) as T;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v)) out[k] = cloneData((v as Record<string, unknown>)[k]);
  return out as T;
}

/**
 * The working copy one action mutates. `log` and `resolutions` are append-only histories and
 * most of the state's size, so their entries are shared with `prev` instead of deep-copied:
 * log entries are never edited after they are written, and a resolution is copied one level
 * deep because only its top-level flags (`exposed`) change later. Everything else is deep-copied.
 * Key order is kept so hashState() is unchanged. See docs/decisions/2026-11-30-reduce-sharing.md.
 */
function workingCopy(prev: GameState): GameState {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(prev)) {
    if (k === 'log') out[k] = prev.log.slice();
    else if (k === 'resolutions') out[k] = prev.resolutions.map((r) => ({ ...r }));
    else out[k] = cloneData(v);
  }
  return out as unknown as GameState;
}

/** What the chief may still do while a coup crisis stands. */
const CRISIS_OK: ReadonlySet<Action['type']> = new Set([
  'answerCrisis',
  'answerSuccession',
  'record',
  'acknowledgeTriumph',
]);

/** Apply a player action. Pure: returns a new state; invalid actions return the input unchanged. */
export function reduce(prev: GameState, action: Action): GameState {
  if (prev.status.kind !== 'playing') return prev;
  if (action.type === 'acknowledgeTriumph' && !prev.activeTriumph) return prev;
  const state = workingCopy(prev);
  const rng = Rng.fromState(state.rng);
  const ok =
    action.type === 'inspect'
      ? inspect(state, rng, action.target)
      : applyAction(state, rng, action);
  if (!ok) return prev;
  state.rng = rng.state();
  return state;
}

/** Mutate `state` (a working copy) for one action. Returns false if the action is invalid. */
function applyAction(
  state: GameState,
  rng: Rng,
  action: Exclude<Action, { type: 'inspect' }>,
): boolean {
  // A coup in the night comes first: nothing that spends time or settles other matters (#259).
  if (state.pending.some((p) => p.crisis || p.succession) && !CRISIS_OK.has(action.type))
    return false;
  switch (action.type) {
    case 'order':
      return applyOrder(state, rng, action);
    case 'appoint':
      return applyAppoint(state, rng, action);
    case 'cancelOrder':
      return applyCancelOrder(state, action.instanceId);
    case 'record':
      return applyRecord(state, action);
    case 'judged':
      return applyJudged(state, action, rng);
    case 'startVenture':
      return startVenture(state, action);
    case 'dropVenture':
      return dropVenture(state, action.id);
    case 'openThread':
      return openThread(state, action);
    case 'openClanThreads':
      return openClanThreads(state);
    case 'settleClanThread':
      return settleClanThread(state, action.id);
    case 'meetClan':
      return openParley(state, action.clanId, 'ordered');
    case 'wageWar':
      return startWar(state, action.clanId, action.objective, action.commanderId);
    case 'tickThread':
      return tickThread(state, action.id, action.by);
    case 'endThread':
      return endThread(state, action.id, action.outcome);
    case 'interrupt':
      return interrupt(state);
    case 'setThreadText':
      return setThreadText(state, action);
    case 'treat':
      return applyTreat(state, rng, action);
    case 'setPieceChoice':
      return reduceSetPieceChoice(state, rng, action);
    case 'setMatterText':
      return applySetMatterText(state, action);
    case 'answerCrisis':
      return answerCrisis(state, rng, action.instanceId, action.choice);
    case 'answerSuccession':
      return answerSuccession(state, action.instanceId, action.speakFor);
    case 'answerSettling':
      return answerSettling(state, rng, action.instanceId, action.choice, action.polity);
    case 'sowFields':
      return sowFields(state, rng, action.amount, action.delegateId);
    case 'orderBuild':
      return orderBuild(state, action.kind, action.delegateId, rng);
    case 'abandonSettlement':
      return abandonSettlement(state, rng);
    case 'startJourney':
      return startJourney(state, rng, action.target, action.regentId);
    case 'returnHome':
      return returnHome(state, true);
    case 'endSeason':
      endSeason(state, rng);
      return true;
    case 'acknowledgeTriumph':
      state.activeTriumph = null;
      return true;
    case 'issueStanding':
      return applyIssueStanding(state, action);
    case 'revokeStanding':
      return applyRevokeStanding(state, action.id);
    case 'adoptCustom':
      return adoptCustom(state, action.id);
    case 'revokeCustom':
      return revokeCustom(state, action.id);
    default:
      return action satisfies never;
  }
}

function applyOrder(
  state: GameState,
  rng: Rng,
  action: Extract<Action, { type: 'order' }>,
): boolean {
  const { order } = action;
  if (order.intent !== undefined && !isIntentId(order.intent)) return false;
  const p = state.pending.find((x) => x.instanceId === order.instanceId);
  // A thread come back has no options: it is settled only the chief's own way (#178).
  if (!p || p.threadId || p.settling) return false;
  if (p.candidates && p.office) {
    const cand = p.candidates.find((c) => c.id === order.optionId);
    if (cand) {
      appointCandidate(state, rng, p, cand);
      return true;
    }
  }
  const c = byId(state, order.delegateId);
  if (!c?.alive) return false;
  const b = getBriefing(p.briefingId);
  const availableOptions = p.options ?? b.options;
  if (!availableOptions.some((o) => o.id === order.optionId)) return false;
  state.orders = state.orders.filter((o) => o.instanceId !== order.instanceId);
  state.orders.push({ ...order });
  // The first order of a season lets a planned interruption break in (#172).
  interrupt(state);
  return true;
}

function applyAppoint(
  state: GameState,
  rng: Rng,
  action: Extract<Action, { type: 'appoint' }>,
): boolean {
  const p = state.pending.find((x) => x.instanceId === action.instanceId);
  if (!p?.candidates || !p.office) return false;
  const cand = p.candidates.find((c) => c.id === action.candidateId);
  if (!cand) return false;
  appointCandidate(state, rng, p, cand);
  return true;
}

function applyCancelOrder(state: GameState, instanceId: string): boolean {
  if (!state.orders.some((o) => o.instanceId === instanceId)) return false;
  state.orders = state.orders.filter((o) => o.instanceId !== instanceId);
  return true;
}

function applyRecord(state: GameState, action: Extract<Action, { type: 'record' }>): boolean {
  const text = String(action.text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CHRONICLE_TEXT);
  if (!text) return false;
  const about = action.about ?? [];
  if (about.some((id) => !state.characters.some((c) => c.id === id))) return false;
  const chronicle = state.chronicle ?? [];
  if (chronicle.filter((e) => e.turn === state.turn).length >= CHRONICLE_PER_SEASON) return false;
  if (chronicle.some((e) => e.text.toLowerCase() === text.toLowerCase())) return false;
  state.chronicle = [
    ...chronicle,
    { turn: state.turn, text, ...(about.length ? { about: [...about] } : {}) },
  ].slice(-CHRONICLE_KEEP);
  return true;
}

function applyTreat(
  state: GameState,
  rng: Rng,
  action: Extract<Action, { type: 'treat' }>,
): boolean {
  const c = byId(state, action.characterId);
  if (!c?.alive || state.attention <= 0) return false;
  if (action.treatment === 'reward' && state.believed.food < 10) return false;
  state.attention--;
  treat(state, rng, c, action.treatment);
  return true;
}

function applySetMatterText(
  state: GameState,
  action: Extract<Action, { type: 'setMatterText' }>,
): boolean {
  const p = state.pending.find((x) => x.instanceId === action.instanceId);
  if (!p) return false;
  const fields = [action.title, action.opening, action.situation];
  if (fields.some((f) => typeof f !== 'string' || f.trim() === '' || f.length > 600)) return false;
  p.composedText = {
    title: action.title,
    opening: action.opening,
    situation: action.situation,
  };
  return true;
}

function resolveStandingTarget(
  state: GameState,
  directive: StandingDirectiveDef,
  holderId: string,
  target: string | undefined,
): { ok: true; targetId: string | undefined } | { ok: false } {
  if (directive.target === 'character') {
    if (!target) return { ok: false };
    const char = byId(state, target);
    if (!char?.alive || char.id === holderId) return { ok: false };
    return { ok: true, targetId: char.id };
  }
  if (directive.target === 'clan') {
    // A clan target is optional (peace with strangers in general), but must be a clan met.
    if (target && !state.clans.met.includes(target)) return { ok: false };
    return { ok: true, targetId: target };
  }
  return { ok: true, targetId: target };
}

function applyIssueStanding(
  state: GameState,
  action: Extract<Action, { type: 'issueStanding' }>,
): boolean {
  let directive: StandingDirectiveDef;
  try {
    directive = getStandingDirective(action.directiveId);
  } catch {
    return false;
  }
  const holder = byId(state, action.holderId);
  if (!holder?.alive) return false;
  if (!holder.office || !directive.offices.includes(holder.office)) return false;

  const resolved = resolveStandingTarget(state, directive, holder.id, action.target);
  if (!resolved.ok) return false;

  const holderOrders = (state.standing ?? []).filter((o) => o.holderId === holder.id);
  if (holderOrders.some((o) => o.directiveId === directive.id)) return false;
  if (holderOrders.length >= 2) return false;

  if (!state.standing) state.standing = [];
  state.standing.push({
    id: `so${state.nextId++}`,
    directiveId: directive.id,
    holderId: holder.id,
    since: state.turn,
    target: resolved.targetId,
  });
  return true;
}

function applyRevokeStanding(state: GameState, id: string): boolean {
  if (!state.standing?.some((o) => o.id === id)) return false;
  state.standing = state.standing.filter((o) => o.id !== id);
  return true;
}

function treat(state: GameState, rng: Rng, c: Character, t: Treatment): void {
  const others = living(state).filter((o) => o.id !== c.id);
  const mDef = getMotivator(c.motivator);
  const qMods = getQuirkModifiers(c.quirks);
  switch (t) {
    case 'praise': {
      const favorBonus = mDef.praiseReaction?.favorBonus ?? 0;
      const loyaltyBonus = mDef.praiseReaction?.loyaltyBonus ?? 0;
      c.favor = clamp(c.favor + 10 + favorBonus, -100, 100);
      c.traits.loyalty = clamp(c.traits.loyalty + 3 + loyaltyBonus, 0, 100);
      c.fear = clamp(c.fear - 3, 0, 100);
      nudgeRein(c, 'praise');
      recordPraiseHabit(state, c);
      log(state, 'court', `You praise ${c.name} before the council.`, c.id);
      addMemory(
        c,
        createMemory(state, 'praised', {
          summary: 'You spoke of my worth before the council',
          weight: 2,
        }),
      );
      break;
    }
    case 'reward': {
      applyResources(state.resources, { food: -10 });
      applyResources(state.believed, { food: -10 });
      c.favor = clamp(c.favor + 15 + (qMods.rewardFavorBonus ?? 0), -100, 100);
      c.traits.loyalty = clamp(c.traits.loyalty + 6, 0, 100);
      c.power = clamp(c.power + 4, 0, 100);
      c.traits.ambition = clamp(c.traits.ambition + 1, 0, 100);
      nudgeRein(c, 'reward');
      log(state, 'court', `You reward ${c.name} with meat and furs.`, c.id);
      addMemory(
        c,
        createMemory(state, 'rewarded', {
          summary: 'You rewarded my service with meat and furs',
          weight: 3,
        }),
      );
      break;
    }
    case 'rebuke': {
      const favorBonus = mDef.rebukeReaction?.favorBonus ?? 0;
      const loyaltyBonus =
        (mDef.rebukeReaction?.loyaltyBonus ?? 0) + (qMods.rebukeLoyaltyDelta ?? 0);
      c.favor = clamp(c.favor - 15 + favorBonus, -100, 100);
      c.fear = clamp(c.fear + 12, 0, 100);
      c.traits.loyalty = clamp(c.traits.loyalty - 4 + loyaltyBonus, 0, 100);
      for (const o of others) o.fear = clamp(o.fear + 2, 0, 100);
      nudgeRein(c, 'rebuke');
      recordRebukeHabit(state, c);
      log(state, 'court', `You rebuke ${c.name} in front of everyone.`, c.id);
      addMemory(
        c,
        createMemory(state, 'rebuked', {
          summary: 'You shamed me before the council',
          weight: 3 + (qMods.rebukeGrudgeWeightBonus ?? 0),
        }),
      );
      break;
    }
    case 'banish': {
      removeCharacter(state, rng, c, 'banished');
      break;
    }
  }
}

/** Stable hash of a state, for replay/determinism tests and desync detection. */
export function hashState(state: GameState): string {
  // talkMemory is written by the optional talk layer, so it must not move replay hashes.
  // Second opinions depend on seed, matter id, and council candor at draw time; they are stored
  // on Pending and excluded from replay hashes.
  // `habits` is hidden council climate (#413); excluded here so golden replays are untouched.
  // `temper` is hidden pacing state (#412); excluded here while phase reweighting is not yet wired.
  // `gameId` is a UI-side session identifier (#542); excluded so it doesn't affect replay hashes.
  const { setPiece, ...rest } = state;
  const s = JSON.stringify({
    ...rest,
    ...(setPiece !== undefined ? { setPiece } : {}),
    talkMemory: undefined,
    habits: undefined,
    temper: undefined,
    gameId: undefined,
    // `huntParty` is display only (#295): who the chief saw ride out, so it adds nothing to a hash.
    huntParty: undefined,
    // Normalize omitted `rein` (`undefined`) and default `50` identically; non-default `rein` affects war outcomes (#393).
    characters: state.characters.map((c) => {
      const r = reinOf(c);
      return { ...c, rein: r === 50 ? undefined : r };
    }),
    // `seenTurn` and `trail` are belief-side map metadata (#296): display only, so they add
    // nothing to a replay hash and must not move the golden fixture.
    world: {
      ...state.world,
      trail: undefined,
      believed: Object.fromEntries(
        Object.entries(state.world.believed).map(([id, b]) => [
          id,
          b && { ...b, seenTurn: undefined },
        ]),
      ),
    },
    // `remembered` is the clans dossier (#235): display only, so it adds nothing to a replay hash.
    clans: {
      ...state.clans,
      believed: Object.fromEntries(
        Object.entries(state.clans.believed).map(([id, b]) => [
          id,
          b && { ...b, remembered: undefined },
        ]),
      ),
    },
    pending: state.pending.map((p) => ({
      ...p,
      opinions: undefined,
      // `serves` on copied options is inert without an order intent (#417).
      options: p.options?.map((o) => ({ ...o, serves: undefined })),
    })),
  });
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Chronicle limits: facts per season, facts kept, characters per text. */
export const CHRONICLE_PER_SEASON = 8;
export const CHRONICLE_KEEP = 60;
export const CHRONICLE_TEXT = 200;
