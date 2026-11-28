import type { PlaceInput, RouteInput } from './schema.ts';

// Hand-authored places for the Levant ~12,000 BP opening region (D-021, D-022).
// Descriptive names, historical flora and fauna (gazelle, aurochs, wild cereals, acorns).
export const LEVANT_PLACES: readonly PlaceInput[] = [
  {
    id: 'cane-spring',
    name: 'the cane spring',
    kind: 'spring',
    description:
      'Clear cold water bubbling into thickets of reed and cane. Gazelle come to drink at dusk, and wild emmer wheat grows thick on the damp banks.',
    traits: { game: 50, water: 80, shelter: 60, danger: 15 },
    seasonalModifiers: {
      0: { water: 10, game: 5 },
      1: { water: -10 },
      3: { game: -5, shelter: -10 },
    },
  },
  {
    id: 'freshwater-sea',
    name: 'the freshwater sea',
    kind: 'lake-shore',
    description:
      'A vast inland lake ringed by basalt hills and oleander. Dense flocks of pelicans and grebes nest in the shallows, and fish crowd the warm river mouths.',
    traits: { game: 65, water: 95, shelter: 45, danger: 25 },
    seasonalModifiers: {
      0: { water: 5, game: 10 },
      2: { game: 10 },
      3: { shelter: -15 },
    },
  },
  {
    id: 'long-river-ford',
    name: 'the long river ford',
    kind: 'river-ford',
    description:
      'A shallow, gravelled crossing through the swift river. Willow stands and tamarisk hide wild boar and wandering aurochs that wade across the current.',
    traits: { game: 55, water: 85, shelter: 35, danger: 30 },
    seasonalModifiers: {
      0: { danger: 20, water: 15 },
      1: { danger: -10, water: -15 },
    },
  },
  {
    id: 'gazelle-steppe',
    name: 'the gazelle steppe',
    kind: 'steppe-edge',
    description:
      'An endless gravel and flint plain stretching toward the eastern sunrise. Great herds of goitered gazelle migrate along the dry wadi beds.',
    traits: { game: 75, water: 20, shelter: 15, danger: 45 },
    seasonalModifiers: {
      0: { game: 15, water: 10 },
      1: { water: -15, danger: 10 },
      3: { game: -25, shelter: -10 },
    },
  },
  {
    id: 'oak-ridge',
    name: 'the oak ridge',
    kind: 'forest-ridge',
    description:
      'Open woodland of evergreen oak and terebinth trees crowning limestone hills. Acorns litter the forest floor each autumn, feeding fallow deer.',
    traits: { game: 55, water: 45, shelter: 70, danger: 20 },
    seasonalModifiers: {
      2: { game: 15 },
      3: { shelter: -10 },
    },
  },
  {
    id: 'salt-flats',
    name: 'the salt flats',
    kind: 'valley',
    description:
      'A sunken rift where the waters turn thick and bitter. White crusts of salt glisten along the scorching shores under sheer, crumbling cliffs.',
    traits: { game: 10, water: 10, shelter: 30, danger: 50 },
    seasonalModifiers: {
      1: { danger: 20, water: -10 },
      3: { danger: -10 },
    },
  },
  {
    id: 'coastal-dunes',
    name: 'the coastal dunes',
    kind: 'coastal-plain',
    description:
      'Rolling sandstone ridges and sea-dunes bordering the wide western ocean. Salt spray drifts over marshes alive with ducks and turtles.',
    traits: { game: 60, water: 70, shelter: 40, danger: 25 },
    seasonalModifiers: {
      0: { game: 10 },
      3: { shelter: -20, danger: 15 },
    },
  },
  {
    id: 'shaded-gorge',
    name: 'the shaded gorge',
    kind: 'valley',
    description:
      'A sheer limestone canyon carved by winter torrents. Natural caves and overhanging cliffs offer secure shelter and clean spring seepage.',
    traits: { game: 40, water: 65, shelter: 85, danger: 35 },
    seasonalModifiers: {
      0: { danger: 15, water: 15 },
      1: { shelter: 10 },
    },
  },
  {
    id: 'basalt-valley',
    name: 'the basalt valley',
    kind: 'valley',
    description:
      'A broad trough between dark volcanic ridges. Rich black soil supports vast stands of wild barley and emmer, grazing grounds for wild cattle.',
    traits: { game: 70, water: 60, shelter: 50, danger: 30 },
    seasonalModifiers: {
      0: { game: 10 },
      1: { game: -10, water: -10 },
    },
  },
  {
    id: 'flint-hills',
    name: 'the flint hills',
    kind: 'hill-country',
    description:
      'Terraced limestone slopes rich with nodules of fine grey and amber flint. Agile wild goats leap across rocky ledges above scattered almond groves.',
    traits: { game: 45, water: 35, shelter: 65, danger: 25 },
    seasonalModifiers: {
      0: { water: 10 },
      1: { water: -15 },
    },
  },
  {
    id: 'cedar-pass',
    name: 'the cedar pass',
    kind: 'forest-ridge',
    description:
      'A high mountain saddle clad in ancient cedars and juniper, often dusted with snow. Wolves and brown bears roam the crags between cold mountain streams.',
    traits: { game: 40, water: 60, shelter: 55, danger: 55 },
    seasonalModifiers: {
      0: { water: 15 },
      3: { danger: 25, shelter: -25, game: -20 },
    },
  },
  {
    id: 'fertile-terrace',
    name: 'the fertile terrace',
    kind: 'hill-country',
    description:
      'A sunny limestone shelf overlooking a perennial stream. Wild legumes, cereals, and stands of wild fig flourish beneath gentle slopes.',
    traits: { game: 50, water: 75, shelter: 75, danger: 20 },
    seasonalModifiers: {
      0: { water: 10, game: 10 },
      2: { game: 5 },
      3: { game: -10 },
    },
  },
];

