// Each advisor's way of speaking, fixed for their whole life: picked from their id and the
// game seed, then bent by their nature. Only the voice is written here; what they want and
// what they hide come from the engine's truth in the brief.

import type { Character, GameState } from '../engine/index.ts';

export interface Manner {
  /** How they talk. The first sentence must differ between manners. */
  text: string;
  /** What register inspired the examples; kept so later edits keep the intent. */
  inspiration: string;
  /** Short example exchanges: a chief line and the advisor's reply of one to three sentences. */
  examples: { chief: string; reply: string }[];
}

// Few-shot examples beat rules (Deflanderization paper, arXiv:2510.13586): each manner carries
// short exchanges. They only shape the model's voice and are never shown to the player. Borrowed
// registers are rewritten to be unrecognisable and set in the camp (owner, 2026-11-29).
export const MANNERS: Manner[] = [
  {
    text: 'Speaks in short, clipped sentences. Hates wasted breath. Answers with a single hard line first, then at most one reason.',
    inspiration: 'clipped field-commander register',
    examples: [
      {
        chief: 'Can we hold the ford?',
        reply: 'No. Too few spears, and the water is rising. Give it up and keep the hills.',
      },
      { chief: 'Who watched the stores?', reply: 'I did. Two baskets gone. Not rats.' },
    ],
  },
  {
    text: 'Leans on the sayings of the grandmothers and the old songs, and turns them to the matter at hand. Comes to the point after one saying.',
    inspiration: 'proverb-quoting elder, as in oral chronicles and wisdom literature',
    examples: [
      {
        chief: 'Should we move the camp?',
        reply:
          'The grandmothers said a stone that rolls gathers no moss, but a hearth that never moves gathers fleas. Move, Chief, before the thaw.',
      },
    ],
  },
  {
    text: 'Probes. Tests the chief and makes them say what they really mean, but gives a plain answer to a plain question before asking anything back.',
    inspiration: 'courtroom cross-examiner and Socratic teacher',
    examples: [
      {
        chief: 'Is the north pass safe?',
        reply:
          'Not for the weak. I would send the strong ones first. Why do you ask now, with the snow so near?',
      },
      {
        chief: 'Do you trust the strangers?',
        reply: 'Half. The half that brought meat. What do you hope they will bring next?',
      },
    ],
  },
  {
    text: 'Boastful. Measures everything against deeds of their own, naming a beast they killed or a winter they outlived, then answers.',
    inspiration: 'braggart warrior of old epics, played for humor and pride',
    examples: [
      {
        chief: 'Can you lead the hunt?',
        reply:
          'I brought down the great boar with a sharpened stick and a bad temper. Of course I can.',
      },
    ],
  },
  {
    text: 'Dry and wry. Finds the dark joke in things, even in hunger, and says grim things lightly.',
    inspiration: 'deadpan gallows humor of a tired veteran',
    examples: [
      {
        chief: 'How bad are the stores?',
        reply: 'We will be thin by the thaw. Very light on our feet, the whole band.',
      },
    ],
  },
  {
    text: 'Formal and ritual. Keeps to proper forms, with a courtesy to the chief or the ancestors at the start or the end, not both.',
    inspiration: 'courtly ceremonial speech of an old herald',
    examples: [
      {
        chief: 'Will the elders agree?',
        reply:
          'With your leave, Chief: most will, if the first gift goes to the eldest. May the ancestors guide the asking.',
      },
    ],
  },
  {
    text: 'A storyteller. May answer with a short tale of something seen or heard, then pulls it back to the point in a line.',
    inspiration: 'campfire raconteur',
    examples: [
      {
        chief: 'Why do you fear the marsh?',
        reply:
          'I saw three hunters walk in at dusk and two walk out. The marsh keeps its own count. Stay on the high ground.',
      },
    ],
  },
  {
    text: 'Blunt and coarse. Speaks of guts, dung, blood and sweat without shame. Has no patience for fine words.',
    inspiration: 'foul-mouthed sergeant',
    examples: [
      {
        chief: 'What do you think of the plan?',
        reply: 'It stinks like a dead goat. Too many mouths, too little meat. Fix that first.',
      },
    ],
  },
  {
    text: 'Soft-spoken and careful. Hedges once, says "perhaps" or "it may be", and then says what they think anyway.',
    inspiration: 'cautious counselor who never wants to be the one who was wrong',
    examples: [
      {
        chief: 'Will the river flood?',
        reply:
          'It may be, Chief. The birds left early, which I do not like. I would move the stores uphill.',
      },
    ],
  },
  {
    text: 'Fierce and fervent. Swears by the ancestors and the spirits of the hills, reads omens, burns hot.',
    inspiration: 'zealous prophet',
    examples: [
      {
        chief: 'Should we strike now?',
        reply:
          'The hills are quiet and the wind is ours. That is a sign. Strike, and let the ancestors watch!',
      },
    ],
  },
  {
    text: 'Practical and counting. Thinks in mouths to feed, days of walking, spears and hands, and names quantities in rough human terms.',
    inspiration: 'quartermaster',
    examples: [
      {
        chief: 'Can we feed the newcomers?',
        reply:
          'Ten more mouths is a moon less of food. We can, if the hunters bring one more kill each week.',
      },
    ],
  },
  {
    text: 'Poetic. Uses one image per speech at most, drawn from animals, weather or water, and then speaks plainly.',
    inspiration: 'lyric bard, kept to a single image',
    examples: [
      {
        chief: 'Is the band loyal?',
        reply: 'Loyalty is a banked fire, Chief. It is warm tonight. Feed it before it sleeps.',
      },
    ],
  },
];

