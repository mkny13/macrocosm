import type { ArcInput } from './schema.ts';

/** Advisor arcs (DESIGN §6). Checked in order at the winter census; first match wins. */
export const ARCS: readonly ArcInput[] = [
  {
    id: 'slighted-traditionalist',
    from: 'tradition',
    to: 'power',
    memoryKinds: ['rebuked', 'passed_over'],
    minWeight: 8,
    hint: 'Since the shaming at the fire, {name} no longer speaks of the old ways. They watch who holds the spear.',
  },
  {
    id: 'enriched-wealth-seeker',
    from: 'wealth',
    to: 'glory',
    memoryKinds: ['rewarded'],
    minWeight: 6,
    hint: 'With their hands full at last, {name} has stopped counting furs. They speak of songs and names that outlive the band.',
  },
  {
    id: 'betrayed-kin',
    from: 'kin',
    to: 'power',
    memoryKinds: ['betrayed'],
    minWeight: 4,
    hint: 'After the broken promise, {name} keeps their family close and their counsel closer. They trust no hand but their own.',
  },
  {
    id: 'betrayed-duty',
    from: 'duty',
    to: 'kin',
    memoryKinds: ['betrayed'],
    minWeight: 4,
    hint: 'The band asked too much of {name} and gave too little back. They have turned toward their own hearth.',
  },
  {
    id: 'burned-out-glory',
    from: 'glory',
    to: 'tradition',
    minFatigue: 80,
    hint: 'Worn thin by the chase, {name} has gone quiet about renown and asks what the elders used to do.',
  },
];
