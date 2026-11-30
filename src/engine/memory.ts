// Talk memory: compressed season-by-season summaries of talks, and a small graph advisors can
// look up with `recall`. Pure and deterministic; the model (if any) is injected as a summarizer.
// Read-only input for the talk/judge layer: `reduce` never reads or writes any of this.

import type { GameState, TalkSeasonSummary } from './types.ts';

/** Seasons kept in detail per advisor; older ones collapse into one history entry. */
export const DETAIL_SEASONS = 4;
export const SUMMARY_WORDS = 60;
export const HISTORY_CHARS = 500;
/** Hard cap on the memory section of any brief, however many seasons have passed. */
export const BRIEF_MEMORY_CAP = 2400;
export const RECALL_MAX_LINES = 15;
const NAME_LIST_MAX = 40;
const NOTHING = 'nothing known';

export interface TalkLine {
  role: 'user' | 'assistant';
  content: string;
}

export interface SummarizeRequest {
  advisorId: string;
  advisorName: string;
  turn: number;
  /** The season's talk, one line per message, "Chief: ..." or "<Advisor>: ...". */
  lines: string[];
  maxWords: number;
}

export type Summarizer = (req: SummarizeRequest) => Promise<string>;

function words(text: string, n: number): string {
  const w = text.trim().split(/\s+/).filter(Boolean);
  return w.length <= n ? w.join(' ') : `${w.slice(0, n).join(' ')}…`;
}

/** Offline fallback: the chief's words first, truncated to about 60 words. */
export function offlineSummary(talk: TalkLine[]): string {
  const chief = talk.filter((m) => m.role === 'user').map((m) => m.content.trim());
  const rest = talk.filter((m) => m.role === 'assistant').map((m) => m.content.trim());
  return words(chief.concat(rest).join(' / '), SUMMARY_WORDS);
}

/** One season's compressed summary for one advisor. Falls back offline if the summarizer fails. */
export async function summarizeSeason(
  state: GameState,
  advisorId: string,
  turn: number,
  talk: TalkLine[],
  summarizer?: Summarizer,
): Promise<TalkSeasonSummary> {
  const name = state.characters.find((c) => c.id === advisorId)?.name ?? 'the advisor';
  let text = '';
  if (summarizer) {
    try {
      text = await summarizer({
        advisorId,
        advisorName: name,
        turn,
        lines: talk.map((m) => `${m.role === 'user' ? 'Chief' : name}: ${m.content}`),
        maxWords: SUMMARY_WORDS,
      });
    } catch {
      text = '';
    }
  }
  return {
    advisorId,
    turn,
    text: words(text || offlineSummary(talk), SUMMARY_WORDS),
    kind: 'season',
  };
}

/** Adds a summary and rolls that advisor's older seasons into one history entry. */
export function addSeasonSummary(
  memory: TalkSeasonSummary[],
  entry: TalkSeasonSummary,
): TalkSeasonSummary[] {
  const mine = [...memory, { ...entry, kind: 'season' as const }].filter(
    (m) => m.advisorId === entry.advisorId,
  );
  const others = memory.filter((m) => m.advisorId !== entry.advisorId);
  const seasons = mine.filter((m) => m.kind !== 'history').sort((a, b) => a.turn - b.turn);
  const old = mine.find((m) => m.kind === 'history');
  const keep = seasons.slice(-DETAIL_SEASONS);
  const drop = seasons.slice(0, seasons.length - keep.length);
  let result = [...mine.filter((m) => m.kind !== 'history')].filter((m) => keep.includes(m));
  if (drop.length || old) {
    const joined = [old?.text ?? '', ...drop.map((d) => d.text)].filter(Boolean).join(' ');
    // Keep the newest part: recent history matters more than the oldest.
    const text = joined.length > HISTORY_CHARS ? `…${joined.slice(-HISTORY_CHARS)}` : joined;
    const turn = Math.max(old?.turn ?? 0, ...drop.map((d) => d.turn));
    result = [{ advisorId: entry.advisorId, turn, text, kind: 'history' }, ...result];
  }
  return [...others, ...result];
}

/** Returns the state with talk memory replaced. The only sanctioned writer. */
export function withTalkMemory(state: GameState, talkMemory: TalkSeasonSummary[]): GameState {
  return { ...state, talkMemory };
}

// ---- The graph ----

export type NodeKind = 'person' | 'place' | 'outsider' | 'thread' | 'promise' | 'custom';

export interface MemoryNode {
  id: string;
  name: string;
  kind: NodeKind;
}

export interface MemoryFact {
  turn: number;
  text: string;
  /** Node ids the fact is about. */
  about: string[];
}

export interface MemoryGraph {
  nodes: MemoryNode[];
  facts: MemoryFact[];
}

export interface ThreadSource {
  id: string;
  title: string;
  text: string;
  about?: string[];
}

const PROMISE = /\b(promis|swore|sworn|vow|pledge|owe|will give|agreed)/i;

