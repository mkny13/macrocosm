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
