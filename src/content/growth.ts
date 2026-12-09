import type { GrowthRuleInput } from './schema.ts';

// Organic growth (D-020, DESIGN 7.11): what the band does piles up as hidden practice.
// At pitchBoostAt, matching advisor pitches turn up twice as often. At discoverAt, nobody
// chooses it: the band simply learns it. Text is the plain-words log line.

export const GROWTH_RULES: GrowthRuleInput[] = [
  {
    tech: 'pottery',
    practice: 'river',
    pitchBoostAt: 3,
    discoverAt: 6,
    text: 'Someone left a clay-lined pit by the river to dry. Now the band keeps grain in jars.',
  },
  {
    tech: 'oral-law',
    practice: 'lore',
    pitchBoostAt: 3,
    discoverAt: 7,
    text: 'The elders have told the same judgments so often that the children recite them. The band now has rules everyone can say.',
  },
  {
    tech: 'foraging-lore',
    practice: 'hunting',
    pitchBoostAt: 4,
    discoverAt: 8,
    text: 'The hunters followed the animals to their feeding grounds and came home knowing which roots are safe.',
  },
  {
    tech: 'bronze',
    practice: 'war',
    pitchBoostAt: 5,
    discoverAt: 10,
    text: 'After so many fights, the warriors noticed which stones ring and which break. Harder blades follow.',
  },
  {
    tech: 'agriculture',
    practice: 'talk',
    pitchBoostAt: 5,
    discoverAt: 10,
    text: 'Visitors left seed behind, and the speaker saw it sprout by the huts. Now the band sows on purpose.',
  },
];
