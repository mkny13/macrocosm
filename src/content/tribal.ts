import type { BriefingInput } from './schema.ts';
import { TRIBAL_ARRIVALS } from './tribal/arrivals.ts';
import { BRIEFINGS_CAMP_AND_KIN } from './tribal/briefings-camp-and-kin.ts';
import { BRIEFINGS_COUNCIL } from './tribal/briefings-council.ts';
import { BRIEFINGS_HUNT_AND_TRADE } from './tribal/briefings-hunt-and-trade.ts';
import { TRIBAL_CUSTOM_PITCHES, TRIBAL_PITCHES } from './tribal/pitches.ts';
import { ROAD_BRIEFINGS } from './tribal/roads.ts';
import { TRIBAL_TECHS } from './tribal/techs.ts';

// Tribal era content. Seasons: 0 spring, 1 summer, 2 autumn, 3 winter.
// Each option: who may carry it out (first = natural fit), how clear and how hard
// it is, which motivators it tempts, and effects per outcome.
// The data lives in ./tribal/*; the order of every exported array is a contract
// (tests/content-order.test.ts), so themed files are contiguous runs of the original.

export const TRIBAL_BRIEFINGS: BriefingInput[] = [
  ...BRIEFINGS_HUNT_AND_TRADE,
  ...BRIEFINGS_CAMP_AND_KIN,
  ...BRIEFINGS_COUNCIL,
];

export { ROAD_BRIEFINGS, TRIBAL_ARRIVALS, TRIBAL_CUSTOM_PITCHES, TRIBAL_PITCHES, TRIBAL_TECHS };