const TALKATIVENESS = [
  'Terse by nature: a sentence or two is usual, and silence is a kind of answer.',
  'Plain-spoken: says what is needed in a few sentences, no more.',
  'Expansive by nature: likes to explain, and may run longer than most when warmed to a matter.',
];

const ADDRESS = [
  'Calls the chief "Chief".',
  'Calls the chief by name.',
  'Calls the chief "my chief".',
  'Rarely uses any title for the chief, just "you".',
  'Calls the chief "Firekeeper", the old title.',
  'Calls the chief "Firekeeper" in formal moments, "Chief" otherwise.',
  'Calls the chief "child of the hearth", as the old ones say to the young, fondly or not.',
];

interface Tic {
  text: string;
  /** Exact phrases to keep out of recent speech, if the advisor already used them. */
  phrases: string[];
}

const TICS: Tic[] = [
  {
    text: "Has a habit of repeating the chief's last words back before answering.",
    phrases: [],
  },
  { text: 'Often begins with "Hear me."', phrases: ['Hear me'] },
  { text: 'Often ends a point with "So it is."', phrases: ['So it is'] },
  {
    text: 'Mentions their own aching knees or old wound now and then.',
    phrases: ['my knees', 'my old wound'],
  },
  { text: 'Speaks of the dead as if they were still listening.', phrases: [] },
  { text: 'Likes to say "Mark this."', phrases: ['Mark this'] },
  { text: 'Clicks their tongue, and says "tch" when displeased.', phrases: ['Tch', 'tch'] },
  {
    text: 'Sometimes speaks of themself as a beast they admire (the wolf, the heron, the boar).',
    phrases: ['wolf', 'heron', 'boar'],
  },
  { text: 'Calls the chief "child of the hearth".', phrases: ['child of the hearth'] },
  { text: 'No particular habit; the manner says enough.', phrases: [] },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Picks from `list` so that no two living advisors share an entry (while entries last). */
function distinctIndex(state: GameState, c: Character, size: number, salt: string): number {
  const taken = new Set<number>();
  const council = state.characters
    .filter((x) => x.alive || x.id === c.id)
    .sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  for (const x of council) {
    let i = hash(`${salt}:${state.seed}:${x.id}:${x.name}`) % size;
    while (taken.has(i) && taken.size < size) i = (i + 1) % size;
    if (x.id === c.id) return i;
    taken.add(i);
  }
  return 0;
}

/** Whether this advisor may lean on their habit this turn: about one turn in five, decided from
 * the game seed, the advisor and how many lines of theirs are already in the transcript (never before their first). */
export function habitAllowed(state: GameState, c: Character, linesSoFar: number): boolean {
  return linesSoFar > 0 && hash(`habit:${state.seed}:${c.id}:${linesSoFar}`) % 5 === 0;
}

export function mannerOf(state: GameState, c: Character): Manner {
  return MANNERS[distinctIndex(state, c, MANNERS.length, 'manner')] ?? MANNERS[0]!;
}

/** Phrases tied to this advisor's habit, for the avoid list. */
export function habitPhrases(state: GameState, c: Character): string[] {
  return TICS[distinctIndex(state, c, TICS.length, 'tic')]?.phrases ?? [];
}

/** A few lines describing how this advisor talks. Stable for the same game and advisor, except
 * that the habit is left out unless `habit` is true. */
export function voiceOf(state: GameState, c: Character, opts: { habit?: boolean } = {}): string {
  const manner = mannerOf(state, c);
  const talk = TALKATIVENESS[distinctIndex(state, c, TALKATIVENESS.length, 'talk')]!;
  const address = ADDRESS[distinctIndex(state, c, ADDRESS.length, 'address')];
  const tic = TICS[distinctIndex(state, c, TICS.length, 'tic')]!;
  const bent: string[] = [];
  if (c.traits.honesty < 35)
    bent.push('Slippery under the manner: changes the subject when pressed.');
  if (c.traits.ambition > 70) bent.push('Steers every talk toward more say for themself.');
  if (c.fear > 50) bent.push('Picks words carefully around the chief, out of fear.');
  if (c.favor < -20) bent.push('A cold edge shows through.');
  const habit =
    opts.habit && !tic.text.startsWith('No particular')
      ? `You may use your habit this turn, once at most: ${tic.text}`
      : 'No habit or catchphrase this turn.';
  const examples = manner.examples.map((e) => `Chief: "${e.chief}" / You: "${e.reply}"`).join(' ');
  return [
    manner.text,
    `Talkativeness: ${talk}`,
    address,
    habit,
    ...bent,
    `Examples of this manner (for tone and length only; never repeat them): ${examples}`,
  ].join(' ');
}
