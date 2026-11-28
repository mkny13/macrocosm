import {
  type BriefingDef,
  getBriefing,
  getMotivator,
  getStandingDirective,
  type StandingDirectiveDef,
} from '../content/index.ts';
import { drawBriefings, eligible, matchesCondition, presenterOf } from './briefings.ts';
import { assignRivals, byId, living, makeCharacter, makeName, OFFICE_TITLE } from './characters.ts';
import {
  ATTENTION_PER_SEASON,
  BRIEFINGS_PER_SEASON,
  createAppointmentPending,
  log,
  MAX_TURNS,
  reassignDeadBackers,
  SEASONS,
  seasonOf,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
  yearOf,
} from './log.ts';
import { getNeighbors, initWorld, revealPlace } from './places.ts';
import { applyResources, applyTrueEffects } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { endSeason } from './season.ts';
import { reduceSetPieceChoice } from './setpiece.ts';
import type {
  Action,
  Candidate,
  Character,
  Effects,
  GameState,
  JudgedAction,
  JudgedEffects,
  Office,
  OptionDef,
  Pending,
  ResourceDelta,
  ResourceKey,
  Resources,
  Treatment,
  Venture,
} from './types.ts';
import { stepVenture, VENTURE_STEP } from './ventures.ts';

export {
  ATTENTION_PER_SEASON,
  BRIEFINGS_PER_SEASON,
  createAppointmentPending,
  drawBriefings,
  eligible,
  log,
  MAX_TURNS,
  matchesCondition,
  presenterOf,
  reassignDeadBackers,
  SEASONS,
  seasonOf,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
  yearOf,
};

export const STARTING_OFFICES: Office[] = ['elder', 'huntmaster'];
export const OFFICES: Office[] = ['elder', 'warleader', 'huntmaster', 'speaker'];
export const BACKSTORY_FLAGS = [
  'predecessor_favoured_hunter',
  'elder_owed_a_debt',
  'elder_resented_predecessor',
] as const;
export type BackstoryFlag = (typeof BACKSTORY_FLAGS)[number];

const START: Resources = { food: 120, population: 60, warriors: 10, cohesion: 55, knowledge: 10 };

