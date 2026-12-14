// Talk memory at season end (issue #205, builds on #173): each advisor the chief talked with
// this season gets a ~60-word summary, written by the model with SUMMARIZER_PROMPT when one is
// there and by the offline fallback otherwise. Stored with `withTalkMemory`, never via `reduce`,
// so replay hashes, golden runs and balance bands do not move (talkMemory is outside hashState).
//
// Also the `recall` tool, shared by the talk and the judge: it looks things up in the memory
// graph (src/engine/memory.ts) and reports how often and how fast it was used.

import {
  addSeasonSummary,
  type RecallArgs,
  recall,
  type Summarizer,
  summarizeSeason,
  type TalkLine,
  withTalkMemory,
} from '../engine/memory.ts';
import type { GameState, TalkSeasonSummary } from '../engine/types.ts';
import { RECALL_TOOL, SUMMARIZER_PROMPT } from './provider.ts';
import type { Sample, SampleTool } from './sample.ts';

/** One line of a stored talk transcript (the UI keeps these per advisor or for the council). */
export type TranscriptLine =
  | { kind: 'you'; text: string; to?: string[]; turn?: number }
  | { kind: 'them'; text: string; id?: string; failed?: boolean; turn?: number }
  | { kind: 'event'; text: string; turn?: number };

/** What one advisor said and heard in a season, from every transcript (private and council).
 * Only advisors who actually spoke count as talked with. */
export function seasonTalks(
  transcripts: TranscriptLine[][],
  turn: number,
): Map<string, TalkLine[]> {
  const out = new Map<string, TalkLine[]>();
  const spoke = new Set<string>();
  for (const lines of transcripts)
    for (const l of lines)
      if (l.kind === 'them' && l.turn === turn && l.id && !l.failed && l.text.trim())
        spoke.add(l.id);
  for (const id of spoke) {
    const talk: TalkLine[] = [];
    for (const lines of transcripts) {
      // A `you` line with no `to` lives in a private transcript: only the
      // advisor who actually speaks in that transcript hears it. A council
      // broadcast (`to: []`) goes to everyone in `spoke`; `to: [id]` goes
      // only to that advisor.
      const idSpeaksHere = lines.some(
        (l) => l.kind === 'them' && l.id === id && l.turn === turn && !l.failed && l.text.trim(),
      );
      for (const l of lines) {
        if (l.turn !== turn || !l.text.trim()) continue;
        if (l.kind === 'you') {
          if (l.to === undefined) {
            if (!idSpeaksHere) continue;
          } else if (l.to.length > 0 && !l.to.includes(id)) continue;
          talk.push({ role: 'user', content: l.text });
        } else if (l.kind === 'them' && l.id === id && !l.failed) {
          talk.push({ role: 'assistant', content: l.text });
        }
      }
    }
    // A transcript for one advisor alone has no `to`; one with only the chief's words is no talk.
    if (talk.some((m) => m.role === 'assistant')) out.set(id, talk);
  }
  return out;
}

/** True when this advisor's memory already covers that season (a summary, or rolled into history). */
export function remembers(memory: TalkSeasonSummary[], advisorId: string, turn: number): boolean {
  return memory.some(
    (m) => m.advisorId === advisorId && (m.kind === 'history' ? m.turn >= turn : m.turn === turn),
  );
}

/** Summaries for the season `turn`, one per advisor talked with and not yet remembered. */
export async function summarizeTalks(
  state: GameState,
  turn: number,
  transcripts: TranscriptLine[][],
  summarizer?: Summarizer,
): Promise<TalkSeasonSummary[]> {
  const memory = state.talkMemory ?? [];
  const out: TalkSeasonSummary[] = [];
  for (const [id, talk] of seasonTalks(transcripts, turn)) {
    if (!state.characters.some((c) => c.id === id) || remembers(memory, id, turn)) continue;
    out.push(await summarizeSeason(state, id, turn, talk, summarizer));
  }
  return out;
}

/** The state with these summaries added (oldest seasons roll into history). Skips any already there. */
export function rememberTalks(state: GameState, entries: TalkSeasonSummary[]): GameState {
  let memory = state.talkMemory ?? [];
  for (const e of entries) {
    if (remembers(memory, e.advisorId, e.turn)) continue;
    memory = addSeasonSummary(memory, e);
  }
  return memory === (state.talkMemory ?? []) ? state : withTalkMemory(state, memory);
}

/** A summarizer that asks the model with SUMMARIZER_PROMPT. Failures fall back offline in
 * `summarizeSeason`. */
export function modelSummarizer(sample: Sample): Summarizer {
  return async (req) => {
    const res = await sample(
      `${SUMMARIZER_PROMPT}\n\nThe advisor is ${req.advisorName}. At most ${req.maxWords} words.\n\nTHE SEASON'S TALK\n${req.lines.join('\n')}`,
      { modelTier: 'quick', cache: false },
    );
    return res.text.trim();
  };
}

/** One use of the recall tool, for the playtest record. */
export interface RecallUse {
  about: string;
  ms: number;
  found: boolean;
}

/** The `recall` tool as a page function for `sample`. `onUse` hears each call and its latency. */
export function recallTool(
  getState: () => GameState,
  onUse?: (u: RecallUse) => void,
  now: () => number = () => Date.now(),
): SampleTool {
  return {
    name: RECALL_TOOL.name,
    description: RECALL_TOOL.description,
    inputSchema: {
      type: 'object',
      properties: RECALL_TOOL.input_schema.properties,
      required: [...RECALL_TOOL.input_schema.required],
    },
    execute: (input) => {
      const t0 = now();
      const args: RecallArgs = {
        about: String(input.about ?? ''),
        ...(input.depth === 2 ? { depth: 2 as const } : {}),
      };
      const text = recall(getState(), args);
      onUse?.({ about: args.about, ms: Math.max(0, now() - t0), found: text !== 'nothing known' });
      return text;
    },
  };
}