// Bidirectional connections between places.
// For every route from A to B, an equivalent route from B to A is defined.
const EDGE_PAIRS: readonly {
  from: string;
  to: string;
  days: number;
  hazards?: string[];
}[] = [
  // cane-spring connections
  { from: 'cane-spring', to: 'freshwater-sea', days: 2 },
  { from: 'cane-spring', to: 'oak-ridge', days: 3, hazards: ['steep-climb'] },
  { from: 'cane-spring', to: 'long-river-ford', days: 2, hazards: ['marsh-mud'] },
  { from: 'cane-spring', to: 'fertile-terrace', days: 2 },

  // freshwater-sea connections
  { from: 'freshwater-sea', to: 'long-river-ford', days: 1 },
  { from: 'freshwater-sea', to: 'basalt-valley', days: 2, hazards: ['rockfall'] },
  { from: 'freshwater-sea', to: 'oak-ridge', days: 2, hazards: ['steep-climb'] },

  // long-river-ford connections
  { from: 'long-river-ford', to: 'gazelle-steppe', days: 3, hazards: ['heat-exhaustion'] },
  {
    from: 'long-river-ford',
    to: 'salt-flats',
    days: 6,
    hazards: ['flash-flood', 'heat-exhaustion'],
  },
  { from: 'long-river-ford', to: 'fertile-terrace', days: 2 },

  // fertile-terrace connections
  { from: 'fertile-terrace', to: 'shaded-gorge', days: 2, hazards: ['flash-flood'] },
  { from: 'fertile-terrace', to: 'flint-hills', days: 2, hazards: ['steep-climb'] },

  // oak-ridge connections
  { from: 'oak-ridge', to: 'coastal-dunes', days: 3 },
  { from: 'oak-ridge', to: 'cedar-pass', days: 6, hazards: ['predators', 'steep-climb'] },

  // coastal-dunes connections
  { from: 'coastal-dunes', to: 'flint-hills', days: 3 },
  { from: 'coastal-dunes', to: 'shaded-gorge', days: 3, hazards: ['shifting-sand'] },

  // flint-hills connections
  { from: 'flint-hills', to: 'shaded-gorge', days: 2, hazards: ['rockfall'] },
  { from: 'flint-hills', to: 'salt-flats', days: 3, hazards: ['steep-climb', 'heat-exhaustion'] },

  // shaded-gorge connections
  { from: 'shaded-gorge', to: 'salt-flats', days: 2, hazards: ['flash-flood'] },

  // salt-flats connections
  { from: 'salt-flats', to: 'gazelle-steppe', days: 3, hazards: ['heat-exhaustion'] },

  // gazelle-steppe connections
  { from: 'gazelle-steppe', to: 'basalt-valley', days: 3, hazards: ['predators'] },

  // basalt-valley connections
  { from: 'basalt-valley', to: 'cedar-pass', days: 6, hazards: ['rockfall', 'steep-climb'] },
];

export const LEVANT_ROUTES: readonly RouteInput[] = EDGE_PAIRS.flatMap((e) => [
  {
    id: `${e.from}-to-${e.to}`,
    from: e.from,
    to: e.to,
    days: e.days,
    hazards: e.hazards ?? [],
  },
  {
    id: `${e.to}-to-${e.from}`,
    from: e.to,
    to: e.from,
    days: e.days,
    hazards: e.hazards ?? [],
  },
]);
