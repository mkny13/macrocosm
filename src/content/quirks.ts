import type { Quirk } from '../engine/types.ts';

export interface QuirkDef {
  id: Quirk;
  label: string;
  description: string;
  hint: string;
  /** Extra loyalty change on rebuke (negative = extra loss, e.g. -4 for proud) */
  rebukeLoyaltyDelta?: number;
  /** Extra grudge weight on rebuke (e.g. +2 for proud) */
  rebukeGrudgeWeightBonus?: number;
  /** Modifier to coup discontent in court (negative = reduces rash plotting, e.g. -15 for cautious) */
  plotDiscontentModifier?: number;
  /** Bonus to diversion chance in orders (e.g. +10 for greedy) */
  divertBonus?: number;
  /** Extra favor gained when rewarded (e.g. +5 for greedy) */
  rewardFavorBonus?: number;
  /** Multiplier for whisper false accusations against rivals when holding a grudge (e.g. 2.5 for vengeful) */
  falseAccusationMultiplier?: number;
  /** Loyalty loss when witnessing an advisor banished (e.g. 8 for soft-hearted) */
  witnessBanishLoyaltyLoss?: number;
  /** Extra fear gained when witnessing banishment (e.g. 6 for soft-hearted) */
  witnessBanishFearBonus?: number;
  /** Whether witnessing banishment causes a grudge against ruler */
  witnessBanishGrudge?: boolean;
}

export const ALL_QUIRKS: readonly Quirk[] = [
  'proud',
  'cautious',
  'pious',
  'greedy',
  'vengeful',
  'soft-hearted',
];

export const QUIRKS: Record<Quirk, QuirkDef> = {
  proud: {
    id: 'proud',
    label: 'Proud',
    description: 'High self-regard; takes slights to heart and demands respect.',
    hint: 'carries themselves with unbending dignity',
    rebukeLoyaltyDelta: -4,
    rebukeGrudgeWeightBonus: 2,
  },
  cautious: {
    id: 'cautious',
    label: 'Cautious',
    description: 'Hesitant to take risks; prefers certainty and avoids rash action.',
    hint: 'weighs every word and watches every shadow',
    plotDiscontentModifier: -15,
  },
  pious: {
    id: 'pious',
    label: 'Pious',
    description: 'Devoted to ancestral rites and sacred traditions.',
    hint: 'reverently touches sacred amulets and invokes the ancestors',
    rebukeLoyaltyDelta: -2,
  },
  greedy: {
    id: 'greedy',
    label: 'Greedy',
    description: 'Craves wealth, stores, and personal tribute.',
    hint: 'eyes the council stores with quiet hunger',
    divertBonus: 10,
    rewardFavorBonus: 5,
  },
  vengeful: {
    id: 'vengeful',
    label: 'Vengeful',
    description: 'Never forgets an injury; broods on retaliation against rivals.',
    hint: 'narrows their eyes at rivals with silent hatred',
    falseAccusationMultiplier: 2.5,
  },
  'soft-hearted': {
    id: 'soft-hearted',
    label: 'Soft-hearted',
    description: 'Gentle nature; recoils from cruelty and harsh punishments.',
    hint: 'flinches at harsh words and turns away from blood',
    witnessBanishLoyaltyLoss: 8,
    witnessBanishFearBonus: 6,
    witnessBanishGrudge: true,
  },
};

export function getQuirk(q: Quirk): QuirkDef {
  const def = QUIRKS[q];
  if (!def) throw new Error(`Unknown quirk ${q}`);
  return def;
}

export function getQuirkModifiers(quirks: readonly Quirk[]) {
  let rebukeLoyaltyDelta = 0;
  let rebukeGrudgeWeightBonus = 0;
  let plotDiscontentModifier = 0;
  let divertBonus = 0;
  let rewardFavorBonus = 0;
  let falseAccusationMultiplier = 1;
  let witnessBanishLoyaltyLoss = 0;
  let witnessBanishFearBonus = 0;
  let witnessBanishGrudge = false;

  for (const q of quirks) {
    const def = QUIRKS[q];
    if (!def) continue;
    if (def.rebukeLoyaltyDelta) rebukeLoyaltyDelta += def.rebukeLoyaltyDelta;
    if (def.rebukeGrudgeWeightBonus) rebukeGrudgeWeightBonus += def.rebukeGrudgeWeightBonus;
    if (def.plotDiscontentModifier) plotDiscontentModifier += def.plotDiscontentModifier;
    if (def.divertBonus) divertBonus += def.divertBonus;
    if (def.rewardFavorBonus) rewardFavorBonus += def.rewardFavorBonus;
    if (def.falseAccusationMultiplier) {
      falseAccusationMultiplier = Math.max(
        falseAccusationMultiplier,
        def.falseAccusationMultiplier,
      );
    }
    if (def.witnessBanishLoyaltyLoss) witnessBanishLoyaltyLoss += def.witnessBanishLoyaltyLoss;
    if (def.witnessBanishFearBonus) witnessBanishFearBonus += def.witnessBanishFearBonus;
    if (def.witnessBanishGrudge) witnessBanishGrudge = true;
  }

  return {
    rebukeLoyaltyDelta,
    rebukeGrudgeWeightBonus,
    plotDiscontentModifier,
    divertBonus,
    rewardFavorBonus,
    falseAccusationMultiplier,
    witnessBanishLoyaltyLoss,
    witnessBanishFearBonus,
    witnessBanishGrudge,
  };
}
