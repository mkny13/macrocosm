// The season's free-form orders, judged by a language model and applied by the engine within
// hard caps (the `judged` action, D-046). The judge sees the truth: each advisor's real skill,
// honesty and aims, their objection if they had one, and a roll of fortune from the page so
// that outcomes do not lean on the model's taste for happy endings.

import { getBriefing, getIntent } from '../content/index.ts';
import {
  type Action,
  type Character,
  type Effects,
  fill,
  type GameState,
  getMotivator,
  JUDGED_CAP,
  type JudgedAction,
  type JudgedEffects,
  matterLimits,
  OFFICE_TITLE,
  type Outcome,
  officeTitle,
  openThreadLimit,
  PARLEY_CLAN_CAP,
  THREAD_SIZE_MAX,
  THREAD_SIZE_MIN,
  VENTURE_STEP,
} from '../engine/index.ts';
import type { FreeOrder } from './audience.ts';
import { parleyBlock } from './foreignPersona.ts';
import { voiceOf } from './persona.ts';
import { threadsText } from './threadMatter.ts';

export interface JudgeInput {
  order: FreeOrder;
  fortune: number;
}

const OUTCOMES: Outcome[] = ['success', 'partial', 'failure'];

function advisorLine(state: GameState, c: Character): string {
  const t = c.traits;
  const m = getMotivator(c.motivator);
  return `${c.name}, ${officeTitle(c.office)}: skill ${t.competence}/100, loyalty ${t.loyalty}/100, honesty ${t.honesty}/100, ambition ${t.ambition}/100, driven by ${m.name}${c.plotting > 0 ? ', secretly plotting against the chief' : ''}${c.burnout ? ', exhausted' : c.fatigue > 50 ? ', tired' : ''}. Voice: ${voiceOf(state, c)}`;
}

function fxText(fx: Effects | undefined): string {
  if (!fx) return 'nothing';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(fx.resources ?? {}))
    if (v) parts.push(`${k} ${v > 0 ? '+' : ''}${v}`);
  if (fx.rivalStrength) parts.push(`rival ${fx.rivalStrength > 0 ? '+' : ''}${fx.rivalStrength}`);
  return parts.length ? parts.join(', ') : 'nothing';
}

/** The matter an own-way order settles: the situation, the known ways for scale, the limits. */
function matterBlock(state: GameState, order: FreeOrder): string {
  const p = state.pending.find((x) => x.instanceId === order.matterId);
  if (!p) return '';
  if (p.threadId) {
    const t = state.threads?.find((x) => x.id === p.threadId);
    return `The chief answered, THEIR OWN WAY, a lead that has come back: ${t?.title ?? 'an old matter'}. At stake: ${t?.stakes ?? 'unknown'}. ${p.threadText?.situation ?? ''}
  Judge the whole outcome as the chief ordered it. Answered well, the trouble ends; answered badly, it may cost more than the neglect would have. The usual limits hold.`;
  }
  const b = getBriefing(p.briefingId);
  const options = p.options ?? b.options;
  const lim = matterLimits(options);
  const parley = p.parley
    ? `\n${parleyBlock(state, p)}\n  Judge how the meet went, as the other chief would truly feel it. Set "clan" to what their people come to remember: {"kind": "gift" | "debt" | "insult" | "raid" | "marriage", "weight": -${PARLEY_CLAN_CAP} to ${PARLEY_CLAN_CAP}}; it moves only this clan. Set "left": true only when the chief's order is to walk away or end the meet without speaking to the other chief. Set "end_thread" to the id of an open thread with this clan if the meet settles it. The lead this very meet comes of (if one is named above) is settled by the game itself when the chief speaks with them, so never name it in end_thread. A thread you open from this order is with this clan.`
    : '';
  const nearest =
    p.clanId && !p.parley
      ? `\n  This matter is with a neighbouring clan. Also set "nearest_option" to the id (in square brackets above) of the known way the chief's words most amount to: a refusal is the refusing way even if it offers something else in its place.`
      : '';
  return `The chief settled a whole matter THEIR OWN WAY, in place of the known ways. The matter: ${fill(b.title, state, undefined, p.clanId)}. ${fill(b.body, state, undefined, p.clanId)}
  For scale only, the known ways and what they bring (success / partial / failure):
${options.map((o) => `    - ${p.clanId && !p.parley ? `[${o.id}] ` : ''}${fill(o.label, state, undefined, p.clanId)}: ${fxText(o.success)} / ${fxText(o.partial)} / ${fxText(o.failure)}`).join('\n')}
  Judge the whole outcome of the matter as the chief ordered it: what it gains, what it costs, and what doing nothing about the matter's own trouble would cost. A sound plan of the chief's own can do as well as the best known way; a poor one can do worse than the worst. Limits for this order: food ${lim.food}, people ${lim.population}, fighters ${lim.warriors}, cohesion ${lim.cohesion}, knowledge ${lim.knowledge}, rival ${lim.rivalStrength}, the advisor's loyalty, favor and power ${lim.delegate}.${parley}${nearest}`;
}

