import {
  ARRIVALS,
  BRIEFINGS,
  type BriefingDef,
  type ConditionDef,
  getBriefing,
  getMotivator,
  getSetPiece,
  getStandingDirective,
  SET_PIECES,
  type StandingDirectiveDef,
} from '../content/index.ts';

import {
  assignRivals,
  byId,
  CLAN_FACTIONS,
  generateCandidates,
  living,
  makeCharacter,
  makeName,
  OFFICE_TITLE,
} from './characters.ts';
import { resolveEnvironment } from './environment.ts';
import {
  buildMigrationOptions,
  currentRouteHazards,
  handleMigrationOrder,
  processTravel,
  updatePlaceDepletion,
} from './migration.ts';
import { getNeighbors, initWorld, revealPlace } from './places.ts';
import { applyResources, applyTrueEffects, resolveOrder } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { generateScoutOptions, handleScoutOrder } from './scouting.ts';
import {
  canTriggerSetPiece,
  reduceSetPieceChoice,
  resolveSetPiece,
  triggerSetPiece,
} from './setpiece.ts';
import { resolveStanding } from './standing.ts';
import { exposureText, fill, RIVAL_NAME, reportText } from './text.ts';

import type {
  Action,
  Candidate,
  Character,
  Effects,
  GameState,
  JudgedAction,
  JudgedEffects,
  LogEntry,
  LogKind,
  Office,
  OptionDef,
  Pending,
  ResourceDelta,
  ResourceKey,
  Resources,
  Treatment,
  Venture,
} from './types.ts';

export const STARTING_OFFICES: Office[] = ['elder', 'huntmaster'];
export const OFFICES: Office[] = ['elder', 'warleader', 'huntmaster', 'speaker'];
export const BACKSTORY_FLAGS = [
  'predecessor_favoured_hunter',
  'elder_owed_a_debt',
  'elder_resented_predecessor',
] as const;
export type BackstoryFlag = (typeof BACKSTORY_FLAGS)[number];

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const ATTENTION_PER_SEASON = 2;
export const BRIEFINGS_PER_SEASON = 2;
export const MAX_TURNS = 80;
export const WIN_POPULATION = 110;
export const TRIUMPH_GATHERING = 'gathering-of-clans';

export const seasonOf = (turn: number) => turn % 4;
export const yearOf = (turn: number) => Math.floor(turn / 4) + 1;

const START: Resources = { food: 120, population: 60, warriors: 10, cohesion: 55, knowledge: 10 };

