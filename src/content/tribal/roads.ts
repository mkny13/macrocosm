import type { BriefingInput } from '../schema.ts';
import { ROADS_HERDS_AND_FORDS } from './roads-herds-and-fords.ts';
import { ROADS_PASSES_AND_GRASS } from './roads-passes-and-grass.ts';
import { ROADS_WINTER_AND_WOLVES } from './roads-winter-and-wolves.ts';

export const ROAD_BRIEFINGS: BriefingInput[] = [
  ...ROADS_HERDS_AND_FORDS,
  ...ROADS_PASSES_AND_GRASS,
  ...ROADS_WINTER_AND_WOLVES,
];
