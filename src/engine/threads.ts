// Open threads with clocks (#178, part of #170). A thread is a lead the chief opened that will
// come back: its clock fills season by season, and when full it returns as a matter. Ignoring
// that matter costs its stored penalty. All numbers are integers; ticking draws from the engine
// Rng only when threads exist, so games without threads replay exactly as before.

import { BRIEFINGS, CLANS, type OptionDef } from '../content/index.ts';
import { byId, living } from './characters.ts';
import { applyClanEffect } from './clans.ts';
import { capJudged, JUDGED_CAP } from './judged.ts';
import { log } from './log.ts';
import { openParley } from './parley.ts';
import { applyResources, applyTrueEffects } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import type { GameState, JudgedEffects, Resolution, Thread, ThreadEnd } from './types.ts';

/** Briefing id of a pending that is a thread come back. No content briefing has this id. */
export const THREAD_BRIEFING = 'thread';
/** Chance, in percent, that an open thread's clock moves one step at a season's end. */
export const THREAD_TICK_PCT = 60;
export const THREAD_SIZE_MIN = 4;
export const THREAD_SIZE_MAX = 6;
/** Threads (open or ended) the state keeps. */
export const THREADS_KEPT = 24;
/** What ignoring a thread costs when its opener named nothing: a little goodwill and food. */
export const DEFAULT_THREAD_PENALTY: JudgedEffects = { resources: { cohesion: -3, food: -5 } };

/** How many threads may be open at once. Grows with the council (later, with polity stage). */
export function openThreadLimit(state: GameState): number {
  const seats = living(state).length;
  return 3 + Math.floor(Math.max(0, seats - 4) / 2);
}

export type Closeness = 'quiet' | 'stirring' | 'close';

/** How near a thread is to coming back, in words. The numbers are never shown. */
export function threadCloseness(t: Pick<Thread, 'clock'>): Closeness {
  const { filled, size } = t.clock;
  if (filled * 3 < size) return 'quiet';
  if (filled * 3 < size * 2) return 'stirring';
  return 'close';
}

const clip = (s: unknown, n: number) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

/** Caps a penalty within the judged limits, keeping only the numbers that change. */
export function capPenalty(fx: JudgedEffects | undefined): JudgedEffects {
  const c = capJudged(fx ?? {}, JUDGED_CAP);
  const out: JudgedEffects = {};
  const res = Object.fromEntries(Object.entries(c.resources ?? {}).filter(([, v]) => v));
  if (Object.keys(res).length) out.resources = res;
  if (c.rivalStrength) out.rivalStrength = c.rivalStrength;
  const d = Object.fromEntries(Object.entries(c.delegate ?? {}).filter(([, v]) => v));
  if (Object.keys(d).length) out.delegate = d;
  return out;
}

const open = (state: GameState) => (state.threads ?? []).filter((t) => t.status === 'open');
const size = (n: unknown) =>
  clamp(Math.trunc(Number(n) || THREAD_SIZE_MIN), THREAD_SIZE_MIN, THREAD_SIZE_MAX);

export function openThread(
  state: GameState,
  a: {
    title: string;
    stakes: string;
    size: number;
    about: string[];
    penalty?: JudgedEffects;
    clan?: string;
    clanId?: string;
  },
): boolean {
  const title = clip(a.title, 80);
  const stakes = clip(a.stakes, 300);
  if (!title || !stakes) return false;
  if (open(state).length >= openThreadLimit(state)) return false;
  if (open(state).some((t) => t.title.toLowerCase() === title.toLowerCase())) return false;
  const about = [...new Set((a.about ?? []).map(String))];
  if (about.some((id) => !byId(state, id)?.alive)) return false;
  if (a.clan !== undefined && !state.clans.truth[a.clan]) return false;
  const penalty = capPenalty(a.penalty);
  const t: Thread = {
    id: `t${state.nextId++}`,
    title,
    stakes,
    about,
    ...(a.clan ? { clan: a.clan } : {}),
    opened: state.turn,
    clock: { filled: 0, size: size(a.size) },
    status: 'open',
    penalty: Object.keys(penalty).length ? penalty : DEFAULT_THREAD_PENALTY,
    escalations: 0,
    // Only a clan the band has met can be a lead's other party (#238).
    ...(a.clanId && state.clans.met.includes(a.clanId) ? { clanId: a.clanId } : {}),
  };
  state.threads = keep([...(state.threads ?? []), t]);
  return true;
}