function log(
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

// ---------------------------------------------------------------- briefings

export function matchesCondition(state: GameState, w: ConditionDef): boolean {
  if (w.minTurn !== undefined && state.turn < w.minTurn) return false;
  if (w.maxTurn !== undefined && state.turn > w.maxTurn) return false;
  if (w.seasons && !w.seasons.includes(seasonOf(state.turn))) return false;
  if (w.requiresFlags?.some((f) => !state.flags.includes(f))) return false;
  if (w.forbidsFlags?.some((f) => state.flags.includes(f))) return false;
  if (w.requiresTechs?.some((t) => !state.techs.includes(t))) return false;
  if (w.forbidsTechs?.some((t) => state.techs.includes(t))) return false;
  // Conditions on resources read what the leader believes, not the truth.
  const seen = state.believed;
  for (const [k, v] of Object.entries(w.below ?? {}))
    if (seen[k as keyof Resources] >= v) return false;
  for (const [k, v] of Object.entries(w.above ?? {}))
    if (seen[k as keyof Resources] <= v) return false;
  if (w.rivalAbove !== undefined && state.rivalStrength <= w.rivalAbove) return false;
  if (w.hazard !== undefined && !currentRouteHazards(state).includes(w.hazard)) return false;
  return true;
}

function eligible(state: GameState, b: BriefingDef): boolean {
  if (b.appointment) return false;
  if (b.era !== state.era) return false;
  if (b.once && state.flags.includes(`seen:${b.id}`)) return false;
  if (b.routeOptions && state.world?.travel) return false;
  if (b.scoutOptions && state.world?.travel) return false;
  if (b.scoutOptions && generateScoutOptions(state).length <= 1) return false;
  if (state.pending.some((p) => p.briefingId === b.id)) return false;
  if (!living(state).some((c) => c.office === b.presenter)) return false;
  return matchesCondition(state, b.when);
}

function drawBriefings(state: GameState, rng: Rng): void {
  // On the road, the road comes first: one hazard briefing for the route being walked.
  let nonAppointmentCount = state.pending.filter((p) => !p.candidates).length;
  if (state.world?.travel && nonAppointmentCount < BRIEFINGS_PER_SEASON) {
    const hazards = BRIEFINGS.filter((b) => b.when.hazard !== undefined && eligible(state, b)).map(
      (b) => ({ item: b, weight: b.weight }),
    );
    const hazard = rng.weighted(hazards);
    if (hazard) {
      state.pending.push({
        briefingId: hazard.id,
        instanceId: `b${state.nextId++}`,
        turn: state.turn,
      });
      nonAppointmentCount++;
    }
  }
  for (let i = nonAppointmentCount; i < BRIEFINGS_PER_SEASON; i++) {
    const pool = BRIEFINGS.filter((b) => b.when.hazard === undefined && eligible(state, b)).map(
      (b) => ({
        item: b,
        weight: b.weight,
      }),
    );
    const pick = rng.weighted(pool);
    if (!pick) break;
    const item: Pending = {
      briefingId: pick.id,
      instanceId: `b${state.nextId++}`,
      turn: state.turn,
    };
    if (pick.routeOptions) {
      item.options = buildMigrationOptions(state);
    }
    if (pick.scoutOptions) {
      item.options = generateScoutOptions(state);
    }
    state.pending.push(item);
    if (pick.once) state.flags.push(`seen:${pick.id}`);
  }
}

export function presenterOf(state: GameState, b: BriefingDef): Character | undefined {
  return (
    living(state).find((c) => c.office === b.presenter) ??
    living(state).find((c) => b.options.some((o) => o.delegates.includes(c.office))) ??
    living(state)[0]
  );
}

// ---------------------------------------------------------------- actions

export function reassignDeadBackers(state: GameState, rng: Rng, deceasedId?: string): void {
  const livingAdvisors = living(state).filter((c) => c.id !== deceasedId);
  for (const p of state.pending) {
    if (!p.candidates) continue;
    let changed = false;
    for (const cand of p.candidates) {
      const isDeadAdvisor =
        cand.backer.kind === 'advisor' &&
        (cand.backer.id === deceasedId ||
          !state.characters.some((c) => c.id === cand.backer.id && c.alive));
      if (isDeadAdvisor) {
        const usedAdvisorIds = new Set(
          p.candidates
            .filter(
              (c) =>
                c.backer.kind === 'advisor' &&
                c.backer.id !== deceasedId &&
                state.characters.some((a) => a.id === c.backer.id && a.alive),
            )
            .map((c) => c.backer.id),
        );
        const unusedLiving = livingAdvisors.filter((a) => !usedAdvisorIds.has(a.id));

        const usedFactionIds = new Set(
          p.candidates.filter((c) => c.backer.kind === 'faction').map((c) => c.backer.id),
        );
        const unusedFactions = CLAN_FACTIONS.filter((f) => !usedFactionIds.has(f.id));

        if (unusedLiving.length > 0) {
          const adv = rng.pick(unusedLiving);
          cand.backer = { kind: 'advisor', id: adv.id, name: adv.name };
        } else if (unusedFactions.length > 0) {
          const fac = rng.pick(unusedFactions);
          cand.backer = { kind: 'faction', id: fac.id, name: fac.name };
        } else if (livingAdvisors.length > 0) {
          const adv = rng.pick(livingAdvisors);
          cand.backer = { kind: 'advisor', id: adv.id, name: adv.name };
        } else {
          const fac = rng.pick([...CLAN_FACTIONS]);
          cand.backer = { kind: 'faction', id: fac.id, name: fac.name };
        }
        changed = true;
      }
    }
    if (changed && p.options) {
      for (const opt of p.options) {
        const cand = p.candidates.find((c) => c.id === opt.id);
        if (cand) {
          opt.label = `Appoint ${cand.name} (${cand.backer.name})`;
        }
      }
    }
  }
}

export function createAppointmentPending(state: GameState, rng: Rng, office: Office): void {
  if (state.pending.some((p) => p.office === office || p.briefingId === `appoint-${office}`))
    return;

  const count = rng.pick([2, 3]);
  const candidates = generateCandidates(rng, state, office, count);
  const options: OptionDef[] = candidates.map((cand) => ({
    id: cand.id,
    label: `Appoint ${cand.name} (${cand.backer.name})`,
    clarity: 100,
    difficulty: 0,
    delegates: [office],
    tempts: [],
    success: {},
    partial: {},
    failure: {},
    done: `appointed ${cand.name} as ${OFFICE_TITLE[office]}`,
  }));

  state.pending.push({
    briefingId: `appoint-${office}`,
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    options,
    candidates,
    office,
  });
}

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
export const VENTURE_STEP = 40;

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

function stepVenture(state: GameState, v: Venture, a: JudgedAction): void {
  const step =
    typeof a.progress === 'number' && Number.isFinite(a.progress)
      ? clamp(Math.trunc(a.progress), -VENTURE_STEP, VENTURE_STEP)
      : 0;
  v.progress = clamp(v.progress + step, 0, 100);
  const end =
    a.ventureEnd === 'failed'
      ? 'failed'
      : a.ventureEnd === 'done' || v.progress >= 100
        ? 'done'
        : undefined;
  if (end) finishVenture(state, v, end);
}

function finishVenture(state: GameState, v: Venture, end: 'done' | 'failed'): void {
  v.status = end;
  v.ended = state.turn;
  if (end === 'done') v.progress = 100;
  const holder = byId(state, v.holderId);
  if (holder) holder.load = Math.max(0, holder.load - 1);
  log(
    state,
    'court',
    end === 'done' ? `The venture is done: ${v.title}.` : `The venture has failed: ${v.title}.`,
    v.holderId,
  );
}

/**
 * Ventures no verdict reached this season (no Claude, or the judge could not be reached) still
 * move: the holder works on alone, slowly, as skill allows. A dead holder ends the venture.
 */
function tendVentures(state: GameState, rng: Rng): void {
  for (const v of state.ventures ?? []) {
    if (v.status !== 'active') continue;
    const holder = byId(state, v.holderId);
    if (!holder?.alive) {
      finishVenture(state, v, 'failed');
      continue;
    }
    if (state.log.some((e) => e.turn === state.turn && e.judged && e.venture === v.id)) continue;
    v.progress = clamp(
      v.progress + rng.int(1, 4) + Math.trunc(holder.traits.competence / 25),
      0,
      99,
    );
  }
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

// ---------------------------------------------------------------- season

function endSeason(state: GameState, rng: Rng): void {
  if (state.setPiece && !state.setPiece.resolution) {
    const def = getSetPiece(state.setPiece.defId);
    if (def) {
      resolveSetPiece(state, rng, def, state.setPiece);
    }
  }
  state.setPiece = undefined;
  tendVentures(state, rng);
  resolveOrders(state, rng);
  resolveStanding(state, rng);
  upkeep(state, rng);

  updatePlaceDepletion(state);
  processTravel(state, rng);
  threats(state, rng);
  resolveEnvironment(state, rng);
  arrivals(state, rng);
  if (seasonOf(state.turn) === 3) census(state, rng);
  court(state, rng);
  checkEnd(state);
  if (state.status.kind !== 'playing') return;
  state.turn++;
  for (const p of state.pending) p.turn = state.turn;
  state.attention = ATTENTION_PER_SEASON;
  log(state, 'season', `${SEASONS[seasonOf(state.turn)]} of year ${yearOf(state.turn)} begins.`);
  checkSetPieces(state, rng);
  drawBriefings(state, rng);
}

function checkSetPieces(state: GameState, rng: Rng): void {
  for (const sp of SET_PIECES) {
    if (canTriggerSetPiece(state, sp)) {
      triggerSetPiece(state, rng, sp.id);
      break;
    }
  }
}

function arrivals(state: GameState, rng: Rng): void {
  const unarrived: Office[] = ['warleader', 'speaker'];
  for (const office of unarrived) {
    if (state.characters.some((c) => c.office === office)) continue;
    if (state.pending.some((p) => p.office === office || p.briefingId === `appoint-${office}`))
      continue;
    const def = ARRIVALS.find(
      (a) => a.office === office && a.era === state.era && matchesCondition(state, a.when),
    );
    if (!def) continue;
    log(state, 'court', fill(def.logText, state));
    createAppointmentPending(state, rng, office);
  }
}

function resolveOrders(state: GameState, rng: Rng): void {
  const pending: Pending[] = [...state.pending];
  for (const p of pending) {
    if (p.candidates && p.office) {
      // Pending appointment remains vacant until an appointment order/action is made
      continue;
    }
    const b = getBriefing(p.briefingId);
    const availableOptions = p.options ?? b.options;
    let order = state.orders.find((o) => o.instanceId === p.instanceId);
    let delegate = order ? byId(state, order.delegateId) : undefined;
    if (!order || !delegate?.alive) {
      // The leader said nothing: the presenter acts on their own judgment, and gains standing.
      // On the road, the march leader handles the hazard unless the presenter is someone else's call.
      const leader =
        b.when.hazard !== undefined ? byId(state, state.world.travel?.leaderId ?? '') : undefined;
      const presenter = leader?.alive ? leader : presenterOf(state, b);
      if (!presenter) continue;
      const opt =
        availableOptions.find((o) => o.tempts.includes(presenter.motivator)) ?? availableOptions[0];
      if (!opt) continue;
      order = { instanceId: p.instanceId, optionId: opt.id, delegateId: presenter.id };
      delegate = presenter;
      presenter.power = clamp(presenter.power + 5, 0, 100);
      log(
        state,
        'court',
        `With no word from you, ${presenter.name} acted on "${fill(b.title, state)}" alone.`,
        presenter.id,
      );
    }
    const r = resolveOrder(state, rng, p, order.optionId, delegate, availableOptions);
    state.resolutions.push(r);
    handleMigrationOrder(state, r, delegate, rng);
    handleScoutOrder(state, rng, r, delegate, p, availableOptions);
    log(state, 'report', reportText(state, r, delegate, availableOptions), delegate.id);
    for (const t of r.trueEffects.techs ?? [])
      log(state, 'tech', `Your people have learned something new: ${t}.`);
  }
  state.pending = state.pending.filter((p) => p.candidates && p.candidates.length > 0);
  state.orders = [];
}

const PRODUCE = [6, 7, 8, 2];

function upkeep(state: GameState, rng: Rng): void {
  const r = state.resources;
  const season = seasonOf(state.turn);
  let produce = Math.floor((r.population * PRODUCE[season]!) / 10);
  // A season on the road produces nothing; the departure season was spent in camp (D-041).
  const travel = state.world?.travel;
  if (travel && travel.startedTurn !== state.turn) {
    produce = 0;
  } else {
    const currentPlace = state.world ? state.world.places[state.world.here] : undefined;
    if (currentPlace) {
      produce = Math.floor((produce * currentPlace.traits.game) / 50);
    }
  }
  if (season === 3 && state.techs.includes('foraging-lore'))
    produce += Math.floor(r.population / 5);
  if (season !== 3 && state.techs.includes('agriculture')) produce += Math.floor(r.population / 4);
  const eat = Math.floor((r.population * 5) / 10 + (r.warriors * 3) / 10);
  // Food rots: a little always (more without pottery), and a surplus rots faster.
  const surplus = Math.max(0, r.food - r.population * 2);
  const spoil =
    Math.floor(surplus / 5) +
    (season === 3 && !state.techs.includes('pottery') ? Math.floor(r.food / 8) : 0);
  const delta = produce - eat - spoil;
  const food = r.food + delta;
  const change: Partial<Resources> = { food: delta };
  if (food < 0) {
    change.population = -Math.ceil(-food / 3);
    change.cohesion = -6;
    log(state, 'season', 'The stores are empty. People are starving.');
  } else if (season < 3 && food > r.population) {
    change.population = Math.max(1, Math.floor(r.population / 18));
  }
  change.cohesion = (change.cohesion ?? 0) + (r.cohesion < 50 ? 1 : r.cohesion > 60 ? -1 : 0);
  const knowledge =
    1 + Math.floor((living(state).find((c) => c.office === 'elder')?.traits.competence ?? 0) / 30);
  change.knowledge = knowledge;
  applyResources(state.resources, change);
  // The leader sees the same seasonal change applied to what they believe.
  applyResources(state.believed, change);
  if (rng.chance(5)) {
    applyResources(state.resources, { food: 15 });
    applyResources(state.believed, { food: 15 });
    log(state, 'season', 'A beached whale! The gods are generous this season.');
  }
}

function threats(state: GameState, rng: Rng): void {
  state.rivalStrength = clamp(state.rivalStrength + rng.int(0, 3), 0, 999);
  const r = state.resources;
  const defense =
    Math.floor(r.warriors * (state.techs.includes('bronze') ? 1.5 : 1)) +
    (state.flags.includes('palisade') ? 10 : 0);
  if (!rng.chance(Math.max(0, Math.floor((state.rivalStrength - defense) * 0.8) + 1))) return;
  if (!state.flags.includes('rival-threat')) state.flags.push('rival-threat');
  const wl = living(state).find((c) => c.office === 'warleader');
  const repelled = defense * 10 >= state.rivalStrength * 8;
  const losses: Partial<Resources> = repelled
    ? { warriors: -rng.int(0, 2) }
    : {
        food: -Math.min(r.food, Math.floor(state.rivalStrength * 0.5)),
        population: -Math.floor(state.rivalStrength / 8),
        warriors: -rng.int(1, 2),
        cohesion: -3,
      };
  applyResources(state.resources, losses);
  state.rivalStrength = clamp(state.rivalStrength - 4, 0, 999);
  const lie =
    !repelled && wl !== undefined && rng.chance(((100 - wl.traits.honesty) * 6) / 10 + wl.fear / 3);
  const told: Partial<Resources> = lie
    ? Object.fromEntries(Object.entries(losses).map(([k, v]) => [k, Math.trunc((v ?? 0) / 3)]))
    : losses;
  applyResources(state.believed, told);
  const teller = wl ? `${wl.name} reports` : 'Survivors report';
  log(
    state,
    'threat',
    repelled
      ? `The ${RIVAL_NAME} raided at dawn. ${teller}: "We drove them off."`
      : `The ${RIVAL_NAME} raided at dawn. ${teller}: "${lie ? 'They took little. We held.' : 'They took much. We could not hold them.'}"`,
    wl?.id,
  );
  if (lie && wl) {
    state.resolutions.push({
      turn: state.turn,
      instanceId: `raid${state.turn}`,
      briefingId: 'rival-raid-plan',
      orderedOptionId: 'raid',
      executedOptionId: 'raid',
      delegateId: wl.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'partial',
      lied: true,
      trueEffects: { resources: losses },
      reportedEffects: { resources: told },
      exposed: false,
    });
  }
}

function census(state: GameState, rng: Rng): void {
  const diffs = (Object.keys(state.resources) as (keyof Resources)[])
    .map((k) => [k, state.resources[k] - state.believed[k]] as const)
    .filter(([, d]) => d !== 0);
  if (diffs.length) {
    const text = diffs.map(([k, d]) => `${k} ${d > 0 ? '+' : ''}${d}`).join(', ');
    log(state, 'census', `The winter count differs from what you were told: ${text}.`);
  } else {
    log(state, 'census', 'The winter count matches what you were told.');
  }
  state.believed = { ...state.resources };
  for (const r of state.resolutions) {
    if (r.exposed || !(r.lied || r.diverted)) continue;
    if (!rng.chance(55)) continue;
    r.exposed = true;
    const targetPlaceId = r.orderedOptionId.startsWith('scout:')
      ? r.orderedOptionId.slice(6)
      : r.executedOptionId.startsWith('scout:')
        ? r.executedOptionId.slice(6)
        : undefined;
    if (targetPlaceId && state.world?.believed[targetPlaceId]) {
      state.world.believed[targetPlaceId].exposed = true;
    }
    const c = byId(state, r.delegateId);
    if (c) {
      if (r.lied) c.perceived.honesty = clamp(c.perceived.honesty - 15, 0, 100);
      if (r.diverted) c.perceived.loyalty = clamp(c.perceived.loyalty - 12, 0, 100);
    }
    log(state, 'census', exposureText(state, r, c), c?.id);
  }
}

function court(state: GameState, rng: Rng): void {
  const council = living(state);

  const heavyLoad = council.some((c) => c.load >= 3);

  // Passed-over rivals lose favor when their rival is heavily loaded
  for (const c of council) {
    if (c.load === 0 && c.rivalId) {
      const rival = byId(state, c.rivalId);
      if (rival?.alive && rival.load >= 2) {
        c.favor = clamp(c.favor - 4, -100, 100);
        log(state, 'court', `${c.name} resents ${rival.name}'s favour with you.`, c.id);
      }
    }
  }

  // Fatigue accumulation, burnout, and rest recovery
  for (const c of council) {
    if (c.load > c.capacity) {
      const prevFatigue = c.fatigue;
      c.fatigue = clamp(c.fatigue + 25, 0, 100);
      c.idleSeasons = 0;
      if (c.fatigue >= 75 || (prevFatigue >= 25 && c.fatigue >= 50)) {
        c.burnout = true;
        c.traits.loyalty = clamp(c.traits.loyalty - 5, 0, 100);
        log(state, 'court', `${c.name} has burned out from exhaustion and strain.`, c.id);
      }
    } else if (c.load === 0) {
      c.fatigue = clamp(c.fatigue - 35, 0, 100);
      c.idleSeasons += 1;
      if (c.idleSeasons >= 2 || (c.idleSeasons >= 1 && c.fatigue === 0)) {
        if (c.burnout) {
          c.burnout = false;
          log(state, 'court', `${c.name} has rested and recovered from burnout.`, c.id);
        }
      }
    } else {
      c.idleSeasons = 0;
    }
  }

  // Advisors idle for 3+ seasons lose skill and interest
  for (const c of council) {
    if (c.idleSeasons >= 3) {
      c.traits.competence = clamp(c.traits.competence - 1, 0, 100);
      c.traits.loyalty = clamp(c.traits.loyalty - 2, 0, 100);
    }
  }

  // Decay load at season end
  for (const c of council) {
    c.load = Math.max(0, Math.floor(c.load / 2));
  }

  for (const c of council) {
    const target = 50 + c.favor / 2;
    c.traits.loyalty = clamp(c.traits.loyalty + Math.sign(target - c.traits.loyalty), 0, 100);
    c.fear = clamp(c.fear - 2 + (heavyLoad ? 2 : 0), 0, 100);
    if (c.power > 20) c.power = clamp(c.power - 1, 0, 100);
    c.favor = clamp(c.favor - Math.sign(c.favor) * 2, -100, 100);
    if (c.power > 50 && rng.chance(30)) c.traits.ambition = clamp(c.traits.ambition + 1, 0, 100);

    const mDef = getMotivator(c.motivator);
    if (!mDef.canPlot) {
      c.plotting = 0;
    } else {
      const discontent =
        c.traits.ambition + c.power / 2 - c.traits.loyalty - c.fear / 2 - c.favor / 4;
      if (c.plotting === 0) {
        if (discontent > 30 && rng.chance(Math.min(25, (discontent - 30) / 2))) c.plotting = 1;
      } else if (discontent < 15 && rng.chance(50)) {
        c.plotting = 0;
      } else {
        c.plotting++;
      }
    }
  }

  // Whispers: true warnings from the loyal and honest, false ones from ambitious rivals.
  for (const plotter of council.filter((c) => c.plotting > 0)) {
    for (const informant of council) {
      if (informant.id === plotter.id || informant.plotting > 0) continue;
      if (informant.traits.honesty >= 50 && informant.traits.loyalty >= 50 && rng.chance(35)) {
        log(
          state,
          'whisper',
          `${informant.name} whispers: "${plotter.name} meets with armed men after dark."`,
          informant.id,
          plotter.id,
        );
        break;
      }
    }
  }
  for (const c of council) {
    const rival = c.rivalId ? byId(state, c.rivalId) : undefined;
    if (!rival?.alive || rival.plotting > 0 || c.traits.ambition < 60) continue;
    if (rng.chance(8))
      log(
        state,
        'whisper',
        `${c.name} whispers: "Watch ${rival.name}. They speak against you."`,
        c.id,
        rival.id,
      );
  }

  // Coups.
  for (const plotter of council.filter((c) => c.plotting >= 4 && c.alive)) {
    const loyal = council.filter(
      (c) => c.id !== plotter.id && c.alive && c.plotting === 0 && c.traits.loyalty >= 50,
    );
    const defense =
      30 +
      Math.floor(state.resources.cohesion / 4) +
      loyal.reduce((s, c) => s + Math.floor(c.power / 2), 0);
    const attack = plotter.power + rng.int(0, 30) + (plotter.office === 'warleader' ? 10 : 0);
    if (attack > defense) {
      state.status = {
        kind: 'lost',
        reason: `${plotter.name} seized power. Your council did not save you.`,
      };
      log(
        state,
        'coup',
        `${plotter.name} and their followers come for you in the night. You are overthrown.`,
        plotter.id,
      );
      return;
    }
    plotter.alive = false;
    plotter.plotting = 0;
    reassignDeadBackers(state, rng, plotter.id);
    for (const c of council) c.fear = clamp(c.fear + 10, 0, 100);
    log(
      state,
      'coup',
      `${plotter.name} tried to seize power and failed. They are dead.`,
      plotter.id,
    );
    createAppointmentPending(state, rng, plotter.office);
  }
}

function checkEnd(state: GameState): void {
  if (state.status.kind !== 'playing') return;
  const r = state.resources;
  if (
    state.flags.includes('clans-joined') &&
    r.population >= WIN_POPULATION &&
    !state.triumphs.some((t) => t.id === TRIUMPH_GATHERING)
  ) {
    state.triumphs.push({ id: TRIUMPH_GATHERING, turn: state.turn });
    state.activeTriumph = TRIUMPH_GATHERING;
    log(state, 'era', `The clans unite under ${state.leaderName}. A chiefdom is born.`);
  }

  if (r.population < 15) {
    state.status = { kind: 'lost', reason: 'Too few of your people remain. The tribe is no more.' };
  } else if (r.cohesion <= 0) {
    state.status = {
      kind: 'lost',
      reason: 'The families drift apart to other fires. Your tribe has scattered.',
    };
  }
  if (state.status.kind === 'lost') log(state, 'era', state.status.reason);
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
