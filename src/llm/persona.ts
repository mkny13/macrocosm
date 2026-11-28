// Each advisor's way of speaking, fixed for their whole life: picked from their id and the
// game seed, then bent by their nature. Only the voice is written here; what they want and
// what they hide come from the engine's truth in the brief.

import type { Character, GameState } from '../engine/index.ts';

const MANNERS = [
  'Speaks in short, clipped sentences. Hates wasted breath. Often answers with a single hard line first, then one reason.',
  'Leans on the sayings of the grandmothers and the old songs, and turns them to the matter at hand. Slow to come to the point.',
  'Answers a question with a question. Probes, tests the chief, makes them say what they really mean.',
  'Boastful. Measures everything against deeds of their own, names the beasts they killed and the winters they outlived.',
  'Dry and wry. Finds the dark joke in everything, even in hunger, and says grim things lightly.',
  'Formal and ritual. Opens and closes with courtesies to the chief and the ancestors, and keeps to proper forms even in anger.',
  'A storyteller. Wanders into a tale of something seen or heard, then pulls it back to make the point.',
  'Blunt and coarse. Speaks of guts, dung, blood and sweat without shame. Has no patience for fine words.',
  'Soft-spoken and careful. Hedges, qualifies, says "perhaps" and "it may be", and never wants to be the one who was wrong.',
  'Fierce and fervent. Swears by the ancestors and the spirits of the hills, speaks of omens, burns hot.',
  'Practical and counting. Thinks in mouths to feed, days of walking, spears and hands. Names quantities in rough human terms.',
  'Poetic. Speaks in images of animals, weather and water. Compares people to beasts and plans to rivers.',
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

const TICS = [
  "Has a habit of repeating the chief's last words back before answering.",
  'Often begins with "Hear me."',
  'Often ends a point with "So it is."',
  'Mentions their own aching knees or old wound now and then.',
  'Speaks of the dead as if they were still listening.',
  'Likes to say "Mark this."',
  'Clicks their tongue, and says "tch" when displeased.',
  'Sometimes speaks of themself as a beast they admire (the wolf, the heron, the boar).',
  'No particular habit; the manner says enough.',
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

/** A few lines describing how this advisor talks. Stable for the same game and advisor. */
export function voiceOf(state: GameState, c: Character): string {
  const manner = MANNERS[distinctIndex(state, c, MANNERS.length, 'manner')];
  const address = ADDRESS[distinctIndex(state, c, ADDRESS.length, 'address')];
  const tic = TICS[distinctIndex(state, c, TICS.length, 'tic')];
  const bent: string[] = [];
  if (c.traits.honesty < 35)
    bent.push('Slippery under the manner: changes the subject when pressed.');
  if (c.traits.ambition > 70) bent.push('Steers every talk toward more say for themself.');
  if (c.fear > 50) bent.push('Picks words carefully around the chief, out of fear.');
  if (c.favor < -20) bent.push('A cold edge shows through.');
  return [manner, address, `Habit, at most once in a while: ${tic}`, ...bent].join(' ');
}