export function newGame(seed: number): GameState {
  const rng = Rng.fromSeed(seed);
  const world = initWorld(rng);
  const state: GameState = {
    version: 3,
    seed,
    rng: [],
    turn: 0,
    era: 'tribal',
    tribeName: '',
    leaderName: '',
    resources: { ...START },
    believed: { ...START },
    world,
    rivalStrength: 12,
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
  };

  revealPlace(state, state.world.here);
  for (const n of getNeighbors(state.world.here)) {
    revealPlace(state, n);
  }
  state.tribeName = `the ${makeName(rng)} people`;
  state.leaderName = makeName(rng);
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

function appointCandidate(state: GameState, rng: Rng, p: Pending, cand: Candidate): void {
  const loyaltyBonus = 8;
  const backerFavorShift = 8;
  const rivalFavorShift = -8;

  const fresh: Character = {
    id: `c${state.nextId++}`,
    name: cand.name,
    office: p.office!,
    traits: {
      ...cand.traits,
      loyalty: clamp(cand.traits.loyalty + loyaltyBonus, 0, 100),
    },
    motivator: cand.motivator,
    talents: cand.talents,
    perceived: {
      competence: clamp(cand.traits.competence + rng.int(-20, 20), 0, 100),
      loyalty: clamp(cand.traits.loyalty + loyaltyBonus + rng.int(-25, 25), 0, 100),
      ambition: clamp(cand.traits.ambition + rng.int(-25, 25), 0, 100),
      honesty: clamp(cand.traits.honesty + rng.int(-25, 25), 0, 100),
      talents: [],
    },
    favor: 0,
    fear: 10,
    power: rng.int(10, 30),
    rivalId: null,
    plotting: 0,
    alive: true,
    since: state.turn,
    load: 0,
    fatigue: 0,
    capacity: rng.int(2, 3),
    burnout: false,
    idleSeasons: 0,
    experience: 0,
  };

  if (cand.backer.kind === 'advisor') {
    const backerAdv = state.characters.find((c) => c.alive && c.id === cand.backer.id);
    if (backerAdv) {
      backerAdv.favor = clamp(backerAdv.favor + backerFavorShift, -100, 100);
    }
  } else if (cand.backer.kind === 'faction') {
    applyResources(state.resources, { cohesion: 5 });
    applyResources(state.believed, { cohesion: 5 });
  }

  const penalized = new Set<string>();
  for (const other of p.candidates ?? []) {
    if (other.id === cand.id) continue;
    if (other.backer.kind === 'advisor') {
      if (cand.backer.kind === 'advisor' && other.backer.id === cand.backer.id) continue;
      if (!penalized.has(other.backer.id)) {
        penalized.add(other.backer.id);
        const rivalAdv = state.characters.find((c) => c.alive && c.id === other.backer.id);
        if (rivalAdv) {
          rivalAdv.favor = clamp(rivalAdv.favor + rivalFavorShift, -100, 100);
        }
      }
    } else if (other.backer.kind === 'faction') {
      applyResources(state.resources, { cohesion: -2 });
      applyResources(state.believed, { cohesion: -2 });
    }
  }

  state.characters.push(fresh);
  assignRivals(rng, state.characters);

  log(
    state,
    'court',
    `${fresh.name} joins your council as ${OFFICE_TITLE[fresh.office]}, backed by ${cand.backer.name}.`,
    fresh.id,
  );

  state.pending = state.pending.filter((x) => x.instanceId !== p.instanceId);
  state.orders = state.orders.filter((o) => o.instanceId !== p.instanceId);
}

/** Apply a player action. Pure: returns a new state; invalid actions return the input unchanged. */
export function reduce(prev: GameState, action: Action): GameState {
  if (prev.status.kind !== 'playing') return prev;
  if (action.type === 'acknowledgeTriumph' && !prev.activeTriumph) return prev;
  const state = structuredClone(prev);
  const rng = Rng.fromState(state.rng);
  switch (action.type) {
    case 'order': {
      const { order } = action;
      const p = state.pending.find((x) => x.instanceId === order.instanceId);
      if (!p) return prev;
      if (p.candidates && p.office) {
        const cand = p.candidates.find((c) => c.id === order.optionId);
        if (cand) {
          appointCandidate(state, rng, p, cand);
          break;
        }
      }
      const c = byId(state, order.delegateId);
      if (!c?.alive) return prev;
      const b = getBriefing(p.briefingId);
      const availableOptions = p.options ?? b.options;
      if (!availableOptions.some((o) => o.id === order.optionId)) return prev;
      state.orders = state.orders.filter((o) => o.instanceId !== order.instanceId);
      state.orders.push({ ...order });
      break;
    }
    case 'cancelOrder': {
      if (!state.orders.some((o) => o.instanceId === action.instanceId)) return prev;
      state.orders = state.orders.filter((o) => o.instanceId !== action.instanceId);
      break;
    }
    case 'startVenture': {
      const holder = byId(state, action.holderId);
      if (!holder?.alive) return prev;
      const title = clip(action.title, 80);
      const goal = clip(action.goal, 240);
      if (!title || !goal) return prev;
      const active = (state.ventures ?? []).filter((v) => v.status === 'active');
      if (active.length >= VENTURES_ACTIVE) return prev;
      if (active.some((v) => v.title.toLowerCase() === title.toLowerCase())) return prev;
      const v: Venture = {
        id: `v${state.nextId++}`,
        title,
        goal,
        holderId: holder.id,
        since: state.turn,
        progress: 0,
        status: 'active',
      };
      state.ventures = [...(state.ventures ?? []), v].slice(-VENTURES_KEPT);
      holder.load++;
      log(state, 'court', `${holder.name} takes up a venture of your own: ${title}.`, holder.id);
      break;
    }
    case 'dropVenture': {
      const v = state.ventures?.find((x) => x.id === action.id && x.status === 'active');
      if (!v) return prev;
      v.status = 'dropped';
      v.ended = state.turn;
      const holder = byId(state, v.holderId);
      if (holder) holder.load = Math.max(0, holder.load - 1);
      log(state, 'court', `You let the venture drop: ${v.title}.`, v.holderId);
      break;
    }
    case 'record': {
      const text = String(action.text ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, CHRONICLE_TEXT);
      if (!text) return prev;
      const chronicle = state.chronicle ?? [];
      if (chronicle.filter((e) => e.turn === state.turn).length >= CHRONICLE_PER_SEASON)
        return prev;
      if (chronicle.some((e) => e.text.toLowerCase() === text.toLowerCase())) return prev;
      const about = (action.about ?? []).filter((id) => state.characters.some((c) => c.id === id));
      chronicle.push({ turn: state.turn, text, ...(about.length ? { about } : {}) });
      state.chronicle = chronicle.slice(-CHRONICLE_KEEP);
      break;
    }
    case 'appoint': {
      const p = state.pending.find((x) => x.instanceId === action.instanceId);
      if (!p?.candidates || !p.office) return prev;
      const cand = p.candidates.find((c) => c.id === action.candidateId);
      if (!cand) return prev;
      appointCandidate(state, rng, p, cand);
      break;
    }
    case 'treat': {
      const c = byId(state, action.characterId);
      if (!c?.alive || state.attention <= 0) return prev;
      if (action.treatment === 'reward' && state.believed.food < 10) return prev;
      state.attention--;
      treat(state, rng, c, action.treatment);
      break;
    }
    case 'judged':
      if (!applyJudged(state, action)) return prev;
      break;
    case 'setPieceChoice': {
      const ok = reduceSetPieceChoice(state, rng, action);
      if (!ok) return prev;
      break;
    }
    case 'endSeason':
      endSeason(state, rng);
      break;
    case 'acknowledgeTriumph':
      state.activeTriumph = null;
      break;
    case 'issueStanding': {
      let directive: StandingDirectiveDef;
      try {
        directive = getStandingDirective(action.directiveId);
      } catch {
        return prev;
      }
      const holder = byId(state, action.holderId);
      if (!holder?.alive) return prev;
      if (!directive.offices.includes(holder.office)) return prev;

      let targetId: string | undefined;
      if (directive.target === 'character') {
        if (!action.target) return prev;
        const target = byId(state, action.target);
        if (!target?.alive || target.id === holder.id) return prev;
        targetId = target.id;
      } else {
        targetId = action.target;
      }

      const holderOrders = (state.standing ?? []).filter((o) => o.holderId === holder.id);
      if (holderOrders.some((o) => o.directiveId === directive.id)) return prev;
      if (holderOrders.length >= 2) return prev;

      if (!state.standing) state.standing = [];
      state.standing.push({
        id: `so${state.nextId++}`,
        directiveId: directive.id,
        holderId: holder.id,
        since: state.turn,
        target: targetId,
      });
      break;
    }
    case 'revokeStanding': {
      if (!state.standing?.some((o) => o.id === action.id)) return prev;
      state.standing = state.standing.filter((o) => o.id !== action.id);
      break;
    }
  }
  state.rng = rng.state();
  return state;
}

/** Ventures: how many may run at once, how many are kept, how far one season can move one. */
export const VENTURES_ACTIVE = 3;
export const VENTURES_KEPT = 12;

const clip = (v: unknown, n: number) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/** Chronicle limits: facts per season, facts kept, characters per fact. */
export const CHRONICLE_PER_SEASON = 8;
export const CHRONICLE_KEEP = 60;
export const CHRONICLE_TEXT = 200;

/** Free-form orders judged per season, at most. */
export const JUDGED_PER_SEASON = 3;

/** Largest change one judged order may make, per number. */
export const JUDGED_CAP: Readonly<Record<ResourceKey | 'rivalStrength' | 'delegate', number>> = {
  food: 20,
  population: 4,
  warriors: 3,
  cohesion: 8,
  knowledge: 4,
  rivalStrength: 4,
  delegate: 10,
};

export type JudgedLimits = Readonly<Record<ResourceKey | 'rivalStrength' | 'delegate', number>>;

/** Free orders that settle a matter may reach as far as that matter's own options do. */
export function matterLimits(options: readonly OptionDef[]): JudgedLimits {
  const lim = { ...JUDGED_CAP };
  for (const o of options)
    for (const fx of [o.success, o.partial, o.failure, o.divert]) {
      if (!fx) continue;
      for (const k of ['food', 'population', 'warriors', 'cohesion', 'knowledge'] as const)
        lim[k] = Math.max(lim[k], Math.abs(fx.resources?.[k] ?? 0));
      lim.rivalStrength = Math.max(lim.rivalStrength, Math.abs(fx.rivalStrength ?? 0));
      for (const v of Object.values(fx.delegate ?? {}))
        lim.delegate = Math.max(lim.delegate, Math.abs(v ?? 0));
    }
  return lim;
}

/** Matters whose options drive the engine's own machinery (moving camp, scouting, offices). */
export function settledOnlyByOptions(b: BriefingDef): boolean {
  return b.routeOptions || b.scoutOptions || b.appointment;
}

function capJudged(fx: JudgedEffects, lim: JudgedLimits = JUDGED_CAP): Effects {
  const cap = (v: unknown, n: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(Math.trunc(v), -n, n) : 0;
  const resources: ResourceDelta = {};
  for (const k of ['food', 'population', 'warriors', 'cohesion', 'knowledge'] as const) {
    const v = cap(fx.resources?.[k], lim[k]);
    if (v) resources[k] = v;
  }
  const d = fx.delegate ?? {};
  return {
    resources,
    rivalStrength: cap(fx.rivalStrength, lim.rivalStrength),
    delegate: {
      power: cap(d.power, lim.delegate),
      loyalty: cap(d.loyalty, lim.delegate),
      favor: cap(d.favor, lim.delegate),
    },
  };
}

function applyJudged(state: GameState, a: JudgedAction): boolean {
  const c = byId(state, a.characterId);
  if (!c?.alive) return false;
  if (!['success', 'partial', 'failure'].includes(a.outcome)) return false;
  const report = String(a.report ?? '')
    .trim()
    .slice(0, 600);
  if (!report) return false;
  let lim: JudgedLimits = JUDGED_CAP;
  let venture: Venture | undefined;
  if (a.ventureId) {
    // One season's step of a venture: one verdict per venture per season, outside the free orders.
    venture = state.ventures?.find((v) => v.id === a.ventureId && v.status === 'active');
    if (!venture || venture.holderId !== c.id) return false;
    if (state.log.some((e) => e.turn === state.turn && e.judged && e.venture === venture?.id))
      return false;
  } else if (a.matterId) {
    // Settling a matter the chief's own way: it replaces the matter's options, so it is
    // bounded by them, and does not use up the season's free orders.
    const p = state.pending.find((x) => x.instanceId === a.matterId);
    if (!p || p.candidates) return false;
    const b = getBriefing(p.briefingId);
    if (settledOnlyByOptions(b)) return false;
    lim = matterLimits(p.options ?? b.options);
    state.pending = state.pending.filter((x) => x.instanceId !== p.instanceId);
    state.orders = state.orders.filter((o) => o.instanceId !== p.instanceId);
  } else {
    const used = state.log.filter(
      (e) => e.turn === state.turn && e.judged && !e.matter && !e.venture,
    ).length;
    if (used >= JUDGED_PER_SEASON) return false;
  }
  applyTrueEffects(state, c, capJudged(a.trueEffects ?? {}, lim));
  applyResources(state.believed, capJudged(a.reportedEffects ?? {}, lim).resources);
  state.log.push({
    turn: state.turn,
    kind: 'report',
    text: report,
    characterId: c.id,
    judged: true,
    ...(a.matterId ? { matter: true as const } : {}),
    ...(venture ? { venture: venture.id } : {}),
  });
  if (venture) stepVenture(state, venture, a);
  return true;
}

function treat(state: GameState, rng: Rng, c: Character, t: Treatment): void {
  const others = living(state).filter((o) => o.id !== c.id);
  const mDef = getMotivator(c.motivator);
  switch (t) {
    case 'praise': {
      const favorBonus = mDef.praiseReaction?.favorBonus ?? 0;
      const loyaltyBonus = mDef.praiseReaction?.loyaltyBonus ?? 0;
      c.favor = clamp(c.favor + 10 + favorBonus, -100, 100);
      c.traits.loyalty = clamp(c.traits.loyalty + 3 + loyaltyBonus, 0, 100);
      c.fear = clamp(c.fear - 3, 0, 100);
      log(state, 'court', `You praise ${c.name} before the council.`, c.id);
      break;
    }
    case 'reward':
      applyResources(state.resources, { food: -10 });
      applyResources(state.believed, { food: -10 });
      c.favor = clamp(c.favor + 15, -100, 100);
      c.traits.loyalty = clamp(c.traits.loyalty + 6, 0, 100);
      c.power = clamp(c.power + 4, 0, 100);
      c.traits.ambition = clamp(c.traits.ambition + 1, 0, 100);
      log(state, 'court', `You reward ${c.name} with meat and furs.`, c.id);
      break;
    case 'rebuke': {
      const favorBonus = mDef.rebukeReaction?.favorBonus ?? 0;
      const loyaltyBonus = mDef.rebukeReaction?.loyaltyBonus ?? 0;
      c.favor = clamp(c.favor - 15 + favorBonus, -100, 100);
      c.fear = clamp(c.fear + 12, 0, 100);
      c.traits.loyalty = clamp(c.traits.loyalty - 4 + loyaltyBonus, 0, 100);
      for (const o of others) o.fear = clamp(o.fear + 2, 0, 100);
      log(state, 'court', `You rebuke ${c.name} in front of everyone.`, c.id);
      break;
    }
    case 'banish': {
      c.alive = false;
      c.plotting = 0;
      reassignDeadBackers(state, rng, c.id);
      for (const o of others) {
        o.fear = clamp(o.fear + 8, 0, 100);
        if (o.rivalId === c.id) o.favor = clamp(o.favor + 5, -100, 100);
      }
      state.orders = state.orders.filter((o) => o.delegateId !== c.id);
      log(state, 'court', `You banish ${c.name}. The council watches in silence.`, c.id);
      // A powerful exile may not go quietly.
      if (rng.chance(c.power - 40)) {
        applyResources(state.resources, { warriors: -3, cohesion: -10 });
        applyResources(state.believed, { warriors: -3, cohesion: -10 });
        log(
          state,
          'coup',
          `${c.name} refuses exile. Warriors loyal to them fight before fleeing.`,
          c.id,
        );
      }
      createAppointmentPending(state, rng, c.office);
      break;
    }
  }
}

/** Stable hash of a state, for replay/determinism tests and desync detection. */
export { VENTURE_STEP };

export function hashState(state: GameState): string {
  const s = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
