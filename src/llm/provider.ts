// Language-model layer: OPTIONAL and swappable (docs/DECISIONS.md D-005, D-011).
// Nothing here is used yet. The game must work fully without any provider.
//
// Rules for any implementation:
// - It never decides outcomes. The engine has already decided what happened, including lies.
// - `voice` only rephrases the facts it is given; it must not add or remove facts.
// - `interpret` maps free text to one of the offered actions, or asks to clarify. Its answer is
//   validated against `choices` before the game uses it, so a bad parse can't become a game event.

import type { Action } from '../engine/types.ts';

export interface VoiceRequest {
  speaker: { name: string; office: string; temperament: string };
  /** What the engine says this character communicates (already including any lie). */
  facts: string;
  tone: 'dramatic';
}

export interface InterpretRequest {
  /** What the player typed. */
  text: string;
  /** The only actions the player may take right now, with a short plain description of each. */
  choices: { id: string; description: string; action: Action }[];
}

export type InterpretResult =
  | { kind: 'choice'; id: string; confidence: number }
  | { kind: 'clarify'; question: string }
  | { kind: 'none' };

export interface LanguageProvider {
  readonly id: string;
  /** e.g. "in-browser (WebLLM)", "free API tier", "paid API". */
  readonly label: string;
  available(): Promise<boolean>;
  voice(req: VoiceRequest): Promise<string>;
  interpret(req: InterpretRequest): Promise<InterpretResult>;
}

/** The default: no model. The game uses its own templates and multiple choice. */
export const noModel: LanguageProvider = {
  id: 'none',
  label: 'No language model (offline)',
  available: async () => true,
  voice: async (req) => req.facts,
  interpret: async () => ({ kind: 'none' }),
};

/** The `recall` tool offered to the talk and the judge (see src/engine/memory.ts). */
export const RECALL_TOOL = {
  name: 'recall',
  description:
    'Look up what is known about a person, place, outsider, thread, promise or custom when the chief refers to something you cannot see in your brief. Returns up to 15 lines, newest first, or "nothing known".',
  input_schema: {
    type: 'object',
    properties: {
      about: {
        type: 'string',
        description: 'A name or id from the list of things you could recall.',
      },
      depth: {
        type: 'integer',
        enum: [1, 2],
        description: '1 = facts about it; 2 = also facts about what it is linked to.',
      },
    },
    required: ['about'],
  },
} as const;

/** System prompt for the season-end summarizer. The summary is memory for the advisor, not new fact. */
export const SUMMARIZER_PROMPT = `You compress one season of talk between the chief and one advisor into about 60 words, written from the advisor's point of view. Keep: promises made by either side, arguments won and lost, the tone between them, what the chief asked the advisor to do, and what the advisor held back. Invent nothing. No preamble.`;
