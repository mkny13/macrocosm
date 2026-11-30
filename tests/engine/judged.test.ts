import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { JUDGED_CAP, JUDGED_PER_SEASON, newGame, reduce } from '../../src/engine/index.ts';
import type { JudgedAction } from '../../src/engine/types.ts';

const game = () => newGame(7);

function judged(characterId: string, extra: Partial<JudgedAction> = {}): JudgedAction {
  return {
    type: 'judged',
    characterId,
    order: 'Dig a pit trap by the ford',
    outcome: 'success',
    trueEffects: { resources: { food: 12 } },
    reportedEffects: { resources: { food: 15 } },
    report: 'The pit took a boar. The ford is ours.',
    ...extra,
  };
}

describe('judged free-form orders', () => {
  it('applies true effects to the world and reported effects to belief, and logs the report', () => {
    const s = game();
    const c = s.characters[0]!;
    const next = reduce(s, judged(c.id));
    expect(next.resources.food).toBe(s.resources.food + 12);
    expect(next.believed.food).toBe(s.believed.food + 15);
    const last = next.log.at(-1)!;
    expect(last).toMatchObject({ kind: 'report', characterId: c.id, judged: true });
  });

  it("keeps the judge's reason for bending fortune on the log entry, and omits it otherwise", () => {
    const s = game();
    const c = s.characters[0]!;
    const why = 'The warleader steered the raid toward glory despite the ill omen';
    const bent = reduce(s, judged(c.id, { bent: `  ${why}  ` })).log.at(-1)!;
    expect(bent).toMatchObject({ judged: true, bent: why });
    const plain = reduce(s, judged(c.id, { bent: '   ' })).log.at(-1)!;
    expect(plain).not.toHaveProperty('bent');
    const long = reduce(s, judged(c.id, { bent: 'x'.repeat(1000) })).log.at(-1)!;
    expect(long.bent!.length).toBeLessThanOrEqual(200);
  });

  it('caps every number, whatever the judge asks for', () => {
    const s = game();
    const c = s.characters[0]!;
    const next = reduce(
      s,
      judged(c.id, {
        trueEffects: {
          resources: { food: 9999, warriors: -9999, cohesion: 3.7 },
          rivalStrength: -50,
          delegate: { loyalty: 80 },
        },
        reportedEffects: { resources: { population: 500 } },
      }),
    );
    expect(next.resources.food - s.resources.food).toBeLessThanOrEqual(JUDGED_CAP.food);
    expect(s.resources.warriors - next.resources.warriors).toBeLessThanOrEqual(JUDGED_CAP.warriors);
    expect(next.resources.cohesion - s.resources.cohesion).toBe(3);
    expect(s.rivalStrength - next.rivalStrength).toBeLessThanOrEqual(JUDGED_CAP.rivalStrength);
    const before = s.characters[0]!.traits.loyalty;
    expect(next.characters[0]!.traits.loyalty - before).toBeLessThanOrEqual(JUDGED_CAP.delegate);
    expect(next.believed.population - s.believed.population).toBeLessThanOrEqual(
      JUDGED_CAP.population,
    );
  });

  it('refuses unknown advisors, empty reports, bad outcomes, and more than the seasonal limit', () => {
    const s = game();
    const c = s.characters[0]!;
    expect(reduce(s, judged('nobody'))).toBe(s);
    expect(reduce(s, judged(c.id, { report: '  ' }))).toBe(s);
    expect(reduce(s, judged(c.id, { outcome: 'glorious' as never }))).toBe(s);
    let t = s;
    for (let i = 0; i < JUDGED_PER_SEASON; i++) t = reduce(t, judged(c.id));
    expect(reduce(t, judged(c.id))).toBe(t);
  });

  it('never breaks resource invariants', () => {
    fc.assert(
      fc.property(
        fc.record({
          food: fc.integer({ min: -1e6, max: 1e6 }),
          population: fc.integer({ min: -1e6, max: 1e6 }),
          cohesion: fc.integer({ min: -1e6, max: 1e6 }),
        }),
        (res) => {
          const s = game();
          const next = reduce(
            s,
            judged(s.characters[0]!.id, {
              trueEffects: { resources: res },
              reportedEffects: { resources: res },
            }),
          );
          for (const r of [next.resources, next.believed])
            for (const v of Object.values(r)) {
              expect(Number.isInteger(v)).toBe(true);
              expect(v).toBeGreaterThanOrEqual(0);
            }
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('judged orders: dead advisors', () => {
  it('refuses a verdict for a dead advisor', () => {
    const s = structuredClone(game());
    s.characters[0]!.alive = false;
    expect(reduce(s, judged(s.characters[0]!.id))).toBe(s);
  });
});
