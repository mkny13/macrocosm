import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import { eligible } from '../../src/engine/briefings.ts';
import { newGame } from '../../src/engine/game.ts';
import { resolveOrder } from '../../src/engine/resolve.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Pending } from '../../src/engine/types.ts';

describe('discovery pitches engine behaviour', () => {
  it('(a) a pitch for a known tech is never drawn / eligible', () => {
    const state = newGame(1);
    state.turn = 2;
    const pitch = getBriefing('pitch-foraging-lore');
    expect(eligible(state, pitch)).toBe(true);

    state.techs.push('foraging-lore');
    expect(eligible(state, pitch)).toBe(false);
  });

  it('(b) a pitch whose prerequisite is unknown is never drawn / eligible', () => {
    const state = newGame(1);
    state.turn = 2;
    const agriPitch = getBriefing('pitch-agriculture');
    expect(state.techs).not.toContain('foraging-lore');
    expect(eligible(state, agriPitch)).toBe(false);

    state.techs.push('foraging-lore');
    expect(eligible(state, agriPitch)).toBe(true);
  });

  it('(c) burying a pitch adds a passed_over memory to the presenter', () => {
    const state = newGame(1);
    const pitch = getBriefing('pitch-foraging-lore');
    const presenter = state.characters.find((c) => c.alive && c.office === pitch.presenter)!;
    const beforeMemories = presenter.memories.length;

    const pending: Pending = {
      briefingId: pitch.id,
      instanceId: 'b-pitch-bury',
      turn: state.turn,
    };

    // High honesty/loyalty/competence so the order is understood and not diverted.
    presenter.traits.competence = 95;
    presenter.traits.loyalty = 95;
    presenter.traits.ambition = 5;

    resolveOrder(state, Rng.fromSeed(42), pending, 'bury', presenter);

    expect(presenter.memories.length).toBeGreaterThan(beforeMemories);
    expect(presenter.memories.some((m) => m.kind === 'passed_over')).toBe(true);
  });

  it('(d) backing a pitch with a forced success adds the tech to state.techs', () => {
    const state = newGame(1);
    const pitch = getBriefing('pitch-foraging-lore');
    const presenter = state.characters.find((c) => c.alive && c.office === pitch.presenter)!;

    // Force understanding, no diversion, and guaranteed success.
    presenter.traits.competence = 100;
    presenter.traits.loyalty = 100;
    presenter.traits.ambition = 0;

    const pending: Pending = {
      briefingId: pitch.id,
      instanceId: 'b-pitch-back',
      turn: state.turn,
    };

    // Find a deterministic seed that rolls success (roll <= pe.success).
    let res = resolveOrder(structuredClone(state), Rng.fromSeed(1), pending, 'back', presenter);
    let seed = 1;
    while ((res.outcome !== 'success' || res.misunderstood || res.diverted) && seed < 200) {
      seed++;
      res = resolveOrder(structuredClone(state), Rng.fromSeed(seed), pending, 'back', presenter);
    }
    expect(res.outcome).toBe('success');

    resolveOrder(state, Rng.fromSeed(seed), pending, 'back', presenter);
    expect(state.techs).toContain('foraging-lore');
  });

  it('burying respects the 6-memory cap and prunes lower-weight memories', () => {
    const state = newGame(1);
    const pitch = getBriefing('pitch-foraging-lore');
    const presenter = state.characters.find((c) => c.alive && c.office === pitch.presenter)!;
    presenter.traits.competence = 95;
    presenter.traits.loyalty = 95;
    presenter.traits.ambition = 5;
    presenter.memories = Array.from({ length: 6 }, (_, i) => ({
      id: `m-old-${i}`,
      kind: 'praised',
      summary: `Old memory ${i}`,
      turn: i,
      weight: 1,
    }));

    const pending: Pending = {
      briefingId: pitch.id,
      instanceId: 'b-pitch-cap',
      turn: state.turn,
    };

    resolveOrder(state, Rng.fromSeed(42), pending, 'bury', presenter);

    expect(presenter.memories).toHaveLength(6);
    expect(presenter.memories.some((m) => m.kind === 'passed_over')).toBe(true);
  });
});
