import { describe, expect, it } from 'vitest';
import { addMemory, createMemory } from '../../src/content/index.ts';
import type { GameState, Resolution } from '../../src/engine/index.ts';
import { coupPlotterId, hindsightTrail, newGame } from '../../src/engine/index.ts';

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

function setup(): { s: GameState; p: string; o: string } {
  const s = newGame(3);
  const [a, b] = s.characters.filter((c) => c.alive);
  return { s, p: a!.id, o: b!.id };
}

describe('hindsightTrail', () => {
  it('lists a clue of each kind, in turn order', () => {
    const { s, p, o } = setup();
    const plotter = s.characters.find((c) => c.id === p)!;
    s.log.push({ turn: 6, kind: 'whisper', text: 'whisper', characterId: o, targetCharacterId: p });
    s.log.push({ turn: 2, kind: 'census', text: 'count off', characterId: p });
    s.log.push({ turn: 9, kind: 'coup', text: 'armed men', characterId: p });
    s.resolutions.push(res(p, 4, { lied: true }));
    addMemory(
      plotter,
      createMemory(s, 'credit_taken', { targetId: o, targetName: 'x', summary: 'took credit' }),
    );
    plotter.memories[plotter.memories.length - 1]!.turn = 1;
    const trail = hindsightTrail(s, p);
    expect(new Set(trail.map((c) => c.kind))).toEqual(
      new Set(['whisper', 'census', 'plot', 'misreport', 'grudge']),
    );
    expect(trail.map((c) => c.turn)).toEqual([...trail.map((c) => c.turn)].sort((a, b) => a - b));
    expect(coupPlotterId(s)).toBe(p);
  });

  it('returns [] when nothing pointed at them, and skips clues about others', () => {
    const { s, p, o } = setup();
    s.log.push({ turn: 3, kind: 'whisper', text: 'other', characterId: o });
    s.resolutions.push(res(o, 3, { lied: true }));
    expect(hindsightTrail(s, p)).toEqual([]);
  });

  it('includes an aggregate winter census gap with no characterId for the plotter', () => {
    const { s, p } = setup();
    s.log.push({
      turn: 7,
      kind: 'census',
      text: 'The winter count differs from what you were told: food +5.',
    });
    const trail = hindsightTrail(s, p);
    const clue = trail.find((c) => c.kind === 'census');
    expect(clue).toBeDefined();
    expect(clue!.unattributed).toBe(true);
    expect(clue!.text).toContain('differs from what you were told');
    expect(clue!.text).toContain('food +5');
  });

  it('marks aggregate census gaps unattributed while leaving plotter-tied clues attributed in turn order', () => {
    const { s, p } = setup();
    s.log.push({
      turn: 3,
      kind: 'census',
      text: 'The winter count differs from what you were told: food -14.',
    });
    s.log.push({ turn: 7, kind: 'census', text: 'count off', characterId: p });
    s.resolutions.push(res(p, 5, { lied: true }));

    const trail = hindsightTrail(s, p);
    expect(trail.map((c) => c.turn)).toEqual([3, 5, 7]);
    expect(trail[0]!.unattributed).toBe(true);
    expect(trail[1]!.unattributed).toBeUndefined();
    expect(trail[2]!.unattributed).toBeUndefined();
  });

  it('describes a clan misreport by the real mood and size, not a synthetic outcome', () => {
    const { s, p } = setup();
    s.resolutions.push(
      res(p, 5, {
        lied: true,
        clanReport: {
          clanId: 'c1',
          truth: { mood: 'hostile', size: 40, placeId: 'x' },
          told: { mood: 'wary', size: 25, placeId: 'x' },
        },
      }),
    );
    const clue = hindsightTrail(s, p).find((c) => c.kind === 'misreport')!;
    expect(clue.text).toContain('wary');
    expect(clue.text).toContain('hostile');
    expect(clue.text).toContain('25');
    expect(clue.text).toContain('40');
    expect(clue.text).not.toMatch(/success|failure/);
  });
});