/** A venture's season step: what it is, how far it has come, and how to judge this season. */
function ventureBlock(state: GameState, order: FreeOrder): string {
  const v = state.ventures?.find((x) => x.id === order.ventureId);
  if (!v) return '';
  const seasons = state.turn - v.since + 1;
  return `A VENTURE the chief began in their own words, in its season ${seasons}: "${v.title}". Goal: ${v.goal}. Progress so far: ${v.progress} of 100.
  Judge only THIS season's step. Set "progress" from -${VENTURE_STEP} (a setback) to ${VENTURE_STEP}; most ventures take three to six seasons, small ones fewer, grand ones more. A venture costs while it runs (food, hands, goodwill) and may bring gains along the way. Set "venture_end" to "done" only when the goal is truly met, or "failed" when it collapses or becomes impossible; otherwise leave it out.`;
}

export function buildJudgePrompt(
  state: GameState,
  items: JudgeInput[],
  opts: { recall?: boolean } = {},
): string {
  const r = state.resources;
  const lines = items.map(({ order, fortune }) => {
    const c = state.characters.find((x) => x.id === order.advisorId);
    // Time is the real limit (#166): an advisor given several tasks at once is stretched.
    const others = items.filter(
      (x) => x.order.advisorId === order.advisorId && x.order.id !== order.id,
    ).length;
    const scout = order.scoutPlaceId
      ? `This is a scouting order toward ${state.world.places[order.scoutPlaceId]?.name ?? 'unexplored ground'}: unless it fails, the place goes on the chief's map as the scout reports it.\n  `
      : '';
    const load = others
      ? `${c?.name ?? 'This advisor'} was given ${others} other task(s) this season as well: stretched thin, each is likelier to go badly.\n  `
      : '';
    const context = order.ventureId
      ? `${ventureBlock(state, order)}\n  `
      : order.ownCourse
        ? `${matterBlock(state, order)}\n  `
        : order.optionLabel
          ? `On a matter, the chief chose the course "${order.optionLabel}". The game resolves that course itself; judge ONLY what the chief's extra words add to it or change about it, not the course's own results.\n  `
          : '';
    const why = order.intent ? `\n  The chief's why: to ${getIntent(order.intent).label}.` : '';
    return `- order_id "${order.id}"
  Given to: ${c ? advisorLine(state, c) : 'someone now gone'}
  ${context}${scout}${load}The chief's words: "${order.instructions}"${why}${order.objection ? `\n  The advisor objected: "${order.objection}". The chief insisted.` : ''}
  Fortune roll: ${fortune} of 100 (low is bad luck, high is good luck).`;
  });
  const caps = JUDGED_CAP;
  return `You are the hidden judge of a strategy game set about 12,000 years ago among Levantine foragers (no metal, no farming, no writing, no horses). The chief gave orders in their own words this season. Decide what really happened with each, fairly and without favor, then write what the advisor reports.

WHAT HAS PASSED (keep to these facts)
${(state.chronicle ?? []).map((e) => `- ${e.text}`).join('\n') || '- Nothing yet.'}

THE BAND NOW (true numbers)
Food ${r.food}, people ${r.population}, fighters ${r.warriors}, cohesion ${r.cohesion}/100, knowledge ${r.knowledge}. The rival band's strength is ${state.rivalStrength}.

OPEN THREADS (leads still running; each comes back as a matter when its time is up)
${threadsText(state)}

ORDERS
${lines.join('\n')}

HOW TO JUDGE
- Ask whether the order is possible at all in this world and season. Impossible or absurd orders fail, and may cost something (food, cohesion, the advisor's goodwill).
- Skill and the fortune roll decide most of it. A skilled advisor with a fair roll usually succeeds; a clumsy one with a bad roll usually fails. A disloyal or plotting advisor may do the work badly on purpose or bend it to their own ends.
- You are a good game master, not a dice machine. You may set the fortune roll aside when the story or the fun is better for it: a bold or clever plan that deserves to land, a fine moment, a long setup paying off, or the other way, a dramatic setback that makes a better tale than easy luck. Bend it rarely, in either direction, and never merely to spare the chief a loss. When you do, say why in "bent" (a few words); otherwise leave "bent" out. The limits below always hold.
- An objection matters. If the advisor's warning was sound, the order is more likely to go wrong, and if it does they feel proven right. If the warning was only self-serving, it may succeed anyway, and they lose face.
- When an order carries a why, weigh whether the way chosen and the advisor's objection serve that why, but an intent never makes the impossible possible and caps still hold.
- Nothing comes from nothing. Rationing, waiting or care cannot add food; only hunting, gathering, trade or luck can. Count costs before gains.
- Effects are small and concrete. Most orders move one or two numbers. Orders that settle a matter their own way have the limits given with them; for all others, never more than: food ${caps.food}, people ${caps.population}, fighters ${caps.warriors}, cohesion ${caps.cohesion}, knowledge ${caps.knowledge}, rival ${caps.rivalStrength}, and the advisor's loyalty, favor and power ${caps.delegate} each, up or down. Costs are real: hunting parties eat, raids bleed, demands sour moods. The game enforces these limits whatever you write.
${opts.recall ? '- If an order names a person, place, promise or past talk you cannot see here, look it up with the recall tool before judging. "nothing known" means the band knows nothing of it.\n' : ''}- remember (optional): one short sentence of lasting fact this outcome establishes that the game would not otherwise know (a new place found, a debt owed, a feud begun, a custom set). Leave it out when nothing lasting comes of it.
- The report is what the advisor tells the chief, in the advisor's own voice, one to three sentences, starting with their name and a colon. An honest advisor reports the truth. A dishonest one inflates success or hides failure, and then reported_effects differ from true_effects. Truthful reports have reported_effects equal to the resource part of true_effects.

- open_thread (optional): when an order starts something with a long tail that will come back later (a spy sent, a feast promised, a watch set, a debt taken on), open a thread: {"title": "a few words", "stakes": "one sentence: what happens if it is neglected", "size": ${THREAD_SIZE_MIN}-${THREAD_SIZE_MAX} (seasons-ish until it returns; bigger is later), "about": [advisor_ids it concerns] (optional), "penalty": {"food": 0, "cohesion": 0, "rival": 0, ...} (optional: what neglect costs, sized to the stakes, within the same limits; a small loss if left out)}. Most orders open none. At most ${openThreadLimit(state)} threads can be open; the game refuses more.
- thread_ticks (optional): [{"id": "<thread_id>", "by": -2 to 2}] only when this verdict truly touches an open thread: negative slows it (the trouble eased), positive hastens it. At most one entry per thread across all your answers.
Reply with only a JSON array, one object per order, in this shape:
[{"order_id": "...", "outcome": "success" | "partial" | "failure", "true_effects": {"food": 0, "population": 0, "warriors": 0, "cohesion": 0, "knowledge": 0, "rival": 0, "loyalty": 0, "favor": 0, "power": 0}, "reported_effects": {"food": 0, "population": 0, "warriors": 0, "cohesion": 0, "knowledge": 0}, "report": "Name: ...", "remember": "...", "bent": "..."}]
Leave out any number that does not change. On a matter with a neighbouring clan settled the chief's own way, also give "nearest_option" (a known way's id); leave it out for every other order. A parley (a face-to-face meet with another clan's chief) also takes "clan" and, optionally, "end_thread" and "left", as described with that order; leave them out for every other order. Ventures also take "progress" (a number) and may take "venture_end"; leave both out for every other order.`;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0);

