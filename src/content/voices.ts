import { type VoiceDef, voiceDefSchema } from './schema.ts';

// The voices of the people (DESIGN 7.16). Tags are matched against what a season's orders did.

export const VOICE_TAGS = ['marriage', 'feud', 'gift', 'raid', 'hunt', 'tradition'] as const;

const RAW_VOICES = [
  {
    id: 'elders',
    name: 'the elders',
    likes: ['tradition', 'gift'],
    dislikes: ['feud'],
  },
  {
    id: 'young-hunters',
    name: 'the young hunters',
    likes: ['feud', 'raid', 'hunt'],
    dislikes: ['gift'],
  },
  {
    id: 'mothers',
    name: 'the mothers',
    likes: ['marriage', 'gift'],
    dislikes: ['feud', 'raid'],
  },
] as const;

export const VOICES: readonly VoiceDef[] = RAW_VOICES.map((v) => voiceDefSchema.parse(v));

/**
 * THE one place producers add tags. Clan memory kinds that an order leaves on a clan, and the tags
 * they stir among the people. `hunt` and `tradition` have no producer yet.
 */
export const VOICE_TAG_PRODUCERS: Record<string, readonly (typeof VOICE_TAGS)[number][]> = {
  gift: ['gift'],
  marriage: ['marriage'],
  insult: ['feud'],
  raid: ['raid'],
  debt: [],
};

/** Which voice each #41 faction backer belongs to (see docs/decisions/2026-11-30-voices-of-the-people.md). */
export const VOICE_OF_FACTION: Record<string, string> = {
  elders: 'elders',
  hunters: 'young-hunters',
  warriors: 'young-hunters',
  hearth: 'mothers',
  gatherers: 'mothers',
};
