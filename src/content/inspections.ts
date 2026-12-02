import type { InspectionInput, InspectionRules } from './schema.ts';

export const INSPECTION_RULES: InspectionRules = {
  windowSeasons: 2,
  honestAt: 65,
  catchPct: 50,
  coverUpKeepPct: 50,
  caughtHonestyHit: 15,
  caughtLoyaltyHit: 12,
};

export const RAW_INSPECTIONS: InspectionInput[] = [
  {
    target: 'stores',
    resource: 'food',
    office: 'huntmaster',
    label: 'the baskets',
    differText:
      'You count the baskets yourself: {truth} days of food, not the {told} you were told.',
    matchText: 'You count the baskets yourself: {truth} days of food, just as you were told.',
    lift: { cohesion: 0, favor: 0 },
    sting: { favor: -2, favorHonest: -4 },
  },
  {
    target: 'warriors',
    resource: 'warriors',
    office: 'warleader',
    label: 'the spears',
    differText:
      'You walk the line of spears yourself: {truth} fighters, not the {told} you were told.',
    matchText: 'You walk the line of spears yourself: {truth} fighters, as you were told.',
    lift: { cohesion: 2, favor: 2 },
    sting: { favor: -2, favorHonest: -4 },
  },
  {
    target: 'people',
    resource: 'population',
    office: 'elder',
    label: 'the people',
    differText:
      'You walk among the tents and count the families: {truth} souls, not the {told} you were told.',
    matchText: 'You walk among the tents and count the families: {truth} souls, as you were told.',
    lift: { cohesion: 2, favor: 0 },
    sting: { favor: -2, favorHonest: -4 },
  },
  {
    target: 'sick',
    resource: 'population',
    office: 'elder',
    label: 'the sick',
    differText:
      'You sit with the sick, and count who still stands in the camp: {truth} souls, not the {told} you were told.',
    matchText:
      'You sit with the sick, and count who still stands in the camp: {truth} souls, as you were told.',
    lift: { cohesion: 2, favor: 0 },
    sting: { favor: -2, favorHonest: -4 },
  },
];
