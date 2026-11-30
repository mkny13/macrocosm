import type { FactorInput } from './schema.ts';

// Factors: one plain line each, drawn from the state of the tribe. A matter is a seed (a briefing)
// plus 1-2 of these. The text is the offline fallback and the input to the model-written scene.
// People and history factors also need a fact the engine checks (see engine/compose.ts):
// `subject` binds an advisor; the three history ids read the seed's last settlement, and the two
// thread factors bind an open thread (`{thread}` is its title).

export const RAW_FACTORS: FactorInput[] = [
  // place: the season and the ground under the band
  {
    id: 'place-hard-winter',
    family: 'place',
    text: 'Winter has the camp in its teeth and every fire is counted.',
    when: { seasons: [3] },
    weight: 3,
    scalePct: 110,
  },
  {
    id: 'place-high-summer',
    family: 'place',
    text: 'The summer heat is heavy and tempers run short at the water.',
    when: { seasons: [1, 2] },
    weight: 3,
  },
  {
    id: 'place-drought-year',
    family: 'place',
    text: 'The dry year has thinned the streams and soured the ground.',
    when: { requiresFlags: ['env-drought-hit'] },
    weight: 4,
    scalePct: 110,
  },
  // band: what the leader believes about the people
  {
    id: 'band-hungry',
    family: 'band',
    text: 'The stores are low and people have begun to count mouths.',
    when: { below: { food: 60 } },
    weight: 3,
    scalePct: 115,
  },
  {
    id: 'band-restless',
    family: 'band',
    text: 'The band is restless, and small quarrels spread quickly.',
    when: { below: { cohesion: 40 } },
    weight: 3,
    scalePct: 110,
  },
  {
    id: 'band-few-hands',
    family: 'band',
    text: 'Too few hands remain after the lean seasons, and everyone feels the gaps.',
    when: { below: { population: 45 } },
    weight: 3,
    scalePct: 110,
  },
  // people: an advisor who carries something from before
  {
    id: 'people-grudge',
    family: 'people',
    text: 'Someone on the council still carries a grudge against you and watches how you choose.',
    when: {},
    weight: 3,
    subject: 'grudge',
    scalePct: 105,
  },
  {
    id: 'people-debt',
    family: 'people',
    text: 'Someone on the council feels they are owed, and means to be heard.',
    when: {},
    weight: 3,
    subject: 'debt',
    scalePct: 95,
  },
  {
    id: 'people-plotting',
    family: 'people',
    text: 'There are whispers that one of your advisors is working against you.',
    when: {},
    weight: 2,
    subject: 'plotting',
    scalePct: 110,
  },
  // outsiders
  {
    id: 'outsiders-rival-strong',
    family: 'outsiders',
    text: 'The rival clan has grown bold and its scouts are seen near the camp.',
    when: { rivalAbove: 20 },
    weight: 3,
    scalePct: 115,
  },
  {
    id: 'outsiders-raid-fear',
    family: 'outsiders',
    text: 'Word of a coming raid has the whole camp looking over its shoulder.',
    when: { requiresFlags: ['rival-threat'] },
    weight: 3,
    scalePct: 110,
  },
  {
    id: 'outsiders-strangers',
    family: 'outsiders',
    text: 'Strangers have been seen near the camp, and no one knows what they want.',
    when: { requiresFlags: ['stranger-contact'] },
    weight: 3,
  },
  // history: how this matter went before
  {
    id: 'history-settled-before',
    family: 'history',
    text: 'This matter was settled before, and people remember how.',
    when: {},
    weight: 3,
  },
  {
    id: 'history-went-badly',
    family: 'history',
    text: 'The last order on this went badly, and nobody has forgotten it.',
    when: {},
    weight: 3,
    scalePct: 110,
  },
  {
    id: 'history-went-well',
    family: 'history',
    text: 'The last order on this went well, and people expect the same again.',
    when: {},
    weight: 3,
    scalePct: 95,
  },
  // history: a lead the chief opened, still running (#184). Eligible only with a matching thread.
  {
    id: 'history-thread-stirring',
    family: 'history',
    text: 'Talk keeps returning to {thread}: it has not gone away.',
    when: {},
    weight: 2,
    requiresOpenThread: 'stirring',
  },
  {
    id: 'history-thread-close',
    family: 'history',
    text: '{thread} is close to coming to a head, and everyone can feel it.',
    when: {},
    weight: 2,
    requiresOpenThread: 'close',
    scalePct: 105,
  },
];