function effects(raw: unknown, withDelegate: boolean): JudgedEffects {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const fx: JudgedEffects = {
    resources: {
      food: num(o.food),
      population: num(o.population),
      warriors: num(o.warriors),
      cohesion: num(o.cohesion),
      knowledge: num(o.knowledge),
    },
  };
  if (withDelegate) {
    fx.rivalStrength = num(o.rival);
    fx.delegate = { loyalty: num(o.loyalty), favor: num(o.favor), power: num(o.power) };
  }
  return fx;
}

/** Threads the judge opens or moves, as engine actions. Unknown ids and malformed entries are
 * dropped, and each thread is ticked at most once; `reduce` enforces the limit and clamps. */
export function parseThreadActions(raw: unknown, orders: FreeOrder[], state: GameState): Action[] {
  if (!Array.isArray(raw)) return [];
  const out: Action[] = [];
  const open = new Set((state.threads ?? []).filter((t) => t.status === 'open').map((t) => t.id));
  const ticked = new Set<string>();
  for (const item of raw) {
    const j = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const order = orders.find((o) => o.id === j.order_id);
    if (!order) continue;
    const ot = (
      j.open_thread && typeof j.open_thread === 'object' ? j.open_thread : null
    ) as Record<string, unknown> | null;
    if (ot && typeof ot.title === 'string' && typeof ot.stakes === 'string') {
      // Unknown or dead ids are dropped rather than refusing the whole thread.
      const alive = (id: string) => state.characters.some((c) => c.id === id && c.alive);
      const named = Array.isArray(ot.about) ? ot.about.map(String).filter(alive) : [];
      const about = named.length ? named : [order.advisorId];
      const parleyClan = state.pending.find((p) => p.instanceId === order.matterId)?.parley?.clanId;
      out.push({
        type: 'openThread',
        ...(parleyClan ? { clanId: parleyClan } : {}),
        title: ot.title,
        stakes: ot.stakes,
        size: num(ot.size) || THREAD_SIZE_MIN,
        about,
        ...(ot.penalty && typeof ot.penalty === 'object'
          ? { penalty: effects(ot.penalty, true) }
          : {}),
      });
    }
    for (const tk of Array.isArray(j.thread_ticks) ? j.thread_ticks : []) {
      const t = (tk && typeof tk === 'object' ? tk : {}) as Record<string, unknown>;
      const id = String(t.id ?? '');
      if (!open.has(id) || ticked.has(id) || !num(t.by)) continue;
      ticked.add(id);
      out.push({ type: 'tickThread', id, by: num(t.by) });
    }
  }
  return out;
}

