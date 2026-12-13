// Threads, model half (#179, part of #170). The engine owns threads: it limits, ticks and fires
// them. The model only phrases: it writes the scene of a thread come back as a matter, and it may
// say whether an ignored thread fades or grows worse. Every reply becomes an engine Action run
// through `reduce`. Without a model, or on any failure, nothing happens and the engine's own
// defaults stand (the thread's title and stakes as the scene; an ignored thread simply ends).

import { z } from 'zod';
import {
  type Action,
  type Character,
  type GameState,
  OFFICE_TITLE,
  officeTitle,
  type Pending,
  SEASONS,
  seasonOf,
  THREAD_SIZE_MAX,
  THREAD_SIZE_MIN,
  type Thread,
  threadCloseness,
  yearOf,
} from '../engine/index.ts';
import { mannerOf } from './persona.ts';
import type { Sample } from './sample.ts';

const when = (turn: number) => `${SEASONS[seasonOf(turn)]} of year ${yearOf(turn)}`;

/** Thread matters still without written text. */
export function needsThreadText(state: GameState): Pending[] {
  return state.pending.filter((p) => p.threadId && !p.threadText);
}

const threadOf = (state: GameState, id?: string) => state.threads?.find((t) => t.id === id);

/** The living `about` advisor most named in the chronicle; else the first living one. */
export function defaultPresenter(state: GameState, t: Thread): Character | undefined {
  const alive = t.about
    .map((id) => state.characters.find((c) => c.id === id && c.alive))
    .filter((c): c is Character => Boolean(c));
  const mentions = (c: Character) =>
    (state.chronicle ?? []).filter((e) => e.about?.includes(c.id)).length;
  return [...alive].sort((a, b) => mentions(b) - mentions(a))[0];
}

/** The open-threads lines for a brief: title, stakes and closeness in words, never the clock. */
export function threadsText(state: GameState): string {
  const open = (state.threads ?? []).filter((t) => t.status === 'open');
  if (!open.length) return '- None.';
  return open
    .map((t) => `- thread_id "${t.id}": ${t.title}. At stake: ${t.stakes} (${threadCloseness(t)})`)
    .join('\n');
}

/** One prompt for every unwritten thread matter. Only what the chief has been told and how
 * advisors seem: never true resources, never traits. */
export function buildThreadMatterPrompt(state: GameState): string {
  const todo = needsThreadText(state);
  const council = state.characters.filter((c) => c.alive);
  const b = state.believed;
  const matters = todo.map((p) => {
    const t = threadOf(state, p.threadId);
    const lead = t ? defaultPresenter(state, t) : undefined;
    return `- matter_id "${p.instanceId}": ${t?.title ?? 'an old matter'}. Opened ${t ? when(t.opened) : 'some time ago'}. At stake: ${t?.stakes ?? 'unknown'}.${t?.escalations ? ` It has grown worse ${t.escalations} time(s) already.` : ''} Concerns: ${
      (t?.about ?? [])
        .map((id) => council.find((c) => c.id === id)?.name)
        .filter(Boolean)
        .join(', ') || 'the band'
    }. Suggested presenter: ${lead ? `advisor_id "${lead.id}"` : 'any'}.`;
  });
  return `You write scenes for a strategy game set about 12,000 years ago in the Levant. ${state.tribeName} is a band of foragers: no metal, no writing, no farming, no horses, no money. The player is the chief, ${state.leaderName}. It is ${when(state.turn)}. As far as the chief has been told: food ${b.food}, people ${b.population}, fighters ${b.warriors}, cohesion ${b.cohesion} of 100. Speak of these in rough human terms.

Below are leads the chief opened in earlier seasons. Their time has come: each is back before the council, and the chief must answer it in their own words this season or it will cost the band.

WHAT HAS PASSED (facts already established. Some may be unknown to the chief: never reveal a secret the presenter would not tell, such as their own lie or failure)
${(state.chronicle ?? []).map((e) => `- ${when(e.turn)}: ${e.text}`).join('\n') || '- Nothing yet.'}

THE COUNCIL
${council.map((c) => `- advisor_id "${c.id}": ${c.name}, ${officeTitle(c.office)}. Manner: ${mannerOf(state, c).text}`).join('\n')}

THE MATTERS
${matters.join('\n')}

RULES
- For each matter: "presenterId" (the advisor_id who brings it; the suggested one unless another fits better), "situation" (two to four sentences, in that advisor's voice, of what has come back and what is at stake now), and "ways" (two or three short ideas the advisor might float, a few words each; they are suggestions, not a menu).
- Keep to the facts above. Do not invent outcomes or numbers, and never promise how it turns out.
- Dramatic and grounded, plain words, never modern, no game words such as "points", "stats" or "option".
- Reply with JSON only: [{"instanceId": "...", "presenterId": "...", "situation": "...", "ways": ["...", "..."]}].`;
}

const textSchema = z.array(
  z.object({
    instanceId: z.string(),
    presenterId: z.string().optional(),
    // Lengths and counts are clipped by the engine (setThreadText), not refused here.
    situation: z.string().min(1),
    ways: z.array(z.string()).default([]),
  }),
);

