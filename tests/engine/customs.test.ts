import { describe, expect, it } from 'vitest';
import { CUSTOMS, getCustom, MEMORY_KINDS } from '../../src/content/index.ts';
import { MOOD_MAX, MOOD_MIN, newGame, reduce, upgradeSave } from '../../src/engine/index.ts';
import type { GameState } from '../../src/engine/types.ts';

function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify(s)) as GameState;
}

describe('customs engine', () => {
  it('(a) cannot adopt before requires or minTurn, without attention, or unknown/duplicate id', () => {
    const s0 = newGame(1);

    // Requires not met
    const sReq = reduce(s0, { type: 'adoptCustom', id: 'ancestors-share' });
    expect(sReq).toBe(s0);

    // Unknown id
    const sUnk = reduce(s0, { type: 'adoptCustom', id: 'no-such-custom' });
    expect(sUnk).toBe(s0);

    // No attention
    const sNoAttn = cloneState(s0);
    sNoAttn.attention = 0;
    expect(reduce(sNoAttn, { type: 'adoptCustom', id: 'honour-the-dead' })).toBe(sNoAttn);

    // MinTurn not met (adopt step 1 on turn 0, advance to turn 1, try step 2 which has minTurn >= 4)
    const s1 = reduce(s0, { type: 'adoptCustom', id: 'honour-the-dead' });
    expect(s1).not.toBe(s0);
    const s2 = reduce(s1, { type: 'endSeason' });
    const step2 = getCustom('ancestors-share');
    expect(step2.minTurn).toBeGreaterThan(s2.turn);
    expect(reduce(s2, { type: 'adoptCustom', id: 'ancestors-share' })).toBe(s2);

    // Duplicate adoption
    expect(reduce(s2, { type: 'adoptCustom', id: 'honour-the-dead' })).toBe(s2);
  });

  it('(b) adopting applies voice shifts, deducts attention, and gives favor/grudge by motivator', () => {
    const base = cloneState(newGame(7));
    const custom = getCustom('honour-the-dead');
    // Ensure we have one approving advisor and one offended advisor on the council
    base.characters[0]!.motivator = custom.approves[0]!;
    base.characters[1]!.motivator = custom.offends[0]!;
    const favorBefore = base.characters[0]!.favor;
    const memoriesBefore = base.characters[1]!.memories.length;
    const eldersBefore = base.voices.elders!.trueMood;
    const mothersBefore = base.voices.mothers!.trueMood;

    const next = reduce(base, { type: 'adoptCustom', id: 'honour-the-dead' });
    expect(next).not.toBe(base);
    expect(next.customs).toEqual(['honour-the-dead']);
    expect(next.attention).toBe(base.attention - 1);

    // Voice shifts (trueMood & believedMood, clamped)
    expect(next.voices.elders!.trueMood).toBe(
      Math.max(MOOD_MIN, Math.min(MOOD_MAX, eldersBefore + (custom.voices.elders ?? 0))),
    );
    expect(next.voices.elders!.believedMood).toBe(next.voices.elders!.trueMood);
    expect(next.voices.mothers!.trueMood).toBe(
      Math.max(MOOD_MIN, Math.min(MOOD_MAX, mothersBefore + (custom.voices.mothers ?? 0))),
    );

    // Approving advisor gains favor
    expect(next.characters[0]!.favor).toBeGreaterThan(favorBefore);

    // Offended advisor gets a grudge memory
    const newMemories = next.characters[1]!.memories.slice(memoriesBefore);
    expect(newMemories).toHaveLength(1);
    expect(MEMORY_KINDS[newMemories[0]!.kind].polarity).toBe('grudge');
  });

  it('(c) upkeep applies each season to resources and believed', () => {
    const base = newGame(42);
    const withoutCustom = reduce(base, { type: 'endSeason' });

    const withAdopted = reduce(base, { type: 'adoptCustom', id: 'honour-the-dead' });
    const withCustom = reduce(withAdopted, { type: 'endSeason' });

    const c = getCustom('honour-the-dead');
    expect(withCustom.resources.knowledge - withoutCustom.resources.knowledge).toBe(
      c.upkeep.knowledge ?? 0,
    );
    expect(withCustom.resources.food - withoutCustom.resources.food).toBe(c.upkeep.food ?? 0);
    expect(withCustom.believed.knowledge - withoutCustom.believed.knowledge).toBe(
      c.upkeep.knowledge ?? 0,
    );
  });

  it('(d) revoke costs cohesion, sours voices that liked it, and rejects un-adopted ids', () => {
    const base = newGame(3);
    expect(reduce(base, { type: 'revokeCustom', id: 'honour-the-dead' })).toBe(base);

    const adopted = reduce(base, { type: 'adoptCustom', id: 'honour-the-dead' });
    const c = getCustom('honour-the-dead');
    const cohesionBefore = adopted.resources.cohesion;
    const believedBefore = adopted.believed.cohesion;
    const eldersBefore = adopted.voices.elders!.trueMood;
    const mothersBefore = adopted.voices.mothers!.trueMood;

    const revoked = reduce(adopted, { type: 'revokeCustom', id: 'honour-the-dead' });
    expect(revoked).not.toBe(adopted);
    expect(revoked.customs).toEqual([]);
    expect(revoked.resources.cohesion).toBe(Math.max(0, cohesionBefore + c.revoke.cohesion));
    expect(revoked.believed.cohesion).toBe(Math.max(0, believedBefore + c.revoke.cohesion));
    expect(revoked.voices.elders!.trueMood).toBe(
      Math.max(MOOD_MIN, eldersBefore - (c.voices.elders ?? 0)),
    );
    expect(revoked.voices.mothers!.trueMood).toBe(
      Math.max(MOOD_MIN, mothersBefore - (c.voices.mothers ?? 0)),
    );
  });

  it('(e) at most one adoption per season', () => {
    const s0 = newGame(5);
    const s1 = reduce(s0, { type: 'adoptCustom', id: 'honour-the-dead' });
    expect(s1.attention).toBeGreaterThanOrEqual(1);

    // Second adoption in the same season is rejected
    const s2 = reduce(s1, { type: 'adoptCustom', id: 'prove-the-young' });
    expect(s2).toBe(s1);

    // Next season allows another adoption
    const s3 = reduce(s1, { type: 'endSeason' });
    const s4 = reduce(s3, { type: 'adoptCustom', id: 'prove-the-young' });
    expect(s4).not.toBe(s3);
    expect(s4.customs).toEqual(['honour-the-dead', 'prove-the-young']);
  });

  it('(f) a save without customs loads cleanly', () => {
    const raw = JSON.parse(JSON.stringify(newGame(9))) as Record<string, unknown>;
    delete raw.customs;
    delete raw.lastCustomTurn;
    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(loaded!.customs).toBeUndefined();
  });

  it('has all 9 customs defined', () => {
    expect(CUSTOMS).toHaveLength(9);
  });
});
