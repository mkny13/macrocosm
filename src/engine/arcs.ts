import { ARCS } from '../content/index.ts';
import type { ArcDef } from '../content/schema.ts';
import { living } from './characters.ts';
import { log } from './log.ts';
import type { Character, GameState } from './types.ts';

function matches(c: Character, arc: ArcDef): boolean {
  if (c.motivator !== arc.from) return false;
  if (arc.memoryKinds && arc.minWeight !== undefined) {
    const kinds = arc.memoryKinds;
    const total = c.memories
      .filter((m) => kinds.includes(m.kind))
      .reduce((n, m) => n + m.weight, 0);
    if (total < arc.minWeight) return false;
  }
  if (arc.minFatigue !== undefined && !(c.burnout || c.fatigue >= arc.minFatigue)) return false;
  if (arc.minFavor !== undefined && c.favor < arc.minFavor) return false;
  if (arc.maxFavor !== undefined && c.favor > arc.maxFavor) return false;
  return true;
}

/** Winter census: each living advisor changes motive at most once, by the first matching arc.
 * Deterministic (table order); the new motive stays hidden, only a plain-words hint is logged. */
export function applyArcs(state: GameState): void {
  for (const c of living(state)) {
    const arc = ARCS.find((a) => matches(c, a));
    if (!arc) continue;
    c.motivator = arc.to;
    log(state, 'census', arc.hint.replaceAll('{name}', c.name), c.id);
  }
}
