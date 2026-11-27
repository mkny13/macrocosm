import type { BriefingInput, EnvironmentEventInput } from './schema.ts';

export const ENVIRONMENT_BRIEFINGS: readonly BriefingInput[] = [
  {
    id: 'drought-water-crisis',
    era: 'tribal',
    title: 'The Dry Throat',
    presenter: 'elder',
    weight: 1,
    once: false,
    when: { minTurn: 999 }, // Triggered via environment events
    body: '{presenter} holds up a cracked clay bowl scraped dry. "The springs weep only sand. If the children do not drink before tomorrow\'s sun, the camp will wither where it stands."',
    options: [
      {
        id: 'dig-mud-pits',
        label: 'Dig deep into the dried wadi bed for groundwater',
        clarity: 75,
        difficulty: 65,
        delegates: ['elder', 'huntmaster'],
        tempts: ['tradition', 'duty'],
        success: { resources: { food: -5, cohesion: 5 }, delegate: { favor: 6 } },
        partial: { resources: { food: -10, population: -1 }, delegate: { favor: 2 } },
        failure: {
          resources: { food: -15, population: -3, cohesion: -6 },
          delegate: { favor: -6 },
        },
        done: 'dug deep into the wadi bed for groundwater',
      },
      {
        id: 'water-rations',
        label: 'Strictly ration the remaining water skin stores',
        clarity: 85,
        difficulty: 45,
        delegates: ['elder', 'speaker'],
        tempts: ['duty'],
        success: { resources: { cohesion: -4 }, delegate: { loyalty: 4 } },
        partial: { resources: { cohesion: -8, population: -2 }, delegate: { loyalty: 1 } },
        failure: { resources: { cohesion: -12, population: -4 }, delegate: { loyalty: -4 } },
        done: 'locked the water skins and rationed every drop',
      },
      {
        id: 'scout-mountain-springs',
        label: 'Scout the high limestone ridges for living springs',
        clarity: 70,
        difficulty: 70,
        delegates: ['huntmaster', 'warleader'],
        tempts: ['glory', 'recognition'],
        success: { resources: { food: -8, knowledge: 6 }, delegate: { power: 5 } },
        partial: { resources: { food: -12, warriors: -1 }, delegate: { power: 2 } },
        failure: { resources: { food: -18, warriors: -2, cohesion: -5 }, delegate: { favor: -8 } },
        done: 'scouted the high limestone ridges for living springs',
      },
    ],
  },
  {
    id: 'winter-freeze-hardship',
    era: 'tribal',
    title: 'Iron Frost',
    presenter: 'huntmaster',
    weight: 1,
    once: false,
    when: { minTurn: 999 },
    body: '{presenter} kicks a frozen skin of fat that rings like stone. "If we do not burn what we value, three families will not see the sunrise."',
    options: [
      {
        id: 'burn-timbers',
        label: 'Burn spare tool hafts and tent poles to keep the hearths roaring',
        clarity: 80,
        difficulty: 50,
        delegates: ['huntmaster', 'elder'],
        tempts: ['duty', 'craft'],
        success: { resources: { knowledge: -4, cohesion: 6 }, delegate: { favor: 4 } },
        partial: { resources: { knowledge: -8, cohesion: 2 } },
        failure: {
          resources: { knowledge: -12, population: -3, cohesion: -6 },
          delegate: { favor: -6 },
        },
        done: 'burned tool hafts and poles to keep the fires high',
      },
      {
        id: 'slaughter-pack-beasts',
        label: 'Slaughter pack animals and boil hot broth for all',
        clarity: 75,
        difficulty: 60,
        delegates: ['huntmaster', 'warleader'],
        tempts: ['glory'],
        success: { resources: { food: 15, cohesion: 5 }, delegate: { power: 4 } },
        partial: { resources: { food: 8, cohesion: 1 } },
        failure: { resources: { food: -5, population: -3, cohesion: -8 }, delegate: { favor: -8 } },
        done: 'slaughtered our beasts to feed the shivering families',
      },
      {
        id: 'crowd-caverns',
        label: 'Pack the entire band into deep limestone caverns',
        clarity: 65,
        difficulty: 70,
        delegates: ['elder', 'speaker'],
        tempts: ['tradition', 'faith'],
        success: { resources: { food: -10, cohesion: 8 }, delegate: { favor: 5 } },
        partial: { resources: { food: -15, population: -2, cohesion: 3 } },
        failure: {
          resources: { food: -20, population: -5, cohesion: -10 },
          delegate: { favor: -10 },
        },
        done: 'crowded the clan into deep rock recesses',
      },
    ],
  },
  {
    id: 'fever-in-the-camp',
    era: 'tribal',
    title: 'Breath of Fire',
    presenter: 'elder',
    weight: 1,
    once: false,
    when: { minTurn: 999 },
    body: '{presenter} points with an ash stick toward the far shelters where moaning rises. "The sickness takes the young and the weavers first. If we let it run, {tribe} will lose a third of our fire-tenders."',
    options: [
      {
        id: 'quarantine-sick',
        label: 'Quarantine the afflicted shelters beyond the camp trench',
        clarity: 85,
        difficulty: 60,
        delegates: ['elder', 'warleader'],
        tempts: ['duty', 'power'],
        success: { resources: { cohesion: -6, population: -1 }, delegate: { favor: 3 } },
        partial: { resources: { cohesion: -10, population: -3 } },
        failure: { resources: { cohesion: -15, population: -5 }, delegate: { favor: -8 } },
        done: 'isolated the infected shelters beyond the trench',
      },
      {
        id: 'herbal-smoke',
        label: 'Burn bitter mountain sage and steam the dwellings',
        clarity: 70,
        difficulty: 65,
        delegates: ['elder', 'huntmaster'],
        tempts: ['craft', 'tradition'],
        success: { resources: { food: -10, cohesion: 6 }, delegate: { favor: 6 } },
        partial: { resources: { food: -15, population: -2, cohesion: 1 } },
        failure: {
          resources: { food: -20, population: -4, cohesion: -6 },
          delegate: { favor: -6 },
        },
        done: 'smoked the shelters with mountain herbs and resin',
      },
      {
        id: 'ritual-cleansing',
        label: 'Appease ancestral spirits with sacred offerings and song',
        clarity: 75,
        difficulty: 55,
        delegates: ['elder', 'speaker'],
        tempts: ['faith'],
        success: { resources: { food: -12, cohesion: 8 }, delegate: { favor: 8 } },
        partial: { resources: { food: -18, population: -2, cohesion: 3 } },
        failure: {
          resources: { food: -24, population: -4, cohesion: -8 },
          delegate: { favor: -8 },
        },
        done: 'performed ancestral rites and spirit cleansing',
      },
    ],
  },
  {
    id: 'grass-fire-approaching',
    era: 'tribal',
    title: 'Wall of Smoke',
    presenter: 'huntmaster',
    weight: 1,
    once: false,
    when: { minTurn: 999 },
    body: '{presenter} grips a charred spear haft. "The wind carries cinders into our hair. We have one turn of the sun before the brush fire engulfs our stores."',
    options: [
      {
        id: 'back-burn',
        label: 'Back-burn the perimeter brush to starve the oncoming blaze',
        clarity: 70,
        difficulty: 75,
        delegates: ['huntmaster', 'warleader'],
        tempts: ['glory', 'duty'],
        success: { resources: { food: -5, warriors: -1 }, delegate: { power: 6 } },
        partial: { resources: { food: -12, warriors: -2 }, delegate: { power: 2 } },
        failure: { resources: { food: -22, warriors: -3, cohesion: -8 }, delegate: { favor: -10 } },
        done: 'set a counter-burn to consume the dry fuel',
      },
      {
        id: 'wet-hides-defense',
        label: 'Beat out flames with wet hides and dig an earthen trench',
        clarity: 80,
        difficulty: 65,
        delegates: ['huntmaster', 'elder'],
        tempts: ['duty'],
        success: { resources: { food: -8, cohesion: 4 }, delegate: { favor: 4 } },
        partial: { resources: { food: -15, population: -2, cohesion: -2 } },
        failure: {
          resources: { food: -24, population: -4, cohesion: -8 },
          delegate: { favor: -8 },
        },
        done: 'doused hides in water to smother sparks at the line',
      },
      {
        id: 'salvage-and-retreat',
        label: 'Drag grain sacks to high rocky bluffs and let the brush burn',
        clarity: 85,
        difficulty: 50,
        delegates: ['huntmaster', 'speaker'],
        tempts: ['tradition'],
        success: { resources: { food: -12, cohesion: -4 }, delegate: { favor: 2 } },
        partial: { resources: { food: -18, cohesion: -8 } },
        failure: {
          resources: { food: -26, population: -2, cohesion: -12 },
          delegate: { favor: -8 },
        },
        done: 'carried the essential stores up the rocky bluffs',
      },
    ],
  },
  {
    id: 'herds-depart-valley',
    era: 'tribal',
    title: 'Vanishing Tracks',
    presenter: 'huntmaster',
    weight: 1,
    once: false,
    when: { minTurn: 999 },
    body: '{presenter} crouches over split hoofprints in the dry dirt. "The valley is silent. If we wait here, the smoke racks will hang empty before autumn frosts."',
    options: [
      {
        id: 'long-range-patrols',
        label: 'Send hunting parties on long patrols to shadow the migration',
        clarity: 75,
        difficulty: 70,
        delegates: ['huntmaster', 'warleader'],
        tempts: ['glory', 'craft'],
        success: { resources: { food: 25, warriors: -1 }, delegate: { power: 5 } },
        partial: { resources: { food: 10, warriors: -2 }, delegate: { power: 2 } },
        failure: { resources: { food: -10, warriors: -3, cohesion: -5 }, delegate: { favor: -8 } },
        done: 'ranged deep into the plains tracking the herd',
      },
      {
        id: 'trap-small-game',
        label: 'Turn snares to hares, rock hyrax, and valley birds',
        clarity: 85,
        difficulty: 55,
        delegates: ['huntmaster', 'elder'],
        tempts: ['craft', 'duty'],
        success: { resources: { food: 12, cohesion: 3 }, delegate: { favor: 4 } },
        partial: { resources: { food: 5 } },
        failure: { resources: { food: -5, cohesion: -4 }, delegate: { favor: -4 } },
        done: 'set snare lines for birds and small scrub game',
      },
      {
        id: 'break-camp-prep',
        label: 'Order the band to ready pack bags and follow the migration',
        clarity: 80,
        difficulty: 65,
        delegates: ['huntmaster', 'speaker'],
        tempts: ['tradition'],
        success: { resources: { food: -5, knowledge: 5, cohesion: 6 }, delegate: { favor: 5 } },
        partial: { resources: { food: -12, cohesion: 2 } },
        failure: { resources: { food: -20, cohesion: -6 }, delegate: { favor: -8 } },
        done: 'readied the band to follow the migration hoof-trails',
      },
    ],
  },
];