function balancedEnd(t: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function jsonArray(text: string): unknown {
  const t = text.trim();
  let searchFrom = 0;
  for (;;) {
    const start = t.indexOf('[', searchFrom);
    if (start < 0) return [];
    const end = balancedEnd(t, start);
    if (end >= 0) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch {}
    }
    searchFrom = start + 1;
  }
}

/** Parses the model's reply into `setThreadText` actions for the matters asked about. */
export function parseThreadText(state: GameState, text: string): Action[] {
  const parsed = textSchema.safeParse(jsonArray(text));
  if (!parsed.success) return [];
  const ids = new Set(needsThreadText(state).map((p) => p.instanceId));
  const out: Action[] = [];
  for (const e of parsed.data) {
    if (!ids.has(e.instanceId)) continue;
    ids.delete(e.instanceId);
    const p = state.pending.find((x) => x.instanceId === e.instanceId);
    const t = threadOf(state, p?.threadId);
    const presenterId =
      e.presenterId && state.characters.some((c) => c.id === e.presenterId && c.alive)
        ? e.presenterId
        : t
          ? defaultPresenter(state, t)?.id
          : undefined;
    out.push({
      type: 'setThreadText',
      instanceId: e.instanceId,
      ...(presenterId ? { presenterId } : {}),
      situation: e.situation,
      ways: e.ways,
    });
  }
  return out;
}

/** One model call for every unwritten thread matter. `[]` with no model or on any failure. */
export async function writeThreadMatters(
  state: GameState,
  sample: Sample | null,
  signal?: AbortSignal,
): Promise<Action[]> {
  if (!sample || needsThreadText(state).length === 0) return [];
  try {
    const res = await sample(buildThreadMatterPrompt(state), {
      cache: false,
      modelTier: 'default',
      ...(signal ? { signal } : {}),
    });
    return parseThreadText(state, res.text);
  } catch {
    return [];
  }
}

/** Fired threads whose matter is still unanswered: they bite at this season's end. */
export function ignoredThreads(
  state: GameState,
  settling: (instanceId: string) => boolean,
): Thread[] {
  return (state.threads ?? []).filter((t) => {
    if (t.status !== 'fired') return false;
    const p = state.pending.find((x) => x.threadId === t.id);
    return Boolean(p && !settling(p.instanceId));
  });
}

export function buildIgnoredPrompt(state: GameState, threads: Thread[]): string {
  return `You are the hidden judge of a strategy game set about 12,000 years ago among Levantine foragers. The chief left these matters unanswered this season. Each will cost the band something now. Decide for each whether it ends there ("resolved") or grows worse and will come back again ("escalate"), with new stakes and a size from ${THREAD_SIZE_MIN} (soon) to ${THREAD_SIZE_MAX} (later).

WHAT HAS PASSED
${(state.chronicle ?? []).map((e) => `- ${e.text}`).join('\n') || '- Nothing yet.'}

THE MATTERS
${threads.map((t) => `- thread_id "${t.id}": ${t.title}. At stake: ${t.stakes}.${t.escalations ? ` Already grew worse ${t.escalations} time(s).` : ''}`).join('\n')}

Escalate only when neglect would truly make it worse (an insult left to fester, a debt that grows); most small matters simply end. A thread that has already grown worse twice should usually end.
Reply with JSON only: [{"thread_id": "...", "end": "resolved" | "escalate", "stakes": "...", "size": 5}]. "stakes" and "size" only for escalate.`;
}

const ignoredSchema = z.array(
  z.object({
    thread_id: z.string(),
    end: z.enum(['resolved', 'escalate']),
    stakes: z.string().optional(),
    size: z.number().optional(),
  }),
);

/** Escalations to dispatch after the season ends (the engine has applied the penalty). */
export function parseIgnored(threads: Thread[], text: string): Action[] {
  const parsed = ignoredSchema.safeParse(jsonArray(text));
  if (!parsed.success) return [];
  const ids = new Set(threads.map((t) => t.id));
  const out: Action[] = [];
  for (const e of parsed.data) {
    if (!ids.has(e.thread_id) || e.end !== 'escalate' || !e.stakes?.trim()) continue;
    ids.delete(e.thread_id);
    out.push({
      type: 'endThread',
      id: e.thread_id,
      outcome: { escalate: { stakes: e.stakes, size: Math.trunc(e.size ?? THREAD_SIZE_MIN) } },
    });
  }
  return out;
}

/** Asks once whether ignored threads end or escalate. `[]` (they end) with no model or failure. */
export async function judgeIgnored(
  state: GameState,
  threads: Thread[],
  sample: Sample | null,
): Promise<Action[]> {
  if (!sample || !threads.length) return [];
  try {
    const res = await sample(buildIgnoredPrompt(state, threads), {
      cache: false,
      modelTier: 'default',
    });
    return parseIgnored(threads, res.text);
  } catch {
    return [];
  }
}
