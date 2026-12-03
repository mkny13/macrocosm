import type { SetPieceInput } from './schema.ts';

// Set pieces are short multi-step decision scenes for big moments (DESIGN.md 7.13, D-023, D-024, D-040).
// The great hunt triggers once a year (late summer or autumn) and largely decides winter survival.

export const RAW_SET_PIECES: readonly SetPieceInput[] = [
  {
    id: 'the-great-hunt',
    title: 'The Great Hunt',
    era: 'tribal',
    when: { seasons: [1, 2] },
    resolutionSummary: 'The great hunt concludes and the kill fills the winter caches.',
    steps: [
      {
        id: 'quarry',
        title: 'Quarry and Ground',
        prompt:
          '{hunter} kneels by the tracks in the dust. "The great migration is passing. We must choose what prey to pursue and where our hunters make their stand."',
        options: [
          {
            id: 'small-game',
            label: 'Scour the scrub for sparse hares and birds',
            clarity: 85,
            difficulty: 35,
            delegates: ['huntmaster', 'warleader', 'elder'],
            riskyRole: false,
            success: { resources: { food: 35 }, delegate: { favor: 2 } },
            partial: { resources: { food: 15 } },
            failure: { resources: { food: 5 } },
            outcomeText: 'Hunters scoured the brush for small game and waterfowl.',
          },
          {
            id: 'gazelle',
            label: 'Run down gazelle on the open flats',
            clarity: 80,
            difficulty: 45,
            delegates: ['huntmaster', 'warleader'],
            riskyRole: false,
            success: { resources: { food: 55 }, delegate: { favor: 3 } },
            partial: { resources: { food: 25 } },
            failure: { resources: { food: 5 } },
            outcomeText: 'Hunters ran down the swift gazelle across the flint plain.',
          },
          {
            id: 'aurochs',
            label: 'Corner massive aurochs in the valley bottom',
            clarity: 70,
            difficulty: 70,
            delegates: ['huntmaster', 'warleader'],
            riskyRole: true,
            success: { resources: { food: 85 }, delegate: { favor: 6, power: 4 } },
            partial: { resources: { food: 35 } },
            failure: { resources: { food: 0, warriors: -1 } },
            outcomeText: 'Spears brought down the horned aurochs after a fierce struggle.',
          },
          {
            id: 'ibex',
            label: 'Stalk mountain ibex along the rocky crags',
            clarity: 75,
            difficulty: 55,
            delegates: ['huntmaster', 'warleader'],
            riskyRole: false,
            success: { resources: { food: 65 }, delegate: { favor: 4 } },
            partial: { resources: { food: 30 } },
            failure: { resources: { food: 5 } },
            outcomeText: 'Hunters cornered the agile ibex against the limestone cliffs.',
          },
        ],
      },
      {
        id: 'plan',
        title: 'Plan and Risky Role',
        prompt:
          'Decide how to execute the hunt, and choose who will take the dangerous lead in the line of thrust.',
        options: [
          {
            id: 'ambush',
            label: 'Concealed ambush at the watering pass',
            clarity: 85,
            difficulty: 45,
            delegates: ['huntmaster', 'warleader', 'elder'],
            riskyRole: false,
            success: { resources: { food: 15 } },
            partial: { resources: { food: 5 } },
            failure: { resources: { food: -5 } },
            outcomeText: 'Concealed hunters struck from blinds as the herd entered the pass.',
          },
          {
            id: 'drive',
            label: 'Drive the herd into a blind canyon with fire and shouting',
            clarity: 65,
            difficulty: 60,
            delegates: ['huntmaster', 'warleader'],
            riskyRole: true,
            success: { resources: { food: 25 } },
            partial: { resources: { food: 10 } },
            failure: { resources: { food: 0, warriors: -1 } },
            outcomeText: 'Beaters and fire drove the panicked herd into the canyon trap.',
          },
          {
            id: 'long-chase',
            label: 'Persistence hunt: run the herd down without pause',
            clarity: 75,
            difficulty: 65,
            delegates: ['huntmaster', 'warleader'],
            riskyRole: false,
            success: { resources: { food: 20 } },
            partial: { resources: { food: 10 } },
            failure: { resources: { food: 0 } },
            outcomeText: 'Tireless runners dogged the animals until the leaders collapsed.',
          },
        ],
      },
      {
        id: 'resolution',
        title: 'The Spoils and Return',
        prompt:
          'The hunt has concluded. The hunters return bearing carcasses, hides, and horns for the band.',
        options: [
          {
            id: 'conclude',
            label: 'Divide the kill among the hearths and smoke the meat',
            clarity: 100,
            difficulty: 10,
            delegates: ['huntmaster', 'elder', 'speaker'],
            success: {},
            partial: {},
            failure: {},
            outcomeText: 'The meat is cured and dried, bolstering supplies before the winter cold.',
          },
        ],
      },
    ],
  },
  {
    id: 'trading-meet',
    title: 'The Trading Meet',
    era: 'tribal',
    // Spring and winter, so a meet never crowds the great hunt (summer, autumn).
    when: { seasons: [0, 3] },
    clanMeet: { cooldown: 4, minFeeling: -20 },
    resolutionSummary: 'The envoys depart and the trading ground empties.',
    steps: [
      {
        id: 'offer',
        title: 'What You Lay Down',
        kind: 'negotiation',
        prompt:
          'Envoys of {clan} wait across the fire with empty hands held open. Say what you will lay on the ground between you.',
        options: [
          {
            id: 'goods-small',
            label: 'A small share of the stores',
            clarity: 100,
            difficulty: 0,
            trade: { kind: 'goods', cost: 10, value: 10, fits: ['game', 'water'] },
          },
          {
            id: 'goods-large',
            label: 'A full load of dried meat',
            clarity: 100,
            difficulty: 0,
            trade: { kind: 'goods', cost: 25, value: 25, fits: ['game', 'water'] },
          },
          {
            id: 'rite',
            label: 'A story and a rite at your fire',
            clarity: 100,
            difficulty: 0,
            trade: { kind: 'rite', cost: 0, value: 8, fits: ['marriages', 'allies'] },
          },
          {
            id: 'promise',
            label: 'A promise of aid, to be remembered',
            clarity: 100,
            difficulty: 0,
            trade: { kind: 'promise', cost: 0, value: 12, fits: ['allies', 'game'] },
          },
        ],
      },
      {
        id: 'respond',
        title: 'Their Answer',
        kind: 'negotiation',
        prompt: 'The envoys confer in low voices, then name their terms.',
        options: [
          {
            id: 'accept',
            label: 'Accept their terms',
            clarity: 100,
            difficulty: 0,
          },
          {
            id: 'push',
            label: 'Push for more',
            clarity: 100,
            difficulty: 0,
          },
          {
            id: 'walk',
            label: 'Walk away from the meet',
            clarity: 100,
            difficulty: 0,
          },
        ],
      },
      {
        id: 'resolution',
        title: 'The Envoys Depart',
        kind: 'negotiation',
        prompt: 'What was said at the fire will be remembered.',
        options: [
          {
            id: 'conclude',
            label: 'Let them go',
            clarity: 100,
            difficulty: 0,
          },
        ],
      },
    ],
  },
];
