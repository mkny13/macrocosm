import { describe, expect, it } from 'vitest';
import { hindsightTrail, newGame } from '../../src/engine/index.ts';

describe('hindsightTrail unattributed census gaps', () => {
  it('marks aggregate census gaps unattributed while leaving plotter-tied clues attributed in turn order', () => {
    const s = newGame(3);
    const p = s.characters.find((c) => c.alive)!.id;
    s.log.push({
      turn: 3,
      kind: 'census',
      text: 'The winter count differs from what you were told: food -14.',
    });
    s.log.push({ turn: 7, kind: 'census', text: 'count off', characterId: p });
    s.resolutions.push({
      turn: 5,
      instanceId: `r5${p}`,
      briefingId: 'x',
      orderedOptionId: 'a',
      executedOptionId: 'a',
      delegateId: p,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    });

    const trail = hindsightTrail(s, p);
    expect(trail.map((c) => c.turn)).toEqual([3, 5, 7]);
    expect(trail[0]!.unattributed).toBe(true);
    expect(trail[1]!.unattributed).toBeUndefined();
    expect(trail[2]!.unattributed).toBeUndefined();
  });
});
