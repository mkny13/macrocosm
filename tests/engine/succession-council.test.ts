import { describe, expect, it } from 'vitest';
import { MEMORY_KINDS } from '../../src/content/index.ts';
import { living } from '../../src/engine/characters.ts';
import {
  createMemory,
  type GameState,
  hashState,
  newGame,
  reduce,
  successionPending,
} from '../../src/engine/index.ts';

/** A state with a known council, the chief dying, and the succession matter open. */
function setup(seed: number): GameState {
  let s = newGame(seed);
  s.chief = { age: 70, health: 5, reignStart: 0 };
  for (let i = 0; i < 40 && !successionPending(s) && s.status.kind === 'playing'; i++) {
    s = reduce(s, { type: 'endSeason' });
  }
  // season play drifts the council, so pin the known values once the matter is open
  for (const c of s.characters) {
    c.favor = 40;
    c.traits.loyalty = 90;
    c.traits.ambition = 77;
    c.plotting = 0;
    c.power = 30;
    c.perceived.loyalty = 88;
    c.perceived.ambition = 12;
    c.memories = [
      createMemory(s, 'praised', { weight: 2 }),
      createMemory(s, 'rebuked', { weight: 3 }),
      createMemory(s, 'passed_over', { targetId: 'someone', targetName: 'Y', weight: 2 }),
    ];
    // a memory between advisors, kept
    c.memories[2]!.targetId = living(s).find((o) => o.id !== c.id)!.id;
  }
  return s;
}

function answer(s: GameState) {
  const before = structuredClone(s);
  const p = successionPending(s)!;
  const after = reduce(s, { type: 'answerSuccession', instanceId: p.instanceId, speakFor: null });
  return { before, after, matter: p.succession! };
}

describe('winning the council again (#397)', () => {
  it('resets the bond, rewards the kingmaker, sours the losers', () => {
    // find a seed where a backed candidate wins (the elder case has no kingmaker)
    for (let seed = 1; seed < 40; seed++) {
      const s = setup(seed);
      if (!successionPending(s)) continue;
      const { before, after, matter } = answer(s);
      const newReign = after.reigns![after.reigns!.length - 1]!;
      const winner = matter.candidates.find((c) => c.name === newReign.name)!;
      if (!winner.backerId) continue;
      const losers = matter.candidates
        .filter((c) => c !== winner && c.backerId)
        .map((c) => c.backerId!);
      expect(losers.length).toBeGreaterThan(0);
      const was = (id: string) => before.characters.find((c) => c.id === id)!;
      const now = (id: string) => after.characters.find((c) => c.id === id)!;
      for (const c of living(before)) {
        const n = now(c.id);
        expect(n.favor).toBe(0);
        // perceived loyalty is neutral again; other perceived traits are untouched
        expect(n.perceived.loyalty).toBe(50);
        expect(n.perceived.ambition).toBe(was(c.id).perceived.ambition);
        // ruler-treatment memories are gone; the between-advisors one stays
        expect(n.memories.filter((m) => m.targetId === undefined && m.kind !== 'promised')).toEqual(
          [],
        );
        expect(n.memories.some((m) => m.kind === 'passed_over')).toBe(true);
      }
      const k0 = was(winner.backerId);
      const k = now(winner.backerId);
      expect(k.traits.loyalty).toBe(Math.min(100, Math.round((90 + 50) / 2) + 15));
      expect(k.power).toBe(k0.power + 10);
      const debt = k.memories.find((m) => m.kind === 'promised' && m.targetId === undefined);
      expect(debt).toBeDefined();
      expect(MEMORY_KINDS[debt!.kind].polarity).toBe('debt');
      for (const id of losers) {
        const l = now(id);
        expect(l.traits.loyalty).toBe(Math.round((90 + 50) / 2) - 10);
        expect(l.plotting).toBe(Math.floor(77 / 10));
      }
      const other = living(before).find((c) => c.id !== winner.backerId && !losers.includes(c.id));
      if (other) expect(now(other.id).traits.loyalty).toBe(70);
      expect(after.log.some((l) => /learn the council again/.test(l.text))).toBe(true);
      return;
    }
    throw new Error('no seed produced a backed winner');
  });

  it('is deterministic for a seed', () => {
    const a = answer(setup(7)).after;
    const b = answer(setup(7)).after;
    expect(hashState(a)).toBe(hashState(b));
  });
});
