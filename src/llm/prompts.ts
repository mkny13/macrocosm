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
