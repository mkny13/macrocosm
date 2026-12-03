import { describe, expect, it } from 'vitest';
import type { GameState, InspectTarget, Resolution } from '../../src/engine/index.ts';
import { hashState, newGame, reduce } from '../../src/engine/index.ts';

function game(seed = 7): GameState {
  const s = newGame(seed);
  s.pending = [];
  s.attention = 2;
  s.turn = 4;
  return s;
}
const officeOf = (s: GameState, o: string) => s.characters.find((c) => c.office === o)!;

function guiltyResolution(s: GameState, delegateId: string): Resolution {
  return {
    turn: s.turn - 1,
    instanceId: 'x1',
    briefingId: 'b',
    orderedOptionId: 'o',
    executedOptionId: 'o',
    delegateId,
    misunderstood: false,
    diverted: false,
    outcome: 'failure',
    reportedOutcome: 'success',
    lied: true,
    trueEffects: { resources: { food: -5 } },
    reportedEffects: { resources: { food: 5 } },
    exposed: false,
  };
}

describe('inspect', () => {
  it('spends 1 attention and is refused at 0, when pending a set piece, or not playing', () => {
    const s = game();
    expect(reduce(s, { type: 'inspect', target: 'stores' }).attention).toBe(1);
    expect(reduce({ ...s, attention: 0 }, { type: 'inspect', target: 'stores' })).toEqual({
      ...s,
      attention: 0,
    });
    const sp = { ...s, setPiece: { defId: 'x', stepIndex: 0, choices: {} } };
    expect(reduce(sp, { type: 'inspect', target: 'stores' })).toBe(sp);
    const over = { ...s, status: { kind: 'lost' as const, reason: 'x' } };
    expect(reduce(over, { type: 'inspect', target: 'stores' })).toBe(over);
  });

  it('sets only the inspected believed field to truth', () => {
    const s = game();
    s.believed = { ...s.resources, food: 999, warriors: 77, population: 5 };
    const n = reduce(s, { type: 'inspect', target: 'stores' });
    expect(n.believed.food).toBe(s.resources.food);
    expect(n.believed.warriors).toBe(77);
    expect(n.believed.population).toBe(5);
    const e = n.log.filter((l) => l.kind === 'inspection');
    expect(e[0]?.text).toContain(String(s.resources.food));
  });

  it('lifts the first time, stings the second within 2 seasons', () => {
    const s = game();
    const c0 = s.resources.cohesion;
    const a = reduce(s, { type: 'inspect', target: 'people' });
    expect(a.resources.cohesion).toBeGreaterThan(c0);
    const elder = officeOf(a, 'elder');
    const b = reduce(a, { type: 'inspect', target: 'people' });
    expect(b.resources.cohesion).toBe(a.resources.cohesion);
    expect(officeOf(b, 'elder').favor).toBeLessThan(elder.favor);
  });

  it('lift applies again once the window has passed', () => {
    const a = reduce(game(), { type: 'inspect', target: 'people' });
    const later = { ...a, turn: a.turn + 3, attention: 2 };
    expect(reduce(later, { type: 'inspect', target: 'people' }).resources.cohesion).toBeGreaterThan(
      later.resources.cohesion,
    );
  });

  it('an honest advisor loses more favour than a dishonest one', () => {
    const loss = (honesty: number) => {
      const s = game();
      officeOf(s, 'elder').traits.honesty = honesty;
      const a = reduce(s, { type: 'inspect', target: 'people' });
      const before = officeOf(a, 'elder').favor;
      return before - officeOf(reduce(a, { type: 'inspect', target: 'people' }), 'elder').favor;
    };
    expect(loss(90)).toBeGreaterThan(loss(20));
  });

  it('a guilty advisor is sometimes caught and sometimes covers up', () => {
    let caught = 0;
    let covered = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = game(seed);
      s.believed.food = s.resources.food + 40;
      const hm = officeOf(s, 'huntmaster');
      s.resolutions.push(guiltyResolution(s, hm.id));
      const n = reduce(s, { type: 'inspect', target: 'stores' });
      if (n.resolutions[0]?.exposed) {
        caught++;
        expect(n.believed.food).toBe(s.resources.food);
      } else {
        covered++;
        expect(n.believed.food).toBeGreaterThan(s.resources.food);
        expect(n.believed.food).toBeLessThan(s.believed.food);
        expect(n.log.some((l) => l.kind === 'whisper')).toBe(true);
      }
    }
    expect(caught).toBeGreaterThan(10);
    expect(covered).toBeGreaterThan(10);
  });

  it('is deterministic for a seed', () => {
    const run = () => {
      const s = game(3);
      s.resolutions.push(guiltyResolution(s, officeOf(s, 'huntmaster').id));
      return hashState(reduce(s, { type: 'inspect', target: 'stores' as InspectTarget }));
    };
    expect(run()).toBe(run());
  });
});