/** The lasting facts the judge says its verdicts established, as chronicle entries. */
export function parseRemembered(raw: unknown, orders: FreeOrder[]): Action[] {
  if (!Array.isArray(raw)) return [];
  const out: Action[] = [];
  for (const item of raw) {
    const j = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const order = orders.find((o) => o.id === j.order_id);
    const text = typeof j.remember === 'string' ? j.remember.trim() : '';
    if (order && text) out.push({ type: 'record', text, about: [order.advisorId] });
  }
  return out;
}

const CLAN_KINDS = ['gift', 'debt', 'insult', 'raid', 'marriage'] as const;

function parleyOf(state: GameState | undefined, order: FreeOrder) {
  if (!state || !order.ownCourse || !order.matterId) return undefined;
  return state.pending.find((p) => p.instanceId === order.matterId)?.parley;
}

/** The known way an own-words clan settlement amounts to; only a listed id on a clan matter counts. */
function nearestOption(
  j: Record<string, unknown>,
  state: GameState | undefined,
  order: FreeOrder,
): string | undefined {
  if (!state || !order.ownCourse || !order.matterId || typeof j.nearest_option !== 'string')
    return undefined;
  const p = state.pending.find((x) => x.instanceId === order.matterId);
  if (!p?.clanId || p.parley) return undefined;
  const options = p.options ?? getBriefing(p.briefingId).options;
  return options.find((o) => o.id === j.nearest_option)?.id;
}

