import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  createAppointmentPending,
  newGame,
  observe,
  reduce,
  settledOnlyByOptions,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';

describe('Correctness scan 1/4: engine turn loop, dice and seasons (#427)', () => {
  it.fails('settledOnlyByOptions and applyJudged should refuse settling a clan-join-request matter via own-way judged order (#514)', () => {
    const state = newGame(42, { clanCount: 2 });
    const clanId = Object.keys(state.clans.truth)[0]!;
    state.pending.push({
      briefingId: 'clan-join-request',
      instanceId: 'b-join-1',
      turn: state.turn,
      clanId,
      joinRequest: { clanId },
    });

    const brief = getBriefing('clan-join-request');
    expect(settledOnlyByOptions(brief)).toBe(true);

    const speaker = state.characters.find((c) => c.alive)!;
    const next = reduce(state, {
      type: 'judged',
      characterId: speaker.id,
      matterId: 'b-join-1',
      order: 'Settle the join request our own way.',
      outcome: 'success',
      trueEffects: {},
      reportedEffects: {},
      report: 'We spoke with their envoys.',
    });

    expect(next).toBe(state);
  });

  it('reduce returns prev unchanged for invalid appointment candidate orders and terminal states', () => {
    const state = newGame(42);
    const rng = Rng.fromState(state.rng);
    createAppointmentPending(state, rng, 'warleader');
    state.rng = rng.state();

    const appt = state.pending.find((p) => p.office === 'warleader' && p.candidates)!;
    const delegate = state.characters.find((c) => c.alive)!;

    const unchanged = reduce(state, {
      type: 'order',
      order: {
        instanceId: appt.instanceId,
        optionId: 'nonexistent-candidate',
        delegateId: delegate.id,
      },
    });
    expect(unchanged).toBe(state);

    const lostState = { ...state, status: { kind: 'lost' as const, reason: 'test' } };
    expect(reduce(lostState, { type: 'endSeason' })).toBe(lostState);
  });

  it('Rng.weighted returns null on empty or all-zero weights and observe handles zero resources cleanly', () => {
    const rng = Rng.fromSeed(7);
    expect(rng.weighted([])).toBeNull();
    expect(rng.weighted([{ item: 'a', weight: 0 }])).toBeNull();

    const state = newGame(7);
    state.resources.food = 0;
    state.resources.cohesion = 0;
    const sight = observe(state);
    expect(sight.food.band).toBe(0);
    expect(sight.food.draw).toBe(0);
    expect(sight.cohesion.band).toBe(0);
  });
});
