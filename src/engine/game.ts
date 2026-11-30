import {
  addMemory,
  createMemory,
  getBriefing,
  getMotivator,
  getQuirkModifiers,
  getStandingDirective,
  type StandingDirectiveDef,
} from '../content/index.ts';
import { drawBriefings, eligible, matchesCondition, presenterOf } from './briefings.ts';
import { assignRivals, byId, living, makeCharacter, makeName } from './characters.ts';
import { applyJudged } from './judged.ts';
import {
  appointCandidate,
  createAppointmentPending,
  reassignDeadBackers,
  removeCharacter,
} from './lifecycle.ts';
import {
  ATTENTION_PER_SEASON,
  BRIEFINGS_PER_SEASON,
  log,
  MAX_TURNS,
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
import { endThread, openThread, setThreadText, tickThread } from './threads.ts';
import type { Action, Character, GameState, Office, Resources, Treatment } from './types.ts';
import { dropVenture, startVenture } from './ventures.ts';

export {
  ATTENTION_PER_SEASON,
  appointCandidate,
  BRIEFINGS_PER_SEASON,
  createAppointmentPending,
  drawBriefings,
  eligible,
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
      // A thread come back has no options: it is settled only the chief's own way (#178).
      if (!p || p.threadId) return prev;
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
      if (!state.orders.some((o) => o.instanceId === action.instanceId)) return prev;
      state.orders = state.orders.filter((o) => o.instanceId !== action.instanceId);
      break;
    case 'record': {
      const text = String(action.text ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, CHRONICLE_TEXT);
      if (!text) return prev;
      const about = action.about ?? [];
      if (about.some((id) => !state.characters.some((c) => c.id === id))) return prev;
      const chronicle = state.chronicle ?? [];
      if (chronicle.filter((e) => e.turn === state.turn).length >= CHRONICLE_PER_SEASON)
        return prev;
      if (chronicle.some((e) => e.text.toLowerCase() === text.toLowerCase())) return prev;
      state.chronicle = [
        ...chronicle,
        { turn: state.turn, text, ...(about.length ? { about: [...about] } : {}) },
      ].slice(-CHRONICLE_KEEP);
      break;
    }
    case 'judged':
      if (!applyJudged(state, action, rng)) return prev;
      break;
    case 'startVenture':
      if (!startVenture(state, action)) return prev;
      break;
    case 'dropVenture':
      if (!dropVenture(state, action.id)) return prev;
      break;
    case 'openThread':
      if (!openThread(state, action)) return prev;
      break;
    case 'tickThread':
      if (!tickThread(state, action.id, action.by)) return prev;
      break;
    case 'endThread':
      if (!endThread(state, action.id, action.outcome)) return prev;
      break;
    case 'setThreadText':
      if (!setThreadText(state, action)) return prev;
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
    case 'setMatterText': {
      const p = state.pending.find((x) => x.instanceId === action.instanceId);
      if (!p) return prev;
      const fields = [action.title, action.opening, action.situation];
      if (fields.some((f) => typeof f !== 'string' || f.trim() === '' || f.length > 600))
        return prev;
      p.composedText = {
        title: action.title,
        opening: action.opening,
        situation: action.situation,
      };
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
  const qMods = getQuirkModifiers(c.quirks);
  switch (t) {
    case 'praise': {
      const favorBonus = mDef.praiseReaction?.favorBonus ?? 0;
      const loyaltyBonus = mDef.praiseReaction?.loyaltyBonus ?? 0;
      c.favor = clamp(c.favor + 10 + favorBonus, -100, 100);
      c.traits.loyalty = clamp(c.traits.loyalty + 3 + loyaltyBonus, 0, 100);
      c.fear = clamp(c.fear - 3, 0, 100);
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
  // Second opinions are a pure function of seed and matter id, so they add nothing to a replay hash.
  const s = JSON.stringify({
    ...state,
    talkMemory: undefined,
    pending: state.pending.map((p) => ({ ...p, opinions: undefined })),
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
