// The model writes each composed matter's scene at season start (D-049, issue #183).
// The engine tags a matter with a seed, its factors and how the seed was last settled; the model
// phrases the scene from those tags and never decides anything. Its reply becomes `setMatterText`
// actions, run through `reduce` like any other action. Without a model, or on any failure, the
// matters simply keep the seed card's plain text.

import { z } from 'zod';
import { getBriefing, getFactor } from '../content/index.ts';
import {
  type Action,
  type Character,
  fill,
  type GameState,
  OFFICE_TITLE,
  officeTitle,
  type Pending,
  presenterOf,
  SEASONS,
  seasonOf,
  yearOf,
} from '../engine/index.ts';
import { mannerOf } from './persona.ts';
import type { Sample } from './sample.ts';

const when = (turn: number) => `${SEASONS[seasonOf(turn)]} of year ${yearOf(turn)}`;

/** Matters the model should write: composed, and not yet written. */
export function needsText(state: GameState): Pending[] {
  return state.pending.filter((p) => p.composed && !p.composedText);
}

function settledWords(state: GameState, p: Pending): string | null {
  const last = p.composed?.lastSettled;
  if (!last) return null;
  const b = getBriefing(p.composed!.seedId);
  const opt = b.options.find((o) => o.id === last.how);
  const how = opt
    ? `"${fill(opt.label, state, undefined, p.clanId)}"`
    : "in the chief's own way, outside the usual ways";
  const by = state.characters.find((c) => c.id === last.by)?.name ?? 'someone of the band';
  return `${when(last.turn)} the chief settled this way: ${how}. ${by} carried it out.`;
}

function matterBlock(state: GameState, p: Pending): string {
  const b = getBriefing(p.composed!.seedId);
  const presenter = presenterOf(state, b);
  const lines: string[] = [];
  lines.push(`matter_id "${p.instanceId}"`);
  lines.push(`  Plain card title: ${fill(b.title, state, presenter, p.clanId)}`);
  lines.push(`  Plain card text: ${fill(b.body, state, presenter, p.clanId)}`);
  lines.push(
    `  The ways the band knows (the scene must not offer or rank these): ${b.options.map((o) => `"${fill(o.label, state, presenter, p.clanId)}"`).join('; ')}`,
  );
  lines.push('  Factors (the scene must name every one):');
  for (const f of p.composed!.factors) {
    const def = getFactor(f.id);
    if (!def) continue;
    const who = f.subjectId && state.characters.find((c) => c.id === f.subjectId);
    const thread = f.threadId ? state.threads?.find((t) => t.id === f.threadId) : undefined;
    const text = fill(
      def.text.replace('{thread}', thread ? `"${thread.title}"` : 'an old matter'),
      state,
      undefined,
      f.clanId,
    );
    lines.push(`   - ${text}${who ? ` (this concerns ${who.name})` : ''}`);
  }
  const settled = settledWords(state, p);
  lines.push(
    settled
      ? `  Last settled: ${settled} The scene must open from this.`
      : '  Last settled: never before.',
  );
  return lines.join('\n');
}

function presenterBlock(state: GameState, c: Character): string {
  return `- ${c.name}, ${officeTitle(c.office)}. Manner: ${mannerOf(state, c).text}`;
}

/** The one prompt for every matter that still needs its scene. Uses only what the chief has been
 * told (`believed`) and the plain card text: never hidden truth, never traits. */
export function buildComposePrompt(state: GameState): string {
  const todo = needsText(state);
  const presenters = new Map<string, Character>();
  for (const p of todo) {
    const c = presenterOf(state, getBriefing(p.composed!.seedId));
    if (c) presenters.set(c.id, c);
  }
  const place = state.world.believed[state.world.here]?.name ?? 'the camp';
  const b = state.believed;
  return `You write the scenes of a strategy game set about 12,000 years ago in the Levant. ${state.tribeName} is a band of foragers: no metal, no writing, no farming, no horses, no money. The player is the chief, ${state.leaderName}. It is ${when(state.turn)}. The band is at ${place}. As far as the chief has been told: food ${b.food}, people ${b.population}, fighters ${b.warriors}, cohesion ${b.cohesion} of 100. Speak of these in rough human terms, never as exact figures.

Below are the matters raised before the chief this season. For each, write the scene as the presenter would tell it, in the presenter's voice.

THE PRESENTERS
${[...presenters.values()].map((c) => presenterBlock(state, c)).join('\n')}

THE MATTERS
${todo.map((p) => matterBlock(state, p)).join('\n\n')}

RULES
- Write for each matter: "title" (a few words), "opening" (what the presenter says aloud, one to three sentences, to the chief, as "you"), "situation" (two to four sentences setting out what is happening and what is at stake).
- The scene must name every factor listed for that matter, in your own words.
- When a matter says it was settled before, open from that: the opening refers to what happened then, in plain words, and what has changed since.
- Do not invent new options, numbers, outcomes, places or people. Do not offer choices or ask the chief to pick one; whoever raised it argues for what they would do, in their voice. Never promise how it turns out.
- Tone: dramatic and grounded, plain words, short sentences, never modern, no game words such as "points", "stats", "option" or "attention". No stage directions or asterisks.
- Reply with JSON only, no other text, no code fence: [{"instanceId": "...", "title": "...", "opening": "...", "situation": "..."}, ...] with one entry for every matter_id above.`;
}

const replySchema = z.array(
  z.object({
    instanceId: z.string(),
    title: z.string().min(1).max(600),
    opening: z.string().min(1).max(600),
    situation: z.string().min(1).max(600),
  }),
);

function parseReply(text: string): z.infer<typeof replySchema> {
  const t = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '');
  const start = t.indexOf('[');
  if (start < 0) return [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) return [];
  const parsed = replySchema.safeParse(JSON.parse(t.slice(start, end + 1)));
  return parsed.success ? parsed.data : [];
}

/** One model call for every unwritten composed matter this season. Returns `setMatterText`
 * actions for the caller to run through `reduce`; `[]` on no model, an error, or bad JSON. */
export async function composeMatters(
  state: GameState,
  sample: Sample | null,
  signal?: AbortSignal,
): Promise<Action[]> {
  const todo = needsText(state);
  if (!sample || todo.length === 0) return [];
  try {
    const res = await sample(buildComposePrompt(state), {
      cache: false,
      modelTier: 'default',
      ...(signal ? { signal } : {}),
    });
    const ids = new Set(todo.map((p) => p.instanceId));
    const seen = new Set<string>();
    const out: Action[] = [];
    for (const e of parseReply(res.text)) {
      if (!ids.has(e.instanceId) || seen.has(e.instanceId)) continue;
      seen.add(e.instanceId);
      out.push({
        type: 'setMatterText',
        instanceId: e.instanceId,
        title: e.title,
        opening: e.opening,
        situation: e.situation,
      });
    }
    return out;
  } catch {
    return [];
  }
}
