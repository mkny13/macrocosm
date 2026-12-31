import type { MemoryKind } from './schema.ts';

export interface MemoryKindDef {
  kind: MemoryKind;
  polarity: 'debt' | 'grudge';
  baseWeight: number;
  decayPerYear: number;
  defaultSummary: string;
}

export const MEMORY_KINDS: Record<MemoryKind, MemoryKindDef> = {
  rebuked: {
    kind: 'rebuked',
    polarity: 'grudge',
    baseWeight: 3,
    decayPerYear: 1,
    defaultSummary: 'You shamed me before the council',
  },
  praised: {
    kind: 'praised',
    polarity: 'debt',
    baseWeight: 2,
    decayPerYear: 1,
    defaultSummary: 'You spoke of my worth before the council',
  },
  rewarded: {
    kind: 'rewarded',
    polarity: 'debt',
    baseWeight: 3,
    decayPerYear: 1,
    defaultSummary: 'You rewarded my service with meat and furs',
  },
  passed_over: {
    kind: 'passed_over',
    polarity: 'grudge',
    baseWeight: 2,
    decayPerYear: 1,
    defaultSummary: 'You passed me over to favor {target}',
  },
  credit_taken: {
    kind: 'credit_taken',
    polarity: 'grudge',
    baseWeight: 3,
    decayPerYear: 1,
    defaultSummary: '{target} took credit for my domain',
  },
  promised: {
    kind: 'promised',
    polarity: 'debt',
    baseWeight: 4,
    decayPerYear: 1,
    defaultSummary: 'You bought your seat with a promise',
  },
  betrayed: {
    kind: 'betrayed',
    polarity: 'grudge',
    baseWeight: 4,
    decayPerYear: 1,
    defaultSummary: 'You cast an advisor into exile',
  },
};
