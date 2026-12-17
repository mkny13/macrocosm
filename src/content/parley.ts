import { CLAN_SLOT_IDS } from './clans.ts';
import { LEGACY_CLANS } from './legacy-clans.ts';
import type { BriefingInput } from './schema.ts';

// "Parley with {clan}": the chief faces another clan's chief at a meet (#238). One offline
// briefing per clan, opened by the engine (`parley: true` keeps it out of the normal draw).
// The speaker (or elder) is at the chief's side and carries each word, so even face to face the
// words can be softened, mistaken or bent. Effects land on the clan's TRUE feeling and memories.
function parley(c: { id: string; name: string; chief: { name: string } }): BriefingInput {
  return {
    id: `parley-${c.id}`,
    era: 'tribal',
    title: `Parley with ${c.name}`,
    presenter: 'speaker',
    weight: 1,
    parley: true,
    clanId: c.id,
    body: `${c.chief.name} of ${c.name} sits across the fire from you. {presenter} stands between you, ready to carry each word. Both bands watch to see what the two chiefs will say.`,
    options: [
      {
        id: 'offer',
        label: `Offer ${c.chief.name} meat and gifts, and ask for peace.`,
        clarity: 85,
        difficulty: 30,
        delegates: ['speaker', 'elder'],
        tempts: ['wealth', 'power'],
        success: { resources: { food: -8 }, clan: { kind: 'gift', weight: 9 } },
        partial: { resources: { food: -8 }, clan: { kind: 'gift', weight: 4 } },
        failure: { resources: { food: -8 }, clan: { kind: 'insult', weight: 2 } },
        divert: {
          resources: { food: -5 },
          delegate: { power: 6 },
          clan: { kind: 'gift', weight: -6 },
        },
        done: 'carried gifts across the fire',
      },
      {
        id: 'demand',
        label: `Demand that ${c.chief.name} keep to their own side of the land.`,
        clarity: 85,
        difficulty: 45,
        delegates: ['speaker', 'warleader'],
        tempts: ['glory', 'power'],
        success: { resources: { cohesion: 3 }, clan: { kind: 'insult', weight: 3 } },
        partial: { clan: { kind: 'insult', weight: 5 } },
        failure: { resources: { cohesion: -2 }, clan: { kind: 'insult', weight: 9 } },
        divert: { delegate: { power: 4 }, clan: { kind: 'insult', weight: -2 } },
        done: 'pressed a hard demand',
      },
      {
        id: 'ask',
        label: `Ask ${c.chief.name} what ${c.name} need, and what they have heard.`,
        clarity: 80,
        difficulty: 25,
        delegates: ['speaker', 'elder'],
        tempts: ['craft', 'recognition'],
        success: { resources: { knowledge: 2 } },
        partial: { resources: { knowledge: 1 } },
        failure: {},
        divert: { delegate: { power: 3 } },
        done: 'asked after their needs',
      },
      {
        id: 'marriage',
        label: `Propose a marriage between your fire and ${c.name}.`,
        clarity: 70,
        difficulty: 58,
        delegates: ['speaker', 'elder'],
        tempts: ['power', 'kin'],
        success: { clan: { kind: 'marriage', weight: 10 } },
        partial: { clan: { kind: 'marriage', weight: 4 } },
        failure: { clan: { kind: 'insult', weight: 4 } },
        divert: { delegate: { power: 6 }, clan: { kind: 'marriage', weight: -5 } },
        done: 'raised a marriage across the fire',
      },
      {
        id: 'leave',
        label: 'Say little, and rise to go.',
        clarity: 95,
        difficulty: 5,
        delegates: ['speaker', 'elder'],
        tempts: [],
        success: {},
        partial: {},
        failure: {},
        done: 'left the meet without a word given',
      },
    ],
  };
}

export function makeParleyBriefing(clanId: string): BriefingInput {
  return parley({
    id: clanId,
    name: `{clan:${clanId}}`,
    chief: { name: `{chief:${clanId}}` },
  });
}

// A new game's clans are slots (`clan-1`..`clan-4`), named from state; saves from before #253 keep
// their fixed clans' briefings.
export const PARLEY_BRIEFINGS: BriefingInput[] = [
  ...CLAN_SLOT_IDS.map((id) => makeParleyBriefing(id)),
  ...LEGACY_CLANS.map(parley),
];
