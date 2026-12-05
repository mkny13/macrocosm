import { describe, expect, it } from 'vitest';
import { VOICES } from '../../src/content/index.ts';
import { newGame, reduce, upgradeSave } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Character, GameState } from '../../src/engine/types.ts';
import { claimFor, claimsStep } from '../../src/engine/voices.ts';

function advisor(base: GameState, honesty: number, motivator: Character['motivator']): Character {
  const c = structuredClone(base.characters.find((x) => x.alive)!);
  c.traits.honesty = honesty;
  c.motivator = motivator;
  return c;
}

function misreportRate(a: Character, trials: number): number {
  const g = newGame(11);
  g.voices['young-hunters']!.trueMood = -2;
  const rng = Rng.fromSeed(99);
  let off = 0;
  for (let i = 0; i < trials; i++) {
    if (claimFor(g, a, 'young-hunters', rng) !== -2) off++;
  }
  return off / trials;
}

describe('voices: advisor claims', () => {
  it('a low-honesty ambitious advisor misreports far more often than an honest one', () => {
    const g = newGame(11);
    const honest = misreportRate(advisor(g, 95, 'duty'), 2000);
    const liar = misreportRate(advisor(g, 10, 'glory'), 2000);
    expect(liar - honest).toBeGreaterThan(0.3);
    expect(honest).toBeLessThan(0.3);
  });

  it('claims stay within the mood range', () => {
    const g = newGame(3);
    g.voices.mothers!.trueMood = 5;
    const a = advisor(g, 0, 'wealth');
    const rng = Rng.fromSeed(1);
    for (let i = 0; i < 200; i++) {
      const m = claimFor(g, a, 'mothers', rng);
      expect(m).toBeGreaterThanOrEqual(-5);
      expect(m).toBeLessThanOrEqual(5);
    }
  });

  it('each season records a claim and moves believed mood toward it, weighted by trust', () => {
    const g = newGame(7);
    for (const v of VOICES) g.voices[v.id]!.trueMood = -4;
    for (const c of g.characters) c.perceived.honesty = 100;
    claimsStep(g, Rng.fromSeed(5));
    const entries = Object.entries(g.claims);
    expect(entries.length).toBe(1);
    const [id, claim] = entries[0]!;
    expect(claim.season).toBe(g.turn);
    expect(g.characters.some((c) => c.id === claim.advisorId)).toBe(true);
    expect(g.voices[id]!.believedMood).toBe(claim.claimedMood);
  });

  it('single-step claim moves believed mood at partial trust', () => {
    const g = newGame(7);
    for (const v of VOICES) {
      g.voices[v.id]!.trueMood = -1;
      g.voices[v.id]!.believedMood = 0;
    }
    for (const c of g.characters) {
      c.traits.honesty = 100;
      c.traits.ambition = 0;
      c.motivator = 'duty';
      c.perceived.honesty = 66;
    }
    claimsStep(g, Rng.fromSeed(1));
    const entries = Object.entries(g.claims);
    expect(entries.length).toBe(1);
    const [id, claim] = entries[0]!;
    expect(claim.claimedMood).toBe(-1);
    expect(g.voices[id]!.believedMood).toBe(-1);
  });

  it('claims are saved and loaded', () => {
    const g = newGame(7);
    g.claims = { elders: { advisorId: g.characters[0]!.id, season: 0, claimedMood: -3 } };
    const back = upgradeSave(JSON.parse(JSON.stringify(g)));
    expect(back?.claims).toEqual(g.claims);
    const old = JSON.parse(JSON.stringify(newGame(7)));
    delete old.claims;
    expect(upgradeSave(old)?.claims).toEqual({});
    expect(reduce).toBeTypeOf('function');
  });
});
