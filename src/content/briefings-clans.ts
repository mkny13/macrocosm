import { CLAN_SLOT_IDS } from './clans.ts';
import { LEGACY_CLANS } from './legacy-clans.ts';
import type { BriefingInput } from './schema.ts';

// "Send word to {clan}": one offline briefing per clan, offered once the band has met them.
// The speaker carries the word, so every option can be softened, misunderstood or pocketed.
// Effects land on the clan's TRUE feeling and memories (`clan` effects, weight = how much).
// A new game's clans are slots (`clan-1`..`clan-4`): the text uses `{clan:ID}` and `{chief:ID}`,
// filled from state. Saves from before #253 keep a briefing per fixed clan with its name inline.
function sendWord(id: string, clan: string, chief: string): BriefingInput {
  return {
    id: `send-word-${id}`,
    era: 'tribal',
    title: `Send word to ${clan}`,
    presenter: 'speaker',
    weight: 4,
    when: { clanMet: id },
    clanId: id,
    body: `{presenter} says: "${chief} of ${clan} is within a few days' walk. They watch us as we watch them. Shall I carry word to their fire, and what shall I say?"`,
    options: [
      {
        id: 'gift',
        label: 'Send a gift of meat and flint, with kind words.',
        clarity: 80,
        difficulty: 35,
        delegates: ['speaker', 'elder'],
        tempts: ['wealth', 'power'],
        serves: ['keep-peace'],
        success: { resources: { food: -8 }, clan: { kind: 'gift', weight: 8 } },
        partial: { resources: { food: -8 }, clan: { kind: 'gift', weight: 3 } },
        failure: { resources: { food: -8 }, clan: { kind: 'insult', weight: 2 } },
        divert: {
          resources: { food: -4 },
          delegate: { power: 5 },
          clan: { kind: 'gift', weight: -5 },
        },
        done: 'carried gifts to their fire',
      },
      {
        id: 'warning',
        label: 'Warn them off our hunting grounds, plainly.',
        clarity: 80,
        difficulty: 45,
        delegates: ['speaker', 'warleader'],
        tempts: ['glory', 'power'],
        serves: ['show-strength'],
        success: { resources: { cohesion: 2 }, clan: { kind: 'insult', weight: 3 } },
        partial: { clan: { kind: 'insult', weight: 4 } },
        failure: { resources: { cohesion: -1 }, clan: { kind: 'insult', weight: 8 } },
        divert: { delegate: { power: 4 }, clan: { kind: 'insult', weight: -2 } },
        done: 'carried a warning to their fire',
      },
      {
        id: 'marriage',
        label: 'Open talk of a marriage between our fires.',
        clarity: 60,
        difficulty: 55,
        delegates: ['speaker', 'elder'],
        tempts: ['kin', 'power'],
        serves: ['keep-peace'],
        success: { clan: { kind: 'marriage', weight: 10 } },
        partial: { clan: { kind: 'marriage', weight: 4 } },
        failure: { clan: { kind: 'insult', weight: 4 } },
        divert: { delegate: { power: 5 }, clan: { kind: 'marriage', weight: -4 } },
        done: 'raised talk of a marriage',
      },
      {
        id: 'nothing',
        label: 'Say nothing. Let it lie.',
        clarity: 95,
        difficulty: 5,
        delegates: ['speaker', 'elder'],
        tempts: [],
        success: {},
        partial: {},
        failure: {},
        done: 'let the matter lie',
      },
    ],
  };
}

export const CLAN_BRIEFINGS: BriefingInput[] = [
  ...CLAN_SLOT_IDS.map((id) => sendWord(id, `{clan:${id}}`, `{chief:${id}}`)),
  ...LEGACY_CLANS.map((c) => sendWord(c.id, c.name, c.chief.name)),
];