/** Keeps every live thread and only the newest ended ones, up to THREADS_KEPT in all. */
function keep(list: Thread[]): Thread[] {
  const live = (t: Thread) => t.status === 'open' || t.status === 'fired';
  const room = Math.max(0, THREADS_KEPT - list.filter(live).length);
  const ended = room ? list.filter((t) => !live(t)).slice(-room) : [];
  return list.filter((t) => live(t) || ended.includes(t));
}

/** A verdict slows a thread down or speeds it up, by at most two steps. */
export function tickThread(state: GameState, id: string, by: number): boolean {
  const t = open(state).find((x) => x.id === id);
  if (!t || !Number.isFinite(by)) return false;
  t.clock.filled = clamp(t.clock.filled + clamp(Math.trunc(by), -2, 2), 0, t.clock.size);
  return true;
}

export function endThread(state: GameState, id: string, outcome: ThreadEnd): boolean {
  const t = state.threads?.find((x) => x.id === id);
  if (!t) return false;
  const live = t.status === 'open' || t.status === 'fired';
  // A come-back matter just answered (this season) or ignored (last season's end) has resolved
  // the thread, but the outcome may still make it grow worse: it can escalate, not end again.
  const justEnded = t.status === 'resolved' && t.ended !== undefined && t.ended >= state.turn - 1;
  if (outcome === 'resolved' || outcome === 'faded') {
    if (!live) return false;
    t.status = outcome;
    // Making it good with the clan is remembered: a gift of goodwill, scaled by the doctrine.
    if (t.clan && outcome === 'resolved')
      applyClanEffect(state, t.clan, { kind: 'gift', weight: 4 });
  } else if (outcome && typeof outcome === 'object' && 'escalate' in outcome) {
    if (!live && !justEnded) return false;
    const stakes = clip(outcome.escalate.stakes, 300);
    if (!stakes) return false;
    // Escalation re-opens the same thread, so it never counts against the limit.
    t.status = 'open';
    t.stakes = stakes;
    t.clock = { filled: 0, size: size(outcome.escalate.size) };
    t.escalations++;
    t.penalty = capPenalty(scale(t.penalty, 3, 2));
    delete t.ended;
  } else return false;
  state.pending = state.pending.filter((p) => p.threadId !== t.id);
  return true;
}

function scale(fx: JudgedEffects, num: number, den: number): JudgedEffects {
  const m = (v: number | undefined) => (v ? Math.trunc((v * num) / den) : v);
  const res: Record<string, number> = {};
  for (const [k, v] of Object.entries(fx.resources ?? {})) res[k] = m(v) ?? 0;
  return {
    resources: res,
    ...(fx.rivalStrength ? { rivalStrength: m(fx.rivalStrength) } : {}),
    ...(fx.delegate
      ? {
          delegate: {
            power: m(fx.delegate.power),
            loyalty: m(fx.delegate.loyalty),
            favor: m(fx.delegate.favor),
          },
        }
      : {}),
  };
}

/** Stores model-written text on a thread's come-back matter. Refuses bad or empty text. */
export function setThreadText(
  state: GameState,
  a: { instanceId: string; presenterId?: string; situation: string; ways: string[] },
): boolean {
  const p = state.pending.find((x) => x.instanceId === a.instanceId && x.threadId);
  if (!p) return false;
  const situation = clip(a.situation, 600);
  if (!situation) return false;
  const ways = (Array.isArray(a.ways) ? a.ways : [])
    .map((w) => clip(w, 160))
    .filter(Boolean)
    .slice(0, 3);
  const presenter = a.presenterId ? byId(state, a.presenterId) : undefined;
  p.threadText = {
    ...(presenter?.alive ? { presenterId: presenter.id } : {}),
    situation,
    ways,
  };
  return true;
}

/** Each open thread's clock moves one step with THREAD_TICK_PCT chance. */
export function tickThreads(state: GameState, rng: Rng): void {
  for (const t of open(state))
    if (rng.chance(THREAD_TICK_PCT)) t.clock.filled = Math.min(t.clock.size, t.clock.filled + 1);
}

/** A full clock fires: the thread comes back as a matter, settled only the chief's own way. */
export function fireThreads(state: GameState): void {
  for (const t of open(state)) {
    if (t.clock.filled < t.clock.size) continue;
    // A lead with a clan comes back as a face-to-face meet when one can be held (#238).
    // The thread stays fired until the meet is answered; ignoring the meet costs its penalty.
    t.status = 'fired';
    if (t.clanId && openParley(state, t.clanId, 'thread', t.id)) continue;
    state.pending.push({
      briefingId: THREAD_BRIEFING,
      instanceId: `b${state.nextId++}`,
      turn: state.turn,
      threadId: t.id,
    });
  }
}

