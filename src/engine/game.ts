import {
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
import { applyResources } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { endSeason } from './season.ts';
import { reduceSetPieceChoice } from './setpiece.ts';
import type {
  Action,
  Candidate,
  Character,
  GameState,
  Office,
  Pending,
  Resources,
  Treatment,
} from './types.ts';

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
    case 'appoint': {
      const p = state.pending.find((x) => x.instanceId === action.instanceId);
      if (!p?.candidates || !p.office) return prev;
      const cand = p.candidates.find((c) => c.id === action.candidateId);
      if (!cand) return prev;
      appointCandidate(state, rng, p, cand);
      break;
    }
    case 'cancelOrder':
      state.orders = state.orders.filter((o) => o.instanceId !== action.instanceId);
      break;
    case 'treat': {
      const c = byId(state, action.characterId);
      if (!c?.alive || state.attention <= 0) return prev;
      if (action.treatment === 'reward' && state.believed.food < 10) return prev;
      state.attention--;
      treat(state, rng, c, action.treatment);
      break;
    }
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
export function hashState(state: GameState): string {
  const s = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