export const RAW_ENVIRONMENT_EVENTS: readonly EnvironmentEventInput[] = [
  {
    id: 'drought-summer',
    title: 'The Bitter Drought',
    weight: 12,
    when: {
      seasons: [1], // Summer
      maxPlaceTraits: { water: 65 },
    },
    reporter: 'elder',
    flavorText:
      '{presenter} sifts powder between cracked fingers. "The mud has split like dry bone. The watering holes smell of rot and baking scum."',
    effects: {
      resources: { food: -8 },
      placeTraits: { water: -25 },
      flags: ['env-drought-hit'],
    },
    followUpBriefingId: 'drought-water-crisis',
  },
  {
    id: 'winter-freeze',
    title: 'The Great Frost',
    weight: 12,
    when: {
      seasons: [3], // Winter
    },
    reporter: 'huntmaster',
    flavorText:
      '{presenter} rubs frostbitten knuckles over the dying hearth. "The cold came down from northern peaks in a single night. The ground is iron; our elders shake with chill."',
    effects: {
      resources: { food: -10 },
      placeTraits: { shelter: -15 },
      flags: ['env-freeze-hit'],
    },
    followUpBriefingId: 'winter-freeze-hardship',
  },
  {
    id: 'band-sickness',
    title: 'The Shaking Cough',
    weight: 10,
    when: {
      seasons: [2, 3], // Autumn, Winter
    },
    reporter: 'elder',
    flavorText:
      '{presenter} stands apart from the fire, wrapping linen over mouth and nose. "A spotted fever creeps through the shelters. Skin burns hot before breath rattles."',
    effects: {
      resources: { population: -1 },
      flags: ['env-fever-hit'],
    },
    followUpBriefingId: 'fever-in-the-camp',
  },
  {
    id: 'grass-fire',
    title: 'The Steppe Blaze',
    weight: 8,
    when: {
      seasons: [1, 2], // Summer, Autumn
      placeKinds: ['steppe-edge', 'valley', 'hill-country'],
    },
    reporter: 'huntmaster',
    flavorText:
      '{presenter} wipes soot from red-rimmed eyes. "A wall of flame runs before the east wind. Dried scrub roars like a stampeding herd, driving straight toward the tents."',
    effects: {
      placeTraits: { shelter: -20, game: -15 },
      flags: ['env-fire-hit'],
    },
    followUpBriefingId: 'grass-fire-approaching',
  },
  {
    id: 'herds-moving-on',
    title: 'The Gazelle Scatter',
    weight: 10,
    when: {
      seasons: [1, 2], // Summer, Autumn
      placeKinds: ['steppe-edge', 'valley', 'hill-country'],
      minPlaceTraits: { game: 35 },
    },
    reporter: 'huntmaster',
    flavorText:
      '{presenter} points past the scrub oaks toward dust on the south horizon. "The gazelle caught scent of dry springs. The main herd has moved south across the salt flats."',
    effects: {
      placeTraits: { game: -25 },
      flags: ['env-herds-moved'],
    },
    followUpBriefingId: 'herds-depart-valley',
  },
  {
    id: 'cereal-abundance',
    title: 'A Golden Harvest',
    weight: 14,
    when: {
      seasons: [0, 1], // Spring, Summer
      placeKinds: ['valley', 'hill-country', 'river-ford', 'lake-shore'],
    },
    reporter: 'elder',
    flavorText:
      '{presenter} rubs wild emmer grains in rough palms. "The hillside is thick with heavy wheat and sweet wild lentils. The baskets overflow before noon."',
    effects: {
      resources: { food: 22, cohesion: 4 },
    },
  },
  {
    id: 'arriving-aurochs',
    title: 'The Aurochs Migration',
    weight: 12,
    when: {
      seasons: [0, 2], // Spring, Autumn
      placeKinds: ['valley', 'river-ford', 'forest-ridge'],
    },
    reporter: 'huntmaster',
    flavorText:
      '{presenter} whispers, crouching behind the reed blinds. "Great horns in the mist. A hundred head of black aurochs have entered the low valley."',
    effects: {
      resources: { food: 18 },
      placeTraits: { game: 20 },
    },
  },
  {
    id: 'flash-flood',
    title: 'The Wadi Torrents',
    weight: 8,
    when: {
      seasons: [0, 3], // Spring, Winter
      placeKinds: ['valley', 'river-ford', 'lake-shore'],
    },
    reporter: 'warleader',
    flavorText:
      '{presenter} points toward the canyon mouth where water rushes. "A wall of brown mud roared down without rain in our sky. The river ford is drowned in roaring floodwaters."',
    effects: {
      resources: { food: -12 },
      placeTraits: { shelter: -15, danger: 10 },
    },
  },
  {
    id: 'spring-melt',
    title: 'The Living Springs',
    weight: 12,
    when: {
      seasons: [0], // Spring
    },
    reporter: 'speaker',
    flavorText:
      '{presenter} smiles as clear water rushes across white pebbles. "Snow melts from the high ridges. Every trickle runs sweet and cold; the water skins are full."',
    effects: {
      resources: { cohesion: 6 },
      placeTraits: { water: 25 },
    },
  },
  {
    id: 'locust-cloud',
    title: 'The Dark Swarm',
    weight: 8,
    when: {
      seasons: [1], // Summer
      placeKinds: ['valley', 'steppe-edge', 'coastal-plain'],
    },
    reporter: 'elder',
    flavorText:
      '{presenter} shields their face as insects rattle against leather coats. "The sky has turned to chattering wings. They strip every green leaf and stem before our eyes."',
    effects: {
      resources: { food: -16, cohesion: -4 },
    },
  },
];