/** Builds the graph from characters, places, standing orders, chronicle, talk summaries, threads. */
export function buildMemoryGraph(
  state: GameState,
  extra: { threads?: ThreadSource[] } = {},
): MemoryGraph {
  const nodes: MemoryNode[] = [];
  const facts: MemoryFact[] = [];
  const add = (n: MemoryNode) => {
    if (!nodes.some((x) => x.id === n.id)) nodes.push(n);
  };
  for (const c of state.characters) add({ id: c.id, name: c.name, kind: 'person' });
  for (const [id, b] of Object.entries(state.world.believed)) {
    if (b?.name) add({ id, name: b.name, kind: 'place' });
  }
  for (const o of state.standing ?? []) {
    add({ id: o.id, name: o.directiveId, kind: 'custom' });
    facts.push({
      turn: o.since,
      text: `Standing custom "${o.directiveId}" is held by ${state.characters.find((c) => c.id === o.holderId)?.name ?? 'someone'}.`,
      about: [o.id, o.holderId],
    });
  }
  const mentioned = (text: string) =>
    nodes
      .filter(
        (n) =>
          n.kind !== 'custom' &&
          n.name.length > 2 &&
          text.toLowerCase().includes(n.name.toLowerCase()),
      )
      .map((n) => n.id);
  const link = (turn: number, text: string, about: string[]) => {
    const ids = [...new Set([...about, ...mentioned(text)])];
    facts.push({ turn, text, about: ids });
    return ids;
  };
  state.chronicle?.forEach((e, i) => {
    const ids = link(e.turn, e.text, e.about ?? []);
    if (PROMISE.test(e.text)) {
      const id = `promise:${i}`;
      add({ id, name: e.text.slice(0, 40), kind: 'promise' });
      facts[facts.length - 1]!.about = [...ids, id];
    }
  });
  for (const m of state.talkMemory ?? []) {
    const ids = link(m.turn, m.text, [m.advisorId]);
    if (PROMISE.test(m.text)) {
      const id = `promise:talk:${m.advisorId}:${m.turn}`;
      add({
        id,
        name: `promise to ${state.characters.find((c) => c.id === m.advisorId)?.name ?? 'an advisor'}`,
        kind: 'promise',
      });
      facts[facts.length - 1]!.about = [...ids, id];
    }
  }
  for (const t of extra.threads ?? []) {
    add({ id: t.id, name: t.title, kind: 'thread' });
    link(state.turn, t.text, [t.id, ...(t.about ?? [])]);
  }
  return { nodes, facts };
}

export interface RecallArgs {
  about: string;
  depth?: 1 | 2;
}

/** Linked facts about an id or name, newest first, at most 15 lines. Never throws. */
export function recall(
  state: GameState,
  args: RecallArgs,
  extra: { threads?: ThreadSource[] } = {},
): string {
  try {
    const key = String(args?.about ?? '')
      .trim()
      .toLowerCase();
    if (!key) return NOTHING;
    const g = buildMemoryGraph(state, extra);
    const node =
      g.nodes.find((n) => n.id.toLowerCase() === key) ??
      g.nodes.find((n) => n.name.toLowerCase() === key);
    if (!node) return NOTHING;
    const reach = new Set([node.id]);
    let direct = g.facts.filter((f) => f.about.includes(node.id));
    if (args.depth === 2) {
      for (const f of direct) for (const id of f.about) reach.add(id);
      direct = g.facts.filter((f) => f.about.some((id) => reach.has(id)));
    }
    const lines = direct
      .map((f, i) => ({ f, i }))
      .sort((a, b) => b.f.turn - a.f.turn || b.i - a.i)
      .filter(({ f }, i, all) => all.findIndex((x) => x.f.text === f.text) === i)
      .slice(0, RECALL_MAX_LINES)
      .map(({ f }) => `- season ${f.turn}: ${f.text}`);
    return lines.length ? lines.join('\n') : NOTHING;
  } catch {
    return NOTHING;
  }
}

/** Brief section: this advisor's remembered talks (capped) and the names that can be recalled. */
export function memoryBriefSection(state: GameState, advisorId: string): string {
  const mine = (state.talkMemory ?? [])
    .filter((m) => m.advisorId === advisorId)
    .sort((a, b) => a.turn - b.turn);
  const history = mine
    .filter((m) => m.kind === 'history')
    .map((m) => `History with the chief: ${m.text}`);
  const seasons = mine
    .filter((m) => m.kind !== 'history')
    .map((m) => `Season ${m.turn}: ${m.text}`);
  const names = buildMemoryGraph(state)
    .nodes.filter((n) => n.kind !== 'promise')
    .slice(0, NAME_LIST_MAX)
    .map((n) => n.name);
  const tail = `Things you could recall if the chief refers to something you cannot see (use the recall tool): ${names.join(', ')}.`;
  const body = [...history, ...seasons];
  let out = [...body, tail].join('\n');
  // Drop the oldest lines first until under the cap; the tail is itself bounded.
  while (out.length > BRIEF_MEMORY_CAP && body.length) {
    body.shift();
    out = [...body, tail].join('\n');
  }
  return out.slice(0, BRIEF_MEMORY_CAP);
}
