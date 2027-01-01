import { describe, expect, it } from 'vitest';
import {
  JUDGED_PER_SEASON,
  newGame,
  reduce,
  upgradeSave,
  VENTURE_STEP,
  VENTURES_ACTIVE,
} from '../../src/engine/index.ts';
import type { GameState, JudgedAction } from '../../src/engine/types.ts';

// Ventures (#155): undertakings the chief invents, carried across seasons.

const start = (s: GameState, title = 'Find the river people') =>
  reduce(s, {
    type: 'startVenture',
    title,
    goal: 'Find the people across the river and learn if they will trade.',
    holderId: s.characters[0]!.id,
  });

const step = (s: GameState, extra: Partial<JudgedAction> = {}): JudgedAction => ({
  type: 'judged',
  characterId: s.characters[0]!.id,
  ventureId: s.ventures![0]!.id,
  order: 'Find the river people',
  outcome: 'partial',
  trueEffects: { resources: { food: -3 } },
  reportedEffects: { resources: { food: -3 } },
  report: 'We found their smoke, not yet their camp.',
  progress: 30,
  ...extra,
});

describe('ventures', () => {
  it('start with a living holder, a title and a goal; refuse empties and too many', () => {
    const s = newGame(7);
    const one = start(s);
    expect(one.ventures).toEqual([
      expect.objectContaining({ title: 'Find the river people', progress: 0, status: 'active' }),
    ]);
    expect(
      reduce(s, { type: 'startVenture', title: ' ', goal: 'x', holderId: s.characters[0]!.id }),
    ).toBe(s);
    expect(reduce(s, { type: 'startVenture', title: 'x', goal: 'y', holderId: 'nobody' })).toBe(s);
    const gone = structuredClone(s);
    gone.characters[0]!.alive = false;
    expect(start(gone)).toBe(gone);
    expect(one.characters[0]!.load).toBe(s.characters[0]!.load + 1);
    expect(start(one)).toBe(one);
    let t = s;
    for (let i = 0; i < VENTURES_ACTIVE; i++) t = start(t, `Venture ${i}`);
    expect(start(t, 'One too many')).toBe(t);
  });

  it('a verdict moves progress within its step, once a season, outside the free orders', () => {
    let t = start(newGame(7));
    for (let i = 0; i < JUDGED_PER_SEASON; i++)
      t = reduce(t, { ...step(t), ventureId: undefined, order: `free ${i}` });
    const after = reduce(t, step(t, { progress: 999 }));
    expect(after.ventures![0]!.progress).toBe(VENTURE_STEP);
    expect(after.resources.food).toBe(t.resources.food - 3);
    expect(reduce(after, step(after))).toBe(after);
    const back = { ...after, turn: after.turn + 1 } as GameState;
    expect(reduce(back, step(back, { progress: -999 })).ventures![0]!.progress).toBe(0);
  });

  it('an active venture is never evicted by later ones that ended', () => {
    let t = start(newGame(7), 'Keep me');
    for (let i = 0; i < 14; i++) {
      t = start(t, `Short ${i}`);
      t = reduce(t, { type: 'dropVenture', id: t.ventures!.at(-1)!.id });
    }
    expect(t.ventures!.some((v) => v.title === 'Keep me' && v.status === 'active')).toBe(true);
    expect(t.ventures!.length).toBeLessThanOrEqual(12);
  });

  it('ends as done at 100 or when the judge says so, and as failed when the judge says so', () => {
    let t = start(newGame(7));
    t = { ...t, ventures: [{ ...t.ventures![0]!, progress: 90 }] };
    const done = reduce(t, step(t, { progress: 20 }));
    expect(done.ventures![0]).toMatchObject({ status: 'done', progress: 100 });
    const failed = reduce(t, step(t, { progress: 0, ventureEnd: 'failed' }));
    expect(failed.ventures![0]!.status).toBe('failed');
    expect(reduce(failed, step(failed))).toBe(failed);
  });

  it('without a verdict, the holder works on slowly; dropping stops it', () => {
    const t = start(newGame(7));
    const next = reduce(t, { type: 'endSeason' });
    const v = next.ventures![0]!;
    expect(v.status).toBe('active');
    expect(v.progress).toBeGreaterThan(0);
    expect(v.progress).toBeLessThan(100);
    const dropped = reduce(next, { type: 'dropVenture', id: v.id });
    expect(dropped.ventures![0]!.status).toBe('dropped');
    expect(reduce(dropped, { type: 'dropVenture', id: v.id })).toBe(dropped);
  });

  it('a venture fails when its holder is gone', () => {
    const t = start(newGame(7));
    const dead = structuredClone(t);
    dead.characters[0]!.alive = false;
    const next = reduce(dead, { type: 'endSeason' });
    expect(next.status.kind).toBe('playing');
    expect(next.ventures![0]!.status).toBe('failed');
  });

  it('a verdict for a venture held by someone else, or a finished one, is refused', () => {
    const t = start(newGame(7));
    const other = t.characters[1]!.id;
    expect(reduce(t, { ...step(t), characterId: other })).toBe(t);
    expect(reduce(t, { ...step(t), ventureId: 'v-nope' })).toBe(t);
  });

  it('tending never completes a venture, however many seasons pass', () => {
    let t = start(newGame(7));
    t = { ...t, ventures: [{ ...t.ventures![0]!, progress: 98 }] };
    for (let i = 0; i < 4 && t.status.kind === 'playing'; i++) t = reduce(t, { type: 'endSeason' });
    expect(t.status.kind).toBe('playing');
    expect(t.ventures![0]!.status).toBe('active');
    expect(t.ventures![0]!.progress).toBeLessThan(100);
  });

  it('saves with ventures and saves without them both load', () => {
    const t = start(newGame(7));
    expect(upgradeSave(JSON.parse(JSON.stringify(t)))?.ventures).toEqual(t.ventures);
    const plain = newGame(7);
    expect(upgradeSave(JSON.parse(JSON.stringify(plain)))?.ventures).toBeUndefined();
  });
});