/**
 * What a judged parley may say about its own clan (#238): one memory, clamped, and a clan thread
 * to end. A clan other than the parley's, or an unknown one, is dropped; so is any kind that
 * is not a clan memory. Orders that are not a parley never reach here.
 */
function parleyEffects(
  j: Record<string, unknown>,
  clanId: string,
  state: GameState | undefined,
): Pick<JudgedAction, 'clan' | 'endThreadId' | 'left'> {
  const out: Pick<JudgedAction, 'clan' | 'endThreadId' | 'left'> = {};
  const c = (j.clan && typeof j.clan === 'object' ? j.clan : null) as Record<
    string,
    unknown
  > | null;
  if (c && CLAN_KINDS.includes(c.kind as (typeof CLAN_KINDS)[number])) {
    const about = c.id === undefined || c.id === null ? clanId : String(c.id);
    const weight = Math.max(-PARLEY_CLAN_CAP, Math.min(PARLEY_CLAN_CAP, num(c.weight)));
    if (about === clanId && weight)
      out.clan = { kind: c.kind as (typeof CLAN_KINDS)[number], weight };
  }
  const end = typeof j.end_thread === 'string' ? j.end_thread : '';
  if (
    end &&
    state?.threads?.some((t) => t.id === end && t.status === 'open' && t.clanId === clanId)
  )
    out.endThreadId = end;
  if (j.left === true) out.left = true;
  return out;
}

/** Turns the judge's answer into engine actions. Anything malformed is dropped. */
export function parseJudgement(
  raw: unknown,
  orders: FreeOrder[],
  state?: GameState,
): JudgedAction[] {
  if (!Array.isArray(raw)) return [];
  const out: JudgedAction[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const j = item as Record<string, unknown>;
    const order = orders.find((o) => o.id === j.order_id);
    if (!order) continue;
    if (seen.has(order.id)) continue;
    const outcome = OUTCOMES.includes(j.outcome as Outcome) ? (j.outcome as Outcome) : 'failure';
    const report = typeof j.report === 'string' ? j.report.trim() : '';
    if (!report) continue;
    seen.add(order.id);
    const bent = typeof j.bent === 'string' ? j.bent.trim() : '';
    const parley = parleyOf(state, order);
    const nearest = nearestOption(j, state, order);
    out.push({
      type: 'judged',
      ...(parley ? parleyEffects(j, parley.clanId, state) : {}),
      ...(nearest ? { nearestOptionId: nearest } : {}),
      characterId: order.advisorId,
      ...(order.ownCourse && order.matterId ? { matterId: order.matterId } : {}),
      ...(order.scoutPlaceId ? { scoutPlaceId: order.scoutPlaceId } : {}),
      ...(order.ventureId
        ? {
            ventureId: order.ventureId,
            progress: num(j.progress),
            ...(j.venture_end === 'done' || j.venture_end === 'failed'
              ? { ventureEnd: j.venture_end }
              : {}),
          }
        : {}),
      order: order.instructions,
      outcome,
      trueEffects: effects(j.true_effects, true),
      reportedEffects: effects(j.reported_effects, false),
      report,
      ...(bent ? { bent } : {}),
    });
  }
  return out;
}
