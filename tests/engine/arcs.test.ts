import { describe, expect, it } from 'vitest';
import { ARCS as RAW_ARCS } from '../../src/content/arcs.ts';
import { ARCS } from '../../src/content/index.ts';
import { arcSchema } from '../../src/content/schema.ts';
import { applyArcs } from '../../src/engine/arcs.ts';
import { newGame } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import { endSeason } from '../../src/engine/season.ts';
import type { GameState, Memory, Motivator } from '../../src/engine/types.ts';

function mem(kind: Memory['kind'], weight: number): Memory {
  return { id: `m-${kind}-${weight}`, kind, summary: 'x', turn: 0, weight };
}

function setup(motivator: Motivator, memories: Memory[]): GameState {
  const s = newGame(7);
  s.turn = 3; // winter
  for (const c of s.characters) {
    c.motivator = 'duty';
    c.memories = [];
    c.burnout = false;
    c.fatigue = 0;
  }
  const a = s.characters[0]!;
  a.motivator = motivator;
  a.memories = memories;
  return s;
}

describe('advisor arcs', () => {
  it('(a) a rebuked traditionalist turns to power at the winter census, with a named log hint', () => {
    const s = setup('tradition', [mem('rebuked', 5), mem('passed_over', 4)]);
    const a = s.characters[0]!;
    endSeason(s, Rng.fromSeed(1));
    expect(a.motivator).toBe('power');
    const entry = s.log.find(
      (e) => e.characterId === a.id && e.text.includes(a.name) && /shaming/.test(e.text),
    );
    expect(entry).toBeDefined();
    expect(entry!.text).not.toMatch(/power|tradition|\d/i);
  });

  it('(b) an advisor with no qualifying memories keeps their motivator', () => {
    const s = setup('tradition', [mem('praised', 9)]);
    endSeason(s, Rng.fromSeed(1));
    expect(s.characters[0]!.motivator).toBe('tradition');
  });

  it('(c) at most one change per advisor per census', () => {
    // Qualifies for kin->power (betrayed) and, after the change, nothing chains further.
    const s = setup('kin', [mem('betrayed', 9), mem('rebuked', 20)]);
    const a = s.characters[0]!;
    applyArcs(s);
    expect(a.motivator).toBe('power');
    expect(s.log.filter((e) => e.characterId === a.id && e.kind === 'census')).toHaveLength(1);
  });

  it('(d) the arc table parses with zod and covers the DESIGN examples', () => {
    for (const a of RAW_ARCS) expect(() => arcSchema.parse(a)).not.toThrow();
    expect(ARCS.length).toBeGreaterThanOrEqual(4);
    const has = (from: string, to: string) => ARCS.some((a) => a.from === from && a.to === to);
    expect(has('tradition', 'power')).toBe(true);
    expect(has('wealth', 'glory')).toBe(true);
    expect(ARCS.some((a) => a.minFatigue !== undefined)).toBe(true);
    expect(ARCS.some((a) => a.memoryKinds?.includes('betrayed'))).toBe(true);
  });

  it('burnout drives the glory -> tradition arc', () => {
    const s = setup('glory', []);
    s.characters[0]!.burnout = true;
    applyArcs(s);
    expect(s.characters[0]!.motivator).toBe('tradition');
  });

  it('(e) same seed, same result', () => {
    const run = () => {
      const s = setup('wealth', [mem('rewarded', 7)]);
      endSeason(s, Rng.fromSeed(5));
      return JSON.stringify([s.characters.map((c) => c.motivator), s.log]);
    };
    expect(run()).toBe(run());
  });
});
