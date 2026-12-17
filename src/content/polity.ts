import type { PolityConfig, PolityDef } from './schema.ts';

export const RAW_POLITY_DEFS: PolityDef[] = [
  {
    id: 'elders',
    name: 'Council of Elders',
    summary:
      'The old hearths govern by custom and consent; no chief builds or breaks camp unchallenged.',
    threatNote: 'The elders can veto lasting builds, forced decrees, or abandoning the settlement.',
    favouredBy: ['tradition', 'duty', 'kin'],
  },
  {
    id: 'hereditary',
    name: 'Hereditary Chief',
    summary: 'The seat passes by blood to your named heir, binding the settlement to one house.',
    threatNote: 'An heir stands beside you, but a rival claimant gathers support on the council.',
    favouredBy: ['power', 'glory', 'recognition'],
  },
  {
    id: 'shrine',
    name: 'Rule by the Shrine',
    summary:
      'The spirits and their Priest sanction every law; faith steadies the camp and rules the vote.',
    threatNote:
      'The Priest’s word weighs double in votes, and the Priest may scheme from the altar.',
    favouredBy: ['faith', 'craft', 'wealth'],
  },
];

export const RAW_POLITY_CONFIG: PolityConfig = {
  elders: {
    buildVetoBasePct: 25,
    abandonVetoPct: 35,
    forceVetoPct: 30,
    successionTraditionBonus: 15,
  },
  hereditary: {
    claimantSupportPerBeat: 4,
    claimantMaxSupport: 60,
    heirSuccessionBonus: 25,
  },
  shrine: {
    priestVoteWeight: 2,
    priestDiscontentBonus: 15,
  },
};
