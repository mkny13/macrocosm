import type { ArrivalInput } from '../schema.ts';

// Tribal era arrivals.

export const TRIBAL_ARRIVALS: ArrivalInput[] = [
  {
    office: 'warleader',
    title: 'Council requires a War Leader',
    when: { hasRaider: true, rivalAbove: 14 },
    logText:
      'Warriors of the {rival} threaten your frontier. The council must appoint a War Leader to take command.',
  },
  {
    office: 'warleader',
    title: 'War Leader office opens',
    when: { hasRaider: true, requiresFlags: ['rival-threat'] },
    logText:
      'Following attacks by the {rival}, the council must appoint a War Leader to defend the people.',
  },
  {
    office: 'speaker',
    title: 'Council requires a Speaker to Strangers',
    when: { minTurn: 1 },
    logText:
      'Neighbouring clans and wandering traders approach. The council must appoint a Speaker to Strangers to parley and trade.',
  },
  {
    office: 'speaker',
    title: 'Speaker to Strangers office opens',
    when: { requiresFlags: ['stranger-contact'] },
    logText:
      'With foreign clans near your lands, the council must appoint a Speaker to Strangers to parley and trade.',
  },
];
