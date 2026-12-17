import type { StandingDirectiveInput } from './schema.ts';

export const TRIBAL_STANDING: StandingDirectiveInput[] = [
  {
    id: 'ration-stores',
    label: 'Ration the stores',
    description:
      'Set aside grain and dried meat each season against winter, accepting grumbling from the hearths.',
    offices: ['elder'],
    difficulty: 40,
    loadCost: 1,
    success: { resources: { food: 2, cohesion: -1 } },
    partial: { resources: { food: 1, cohesion: -1 } },
    failure: { resources: { cohesion: -2 } },
    reportText: {
      success:
        '{holder}: "We measured every basket. The stores grow, though the hearths complain."',
      partial: '{holder}: "The count was hard. We saved what little we could from eager hands."',
      failure: '{holder}: "The folk would not bear the smaller shares. We could save nothing."',
    },
  },
  {
    id: 'hunt-near-camp',
    label: 'Hunt only near camp',
    description:
      'Forbid long expeditions; keep hunters close to defend the shelters and bring in small game.',
    offices: ['huntmaster'],
    difficulty: 35,
    loadCost: 1,
    success: { resources: { food: 1 } },
    partial: { resources: { food: 0 } },
    failure: { resources: { food: -1 } },
    reportText: {
      success:
        '{holder}: "The valley snares were full, and no hunter had to sleep away from camp."',
      partial:
        '{holder}: "Nearby brush gave only hares and fowl, but the hunters stayed in sight."',
      failure:
        '{holder}: "Game fled the paths near camp. The young hunters came back empty-handed."',
    },
  },
  {
    id: 'watch-direction',
    label: 'Keep scouts watching a direction',
    description: 'Post vigilant lookouts along the ridgeline to warn of strangers on the move.',
    offices: ['huntmaster', 'warleader'],
    difficulty: 45,
    loadCost: 1,
    success: { rivalStrength: -1 },
    partial: {},
    failure: { rivalStrength: 1 },
    reportText: {
      success:
        '{holder}: "The ridgeline watchers kept fires unlit and saw every plume of smoke on the horizon."',
      partial: '{holder}: "The winds were cruel on the ridge, but our lookouts held their ground."',
      failure: '{holder}: "A sudden mist blinded the watch; our scouts lost track of the passes."',
    },
  },
  {
    id: 'guard-camp',
    label: 'Guard the camp at night',
    description: 'Set armed watches around the sleeping circle from dusk until the morning star.',
    offices: ['warleader'],
    difficulty: 40,
    loadCost: 1,
    success: { resources: { cohesion: 1 }, rivalStrength: -1 },
    partial: { resources: { cohesion: 0 } },
    failure: { resources: { cohesion: -1 } },
    reportText: {
      success:
        '{holder}: "Spears stood at every path through the dark. The camp slept without fear."',
      partial:
        '{holder}: "The watch was weary in the small hours, but dawn came without incident."',
      failure:
        '{holder}: "Watchers nodded off in the cold. Shadows passed close before anyone stirred."',
    },
  },
  {
    id: 'watch-advisor',
    label: 'Watch a named advisor',
    description: "Quietly track an advisor's meetings, whispers, and private dealings.",
    offices: ['speaker', 'elder'],
    difficulty: 50,
    loadCost: 1,
    target: 'character',
    revealTargetTrait: 'loyalty',
    success: {},
    partial: {},
    failure: {},
    reportText: {
      success:
        '{holder}: "We watched {target} closely this season and learned where their heart truly lies."',
      partial:
        '{holder}: "{target} is guarded and stays among kin. We glimpsed little of their private mind."',
      failure:
        '{holder}: "{target} noticed our eyes upon them and turned cold. We learned nothing."',
    },
  },
  {
    id: 'train-young-hunters',
    label: 'Train young hunters',
    description: 'Drill the youths in spearcraft, tracking, and reading signs in the brush.',
    offices: ['huntmaster'],
    difficulty: 40,
    loadCost: 1,
    success: { resources: { warriors: 2, food: 1 } },
    partial: { resources: { food: 1 } },
    failure: { resources: { food: -1 } },
    boostsBriefings: { ids: ['great-hunt', 'elk-hunt', 'hunt-plains'], bonus: 10 },
    reportText: {
      success: '{holder}: "The youths have steadier hands and read tracks without hesitation now."',
      partial: '{holder}: "The training was rough and bruised many, but some learn the craft."',
      failure:
        '{holder}: "The youths grew impatient and broke several spears. Little was learned."',
    },
  },
  {
    id: 'recruit-warriors',
    label: 'Muster young warriors',
    description:
      'Drill promising youths with spear and shield so the warband grows with the tribe.',
    offices: ['warleader'],
    difficulty: 40,
    loadCost: 1,
    success: { resources: { warriors: 2 } },
    partial: { resources: { warriors: 1 } },
    failure: { resources: { cohesion: -1 } },
    reportText: {
      success: '{holder}: "The young bloods took to the spear. New warriors stand the watch."',
      partial: '{holder}: "A few youths proved steady enough to join the warband."',
      failure: '{holder}: "Tempers flared in the sparring circle. Bruised ribs, no new spears."',
    },
  },
  {
    id: 'keep-peace-strangers',
    label: 'Keep peace with strangers',
    description:
      'Send peaceful tokens and calm words to foreign travelers passing through our lands.',
    offices: ['speaker'],
    target: 'clan',
    difficulty: 45,
    loadCost: 1,
    success: { resources: { cohesion: 1, knowledge: 1 }, clan: { kind: 'gift', weight: 2 } },
    partial: { resources: { cohesion: 1 }, clan: { kind: 'gift', weight: 1 } },
    failure: { resources: { cohesion: -1 }, clan: { kind: 'insult', weight: 3 } },
    reportText: {
      success:
        '{holder}: "We traded quiet greetings and salt with passing wanderers. No blood was spilled."',
      partial:
        '{holder}: "The strangers were suspicious, but our words kept spears in their sheaths."',
      failure:
        '{holder}: "Angry words were exchanged at the creek. Peace barely held, and distrust lingers."',
    },
  },
];
