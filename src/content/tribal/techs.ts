import type { TechInput } from '../schema.ts';

// Tribal era techs.

export const TRIBAL_TECHS: TechInput[] = [
  {
    id: 'foraging-lore',
    name: 'Foraging Lore',
    era: 'tribal',
    description: 'Knowing which roots feed and which kill. Better harvests in lean seasons.',
  },
  {
    id: 'pottery',
    name: 'Pottery',
    era: 'tribal',
    description: 'Sealed jars keep grain from rot and mice. Less winter spoilage.',
  },
  {
    id: 'agriculture',
    name: 'Planting',
    era: 'tribal',
    description: 'Seeds sown on purpose. Food grows with the people.',
    requires: ['foraging-lore'],
  },
  {
    id: 'bronze',
    name: 'Bronze Working',
    era: 'tribal',
    description: 'Hard blades. Each warrior counts for more.',
    requires: ['pottery'],
  },
  {
    id: 'oral-law',
    name: 'Oral Law',
    era: 'tribal',
    description: 'Shared rules recited at every fire. Required to found a chiefdom.',
  },
];
