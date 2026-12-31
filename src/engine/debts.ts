import { MEMORY_KINDS } from '../content/index.ts';
import type { Character, GameState, Memory, MemoryKind } from './types.ts';

export const MAX_MEMORIES_PER_CHARACTER = 6;

export function createMemory(
  state: Pick<GameState, 'nextId' | 'turn'>,
  kind: MemoryKind,
  options?: {
    targetId?: string;
    targetName?: string;
    summary?: string;
    weight?: number;
  },
): Memory {
  const def = MEMORY_KINDS[kind];
  let summary = options?.summary ?? def.defaultSummary;
  if (options?.targetName) {
    summary = summary.replace('{target}', options.targetName);
  }
  const weight = options?.weight ?? def.baseWeight;
  return {
    id: `m${state.nextId++}`,
    kind,
    targetId: options?.targetId,
    summary,
    turn: state.turn,
    weight,
  };
}

/**
 * Adds a memory to an advisor, strictly capping capacity at 6.
 * When capped, prunes lowest-weight then oldest-turn memory deterministically.
 */
export function addMemory(c: Character, memory: Memory): void {
  const all = [...c.memories, memory];
  if (all.length > MAX_MEMORIES_PER_CHARACTER) {
    // Sort descending by priority: highest weight first, then newest turn first, then id descending
    all.sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      if (b.turn !== a.turn) return b.turn - a.turn;
      return b.id.localeCompare(a.id);
    });
    c.memories = all.slice(0, MAX_MEMORIES_PER_CHARACTER);
  } else {
    c.memories = all;
  }
}

/**
 * Calculates yearly decay for a memory.
 * Vengeful advisors holding a grudge decay at half rate (every alternate year).
 */
export function getMemoryDecay(c: Character, memory: Memory, turn: number): number {
  const def = MEMORY_KINDS[memory.kind];
  if (def.polarity === 'grudge' && c.quirks.includes('vengeful')) {
    const year = Math.floor(turn / 4) + 1;
    return year % 2 === 0 ? 1 : 0;
  }
  return def.decayPerYear;
}