/** What neglecting a fired thread costs: its penalty lands, the thread ends, the chief hears. */
export function biteThread(state: GameState, t: Thread): void {
  const fx = capJudged(t.penalty, JUDGED_CAP);
  const who = t.about.map((id) => byId(state, id)).find((c) => c?.alive);
  if (who) applyTrueEffects(state, who, fx);
  else {
    applyResources(state.resources, fx.resources);
    state.rivalStrength = clamp(state.rivalStrength + (fx.rivalStrength ?? 0), 0, 999);
  }
  // The chief hears of the loss: it happens in plain sight.
  applyResources(state.believed, fx.resources);
  t.status = 'resolved';
  t.ended = state.turn;
  // A clan that was left waiting remembers it.
  if (t.clan) applyClanEffect(state, t.clan, { kind: 'insult', weight: 6 });
  log(state, 'court', `Left unanswered, it came to cost you: ${t.title}.`, who?.id);
}

/**
 * A fired thread whose matter is still unsettled at season's end bites, then is resolved. A
 * clan meet counts as answered only if the chief ordered something other than leaving (#238).
 */
export function ignoreFiredThreads(state: GameState): void {
  for (const t of state.threads ?? []) {
    if (t.status !== 'fired') continue;
    const matter = (p: { threadId?: string; parley?: { threadId?: string } }) =>
      p.threadId === t.id || p.parley?.threadId === t.id;
    if (!state.pending.some(matter)) continue;
    const meet = state.pending.find((p) => p.parley?.threadId === t.id);
    const order = meet ? state.orders.find((o) => o.instanceId === meet.instanceId) : undefined;
    if (order && order.optionId !== 'leave') continue;
    state.pending = state.pending.filter((p) => !matter(p));
    biteThread(state, t);
  }
}

/**
 * The unresolved tail a settlement leaves. An ordered option leaves its own. An own-words
 * settlement leaves the tail of the listed option the judge said it amounts to; without one, a
 * settlement that was not a clean success leaves the matter's first tail.
 */
function opensOf(r: Resolution): OptionDef['opens'] {
  const options = BRIEFINGS.find((b) => b.id === r.briefingId)?.options ?? [];
  if (r.executedOptionId !== 'own-way')
    return options.find((o) => o.id === r.executedOptionId)?.opens;
  if (r.nearestOptionId) return options.find((o) => o.id === r.nearestOptionId)?.opens;
  return r.outcome === 'success' ? undefined : options.find((o) => o.opens)?.opens;
}

/**
 * Clan seeds settled in an unresolved way (a refused marriage, an unanswered insult, an unpaid
 * debt: the option's `opens`) get a thread about that clan, with the speaker as its `about`.
 * Player path only: bots never send this action, so they never open clan threads (decision
 * 2026-11-30-open-threads). Each settlement opens at most one thread. True if any opened.
 */
export function openClanThreads(state: GameState): boolean {
  let opened = false;
  const speaker = living(state).find((c) => c.office === 'speaker');
  for (const r of state.resolutions) {
    if (!r.clanId || r.threadOpened || r.standing || r.turn < state.turn - 2) continue;
    const opens = opensOf(r);
    if (!opens) continue;
    r.threadOpened = true;
    const name = CLANS.find((c) => c.id === r.clanId)?.name ?? 'a neighbouring clan';
    const said = (s: string) => s.replaceAll('{clan}', name);
    const ok = openThread(state, {
      title: said(opens.title),
      stakes: said(opens.stakes),
      size: opens.size,
      about: speaker ? [speaker.id] : [],
      clan: r.clanId,
    });
    opened = opened || ok;
  }
  return opened;
}

/** Food it costs to make amends with a clan offline (no model to carry the chief's own words). */
export const CLAN_AMENDS_FOOD = 8;

/**
 * The offline way to answer a clan thread that has come back: send word and meat. The thread ends
 * resolved, which the clan remembers as a gift (`endThread`). False unless it is a fired clan thread.
 */
export function settleClanThread(state: GameState, id: string): boolean {
  const t = state.threads?.find((x) => x.id === id);
  if (!t?.clan || t.status !== 'fired') return false;
  applyResources(state.resources, { food: -CLAN_AMENDS_FOOD });
  applyResources(state.believed, { food: -CLAN_AMENDS_FOOD });
  if (!endThread(state, id, 'resolved')) return false;
  t.ended = state.turn;
  log(state, 'court', `You sent word and meat to settle it: ${t.title}.`);
  return true;
}
