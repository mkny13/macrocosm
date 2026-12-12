import { describe, expect, it } from 'vitest';
import type { GameState, Resolution } from '../../src/engine/index.ts';
import { hindsightTrail, newGame } from '../../src/engine/index.ts';

function res(delegateId: string, turn: number, over: Partial<Resolution> = {}): Resolution {
  return {
    turn,
    instanceId: `r${turn}${delegateId}`,
    briefingId: 'x',
    orderedOptionId: 'a',
    executedOptionId: 'a',
    delegateId,
    misunderstood: false,
    diverted: false,
    outcome: 'failure',
    reportedOutcome: 'success',
    lied: false,
    trueEffects: {},
    reportedEffects: {},
    exposed: false,
    ...over,
  };
}

function setup(): { s: GameState; p: string } {
  const s = newGame(3);
  const [a] = s.characters.filter((c) => c.alive);
  return { s, p: a!.id };
}

describe('hindsightTrail deduplication (#408)', () => {
  it('lists identical clues on the same turn once', () => {
    const { s, p } = setup();
    s.resolutions.push(res(p, 5, { misunderstood: true, instanceId: 'a' }));
    s.resolutions.push(res(p, 5, { misunderstood: true, instanceId: 'b' }));
    s.resolutions.push(res(p, 6, { misunderstood: true, instanceId: 'c' }));
    const trail = hindsightTrail(s, p).filter((c) => c.kind === 'misreport');
    expect(trail.map((c) => c.turn)).toEqual([5, 6]);
  });
});
