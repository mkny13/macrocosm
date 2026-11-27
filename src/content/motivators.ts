import type { Motivator } from '../engine/types.ts';

export const NON_THREATENING_MOTIVATORS = ['duty', 'kin', 'faith', 'craft', 'recognition'] as const;

export const THREATENING_MOTIVATORS = ['glory', 'wealth', 'power', 'tradition'] as const;

export const ALL_MOTIVATORS = [...NON_THREATENING_MOTIVATORS, ...THREATENING_MOTIVATORS] as const;

export interface TreatmentReaction {
  favorBonus?: number;
  loyaltyBonus?: number;
  fearBonus?: number;
}

export interface MotivatorDef {
  id: Motivator;
  name: string;
  description: string;
  hint: string;
  nonThreatening: boolean;
  canDivert: boolean;
  canPlot: boolean;
  praiseReaction?: TreatmentReaction;
  rebukeReaction?: TreatmentReaction;
}

export const MOTIVATORS: Record<Motivator, MotivatorDef> = {
  duty: {
    id: 'duty',
    name: 'Duty',
    description: 'Serves the office and the people, whoever leads',
    hint: 'speaks often of duty and the common good',
    nonThreatening: true,
    canDivert: false,
    canPlot: false,
  },
  kin: {
    id: 'kin',
    name: 'Kin',
    description: 'Protects and advances their family',
    hint: 'speaks warmly of family hearths and blood ties',
    nonThreatening: true,
    canDivert: true,
    canPlot: false,
  },
  faith: {
    id: 'faith',
    name: 'Faith',
    description: "Follows the gods' will, as they read it",
    hint: 'watches for omens and the will of the spirits',
    nonThreatening: true,
    canDivert: true,
    canPlot: false,
  },
  craft: {
    id: 'craft',
    name: 'Craft',
    description: 'Wants to do the work well; hates waste and bad orders',
    hint: 'obsesses over technique and avoiding waste',
    nonThreatening: true,
    canDivert: false,
    canPlot: false,
  },
  recognition: {
    id: 'recognition',
    name: 'Recognition',
    description: 'Wants to be seen and thanked; withers if ignored',
    hint: 'brightens visibly when praised or noticed',
    nonThreatening: true,
    canDivert: true,
    canPlot: false,
    praiseReaction: { favorBonus: 10, loyaltyBonus: 5 },
    rebukeReaction: { favorBonus: -5, loyaltyBonus: -3 },
  },
  glory: {
    id: 'glory',
    name: 'Glory',
    description: 'Craves renown and deeds sung around the fires',
    hint: 'kindles at tales of daring and renown',
    nonThreatening: false,
    canDivert: true,
    canPlot: true,
  },
  wealth: {
    id: 'wealth',
    name: 'Wealth',
    description: 'Hoards for their own hearth',
    hint: 'keeps close count of skins and stores',
    nonThreatening: false,
    canDivert: true,
    canPlot: true,
  },
  power: {
    id: 'power',
    name: 'Power',
    description: 'Wants a seat closer to yours',
    hint: 'measures the standing of every seat at the fire',
    nonThreatening: false,
    canDivert: true,
    canPlot: true,
  },
  tradition: {
    id: 'tradition',
    name: 'Tradition',
    description: 'Clings to the old ways; resists change',
    hint: 'cites the customs and ways of the ancestors',
    nonThreatening: false,
    canDivert: true,
    canPlot: true,
  },
};

export function getMotivator(id: Motivator): MotivatorDef {
  const m = MOTIVATORS[id];
  if (!m) throw new Error(`Unknown motivator: ${id}`);
  return m;
}
