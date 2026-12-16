import { describe, expect, it } from 'vitest';
import { BRIEFINGS, CUSTOMS, getBriefing, getCustom } from '../../src/content/index.ts';
import { TRIBAL_CUSTOM_PITCHES } from '../../src/content/tribal/pitches.ts';
import { drawBriefings, eligible } from '../../src/engine/briefings.ts';
import { hashState, newGame } from '../../src/engine/game.ts';
import { resolveOrder } from '../../src/engine/resolve.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Pending } from '../../src/engine/types.ts';
import { sensibleBot } from '../../src/sim/bots.ts';

describe('custom pitches content', () => {
  it('defines one pitch per custom (9 total), all loaded in BRIEFINGS', () => {
    expect(TRIBAL_CUSTOM_PITCHES).toHaveLength(9);
    const pitchedCustoms = new Set(TRIBAL_CUSTOM_PITCHES.map((p) => p.pitch?.custom));
    expect(pitchedCustoms).toEqual(new Set(CUSTOMS.map((c) => c.id)));

    for (const pitch of TRIBAL_CUSTOM_PITCHES) {
      const loaded = BRIEFINGS.find((b) => b.id === pitch.id);
      expect(loaded, `${pitch.id} should be in BRIEFINGS`).toBeDefined();
      expect(loaded?.pitch?.custom).toBeDefined();
      const custom = getCustom(loaded!.pitch!.custom!);
      expect(custom.id).toBe(loaded!.pitch!.custom);

      const back = loaded!.options.find((o) => o.id === 'back');
      expect(back, `${loaded!.id} must have a back option`).toBeDefined();

      const bury = loaded!.options.find((o) => o.id === 'bury');
      expect(bury, `${loaded!.id} must have a bury option`).toBeDefined();
      expect(bury!.success.presenterMemory?.kind).toBe('passed_over');
      expect(bury!.success.presenterMemory?.weight).toBeGreaterThan(0);
    }
  });
});

describe('custom pitches engine behaviour', () => {
  it('a custom pitch is eligible only when available (not adopted, requires adopted, minTurn met, no adoption this season)', () => {
    const state = newGame(1);
    const step1 = getBriefing('pitch-honour-the-dead');
    expect(eligible(state, step1)).toBe(false); // minTurn 2 not met
    state.turn = 2;
    expect(eligible(state, step1)).toBe(true);

    // Not eligible if already adopted this season
    state.lastCustomTurn = state.turn;
    expect(eligible(state, step1)).toBe(false);
    state.lastCustomTurn = undefined;
    expect(eligible(state, step1)).toBe(true);

    // Step 2 requires step 1 AND minTurn 4
    const step2 = getBriefing('pitch-ancestors-share');
    expect(eligible(state, step2)).toBe(false);

    state.turn = 4;
    expect(eligible(state, step2)).toBe(false); // requires not yet adopted

    state.customs = ['honour-the-dead'];
    expect(eligible(state, step1)).toBe(false); // already adopted
    expect(eligible(state, step2)).toBe(true); // requires + minTurn met
  });

  it('backing a custom pitch with a forced success adopts the custom', () => {
    const state = newGame(7);
    const pitch = getBriefing('pitch-honour-the-dead');
    const custom = getCustom('honour-the-dead');
    const presenter = state.characters.find((c) => c.alive && c.office === pitch.presenter)!;

    // Ensure one approving advisor and one offended advisor
    presenter.motivator = custom.approves[0]!;
    const other = state.characters.find((c) => c.alive && c.id !== presenter.id)!;
    other.motivator = custom.offends[0]!;
    const favorBefore = presenter.favor;
    const eldersBefore = state.voices.elders!.trueMood;

    // Force understanding, no diversion, and guaranteed success
    presenter.traits.competence = 100;
    presenter.traits.loyalty = 100;
    presenter.traits.ambition = 0;

    const pending: Pending = {
      briefingId: pitch.id,
      instanceId: 'b-custom-back',
      turn: state.turn,
    };

    let seed = 1;
    let res = resolveOrder(structuredClone(state), Rng.fromSeed(seed), pending, 'back', presenter);
    while ((res.outcome !== 'success' || res.misunderstood || res.diverted) && seed < 200) {
      seed++;
      res = resolveOrder(structuredClone(state), Rng.fromSeed(seed), pending, 'back', presenter);
    }
    expect(res.outcome).toBe('success');

    resolveOrder(state, Rng.fromSeed(seed), pending, 'back', presenter);
    expect(state.customs).toEqual(['honour-the-dead']);
    expect(state.lastCustomTurn).toBe(state.turn);
    expect(state.voices.elders!.trueMood).toBe(eldersBefore + (custom.voices.elders ?? 0));
    expect(presenter.favor).toBeGreaterThan(favorBefore);
    expect(other.memories.some((m) => m.kind === 'betrayed')).toBe(true);
  });

  it('burying a custom pitch does not adopt it and adds a passed_over memory to the presenter', () => {
    const state = newGame(1);
    const pitch = getBriefing('pitch-honour-the-dead');
    const presenter = state.characters.find((c) => c.alive && c.office === pitch.presenter)!;
    presenter.traits.competence = 95;
    presenter.traits.loyalty = 95;
    presenter.traits.ambition = 5;
    const beforeMemories = presenter.memories.length;

    const pending: Pending = {
      briefingId: pitch.id,
      instanceId: 'b-custom-bury',
      turn: state.turn,
    };

    resolveOrder(state, Rng.fromSeed(42), pending, 'bury', presenter);
    expect(state.customs ?? []).toEqual([]);
    expect(presenter.memories.length).toBeGreaterThan(beforeMemories);
    expect(presenter.memories.some((m) => m.kind === 'passed_over')).toBe(true);
  });

  it('when no custom pitch is eligible, drawBriefings draws identically', () => {
    const a = newGame(3);
    const b = newGame(3);
    // Block all custom pitches for this turn via lastCustomTurn
    a.lastCustomTurn = a.turn;
    b.lastCustomTurn = b.turn;
    drawBriefings(a, Rng.fromSeed(99));
    drawBriefings(b, Rng.fromSeed(99));
    expect(hashState(a)).toBe(hashState(b));
    expect(a.pending.some((p) => getBriefing(p.briefingId).pitch?.custom)).toBe(false);
  });
});

describe('sensibleBot custom adoption', () => {
  it('adopts honour-the-dead when believed cohesion is low, and not when high', () => {
    const high = newGame(1);
    high.believed.cohesion = 80;
    const highActions = sensibleBot(high, Rng.fromSeed(1));
    expect(highActions.some((a) => a.type === 'adoptCustom')).toBe(false);

    const low = newGame(1);
    low.believed.cohesion = 40;
    const lowActions = sensibleBot(low, Rng.fromSeed(1));
    expect(lowActions).toContainEqual({ type: 'adoptCustom', id: 'honour-the-dead' });
  });
});
