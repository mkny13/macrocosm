// The other clan's chief, voiced by the model at a parley (#238). Built only from what that
// chief would know: the clan's own content, how the clan TRULY feels about the band, and what
// the clan remembers of it. The chief knows these; the player does not, and the speaker may
// shade them. The prompt never carries `traits`, resource numbers, the clan's size or feeling
// as numbers, the rival strength, or any advisor's hidden state: words, not numbers. The model
// phrases; the engine decides (DESIGN.md "Natural language").

import { getMotivator } from '../content/index.ts';
import {
  clanFeelingWords,
  clanIdentity,
  type GameState,
  hasOffice,
  type Pending,
  parleyThread,
} from '../engine/index.ts';
import { foreignPersonaWorldLine } from './worldLine.ts';

const TEMPERAMENT: Record<string, string> = {
  proud: 'proud: slights are remembered, and you will not be seen to beg',
  wary: 'wary: you trust slowly and watch hands more than faces',
  generous:
    'generous: you give freely to those who give honestly, and take insult as a stranger would',
  grasping: 'grasping: you weigh every gift against what more could be had',
  'hot-headed': 'hot-headed: your anger comes fast and your forgiveness slowly',
};

const NEED: Record<string, string> = {
  game: 'good hunting ground',
  water: 'reliable water',
  marriages: 'marriages that bind fires together',
  allies: 'allies against rivals',
};

const FEELING_LINE: Record<string, string> = {
  hostile:
    'You hate this band and would sooner see it gone. Show it, within the manners of a meet.',
  cold: 'You are cold toward this band. You give nothing for free.',
  wary: 'You are wary of this band: willing to listen, not yet willing to trust.',
  warm: 'You are warm toward this band and want it as a friend, within your own interests.',
  devoted: 'You are devoted to this band and speak as to kin.',
};

const turnWord = (state: GameState, turn: number) =>
  state.turn - turn <= 0
    ? 'this season'
    : state.turn - turn === 1
      ? 'last season'
      : 'some seasons ago';

/** The prompt for voicing one clan's chief. Distinct per clan; contains no hidden numbers. */
export function buildClanPersona(
  state: GameState,
  clanId: string,
  matter?: { title: string; stakes: string },
): string {
  const def = clanIdentity(state, clanId);
  const truth = state.clans.truth[clanId];
  if (!def || !truth) return '';
  const motive = getMotivator(def.chief.motivator);
  const mood = clanFeelingWords(truth.feeling);
  const remembered = truth.memories.length
    ? truth.memories.map((m) => `  - ${turnWord(state, m.turn)}: ${m.summary}`).join('\n')
    : '  - Nothing of note between your people and theirs yet.';
  return `You are ${def.chief.name}, chief of ${def.name}, at a meet with ${state.leaderName}, chief of ${state.tribeName}. You are a person with your own people and your own interests, not a servant of the other chief.

WHO YOU ARE
- Driven by ${motive.name.toLowerCase()}: ${motive.description.toLowerCase()}.
- Temperament: ${TEMPERAMENT[def.temperament] ?? def.temperament}.
- Your people need: ${def.needs.map((n) => NEED[n] ?? n).join('; ')}.

${matter ? `WHAT THIS MEET IS ABOUT\n- An old lead between your peoples: ${matter.title}. At stake: ${matter.stakes}. Raise it in your own interest.\n\n` : ''}HOW YOUR PEOPLE TRULY FEEL ABOUT THIS BAND (you know this; ${state.leaderName} does not)
- ${FEELING_LINE[mood] ?? FEELING_LINE.wary}
- What your people remember of them:
${remembered}

HOW TO SPEAK
- Speak only for yourself, in a few plain sentences, in the voice of a ${foreignPersonaWorldLine(state)}
- You may mention the memories above if they matter to you. Do not state numbers of any kind; speak of "many", "few", "a hard winter".
- You know nothing of ${state.tribeName}'s stores, fighters, councils or quarrels beyond what you have seen with your own eyes. Never claim to.
- If the band's speaker is translating, you may notice a word that does not sit right and say so. You decide nothing: the game settles what the meet comes to.`;
}

/** The parley matter as the audience and the judge show it: who is across the fire, and how to voice them. */
export function parleyBlock(state: GameState, p: Pending): string {
  const clanId = p.parley?.clanId ?? p.joinRequest?.clanId;
  if (!clanId) return '';
  const def = clanIdentity(state, clanId);
  if (!def) return '';
  const speaker = state.characters.find((c) => hasOffice(c, 'speaker') && c.alive);
  if (p.joinRequest && !p.parley) {
    return `  ${def.chief.name} of ${def.name} stands at your firelight, asking to join the band and take a council seat.${speaker ? ` ${speaker.name}, the speaker, stands by and translates, and may colour what is said.` : ''} Voice ${def.chief.name} from the persona below; the player is the chief. The words do not settle it: the matter is settled by give_order with this matter_id (accept or refuse).
  --- persona of ${def.chief.name} ---
${buildClanPersona(state, clanId)
  .split('\n')
  .map((l) => `  ${l}`)
  .join('\n')}
  --- end persona ---`;
  }
  const lead = parleyThread(state, p);
  const leadLine = lead
    ? `\n  This meet comes of an old lead: ${lead.title}. At stake: ${lead.stakes}. It is what the two chiefs must settle; if the chief only rises to leave, it will cost the band.`
    : '';
  return `  This is a face-to-face PARLEY with ${def.chief.name} of ${def.name}.${speaker ? ` ${speaker.name}, the speaker, stands by and translates, and may colour what is said.` : ''}${leadLine} Voice ${def.chief.name} from the persona below; the player is the chief. The words do not settle it: the matter is settled by give_order with this matter_id.
  --- persona of ${def.chief.name} ---
${buildClanPersona(state, clanId, lead ? { title: lead.title, stakes: lead.stakes } : undefined)
  .split('\n')
  .map((l) => `  ${l}`)
  .join('\n')}
  --- end persona ---`;
}
