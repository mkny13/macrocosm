import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  JUDGED_CAP,
  JUDGED_PER_SEASON,
  newGame,
  reduce,
  settledOnlyByOptions,
} from '../../src/engine/index.ts';
import type { GameState, JudgedAction } from '../../src/engine/types.ts';

// A matter settled in the chief's own words (D-041 amendment): the judged action closes the
// matter in place of its options, bounded by what those options can reach.

function withMatter(): { s: GameState; id: string } {
  for (let seed = 1; seed < 200; seed++) {
    const s = newGame(seed);
    const p = s.pending.find(
      (x) => !x.candidates && !settledOnlyByOptions(getBriefing(x.briefingId)),
    );
    if (p) return { s, id: p.instanceId };
  }
  throw new Error('no ordinary matter in the first seasons');
}

function settle(s: GameState, matterId: string, extra: Partial<JudgedAction> = {}): JudgedAction {
  return {
    type: 'judged',
    characterId: s.characters[0]!.id,
    matterId,
    order: 'Punish whoever cut the grove, before the whole band',
    outcome: 'partial',
    trueEffects: { resources: { cohesion: -3 } },
    reportedEffects: { resources: { cohesion: -1 } },
    report: 'It is done. Some grumble.',
    ...extra,
  };
}

describe('settling a matter the chief’s own way', () => {
  it('closes the matter and withdraws any option ordered on it', () => {
    const { s, id } = withMatter();
    const p = s.pending.find((x) => x.instanceId === id)!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!;
    const ordered = reduce(s, {
      type: 'order',
      order: { instanceId: id, optionId: opt.id, delegateId: s.characters[0]!.id },
    });
    const next = reduce(ordered, settle(ordered, id));
    expect(next.pending.some((x) => x.instanceId === id)).toBe(false);
    expect(next.orders.some((o) => o.instanceId === id)).toBe(false);
    expect(next.log.at(-1)).toMatchObject({ judged: true, matter: true });
    // The season then ends without the presenter acting on it alone.
    const after = reduce(next, { type: 'endSeason' });
    const title = getBriefing(p.briefingId).title;
    expect(
      after.log.some(
        (e) => e.turn === s.turn && e.text.includes('acted on') && e.text.includes(title),
      ),
    ).toBe(false);
  });

  it('may reach as far as the matter’s own options, and no further', () => {
    const { s, id } = withMatter();
    const p = s.pending.find((x) => x.instanceId === id)!;
    const options = p.options ?? getBriefing(p.briefingId).options;
    let most = JUDGED_CAP.food;
    for (const o of options)
      for (const fx of [o.success, o.partial, o.failure, o.divert])
        most = Math.max(most, Math.abs(fx?.resources?.food ?? 0));
    const next = reduce(s, settle(s, id, { trueEffects: { resources: { food: 9999 } } }));
    expect(next.resources.food - s.resources.food).toBe(most);
  });

  it('does not use up the season’s free orders', () => {
    const { s, id } = withMatter();
    let t = s;
    for (let i = 0; i < JUDGED_PER_SEASON; i++)
      t = reduce(t, { ...settle(t, id), matterId: undefined, order: `extra ${i}` } as JudgedAction);
    expect(t.log.filter((e) => e.judged).length).toBe(JUDGED_PER_SEASON);
    const next = reduce(t, settle(t, id));
    expect(next).not.toBe(t);
    expect(next.pending.some((x) => x.instanceId === id)).toBe(false);
  });

  it('refuses unknown or already settled matters, appointments, and camp moves', () => {
    const { s, id } = withMatter();
    expect(reduce(s, settle(s, 'nope'))).toBe(s);
    const once = reduce(s, settle(s, id));
    expect(reduce(once, settle(once, id))).toBe(once);
    const move = structuredClone(s);
    move.pending.push({ ...move.pending[0]!, instanceId: 'mv', briefingId: 'break-camp' });
    expect(reduce(move, settle(move, 'mv'))).toBe(move);
  });

  it('cancelOrder withdraws an order and refuses when there is none', () => {
    const { s, id } = withMatter();
    expect(reduce(s, { type: 'cancelOrder', instanceId: id })).toBe(s);
    const p = s.pending.find((x) => x.instanceId === id)!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!;
    const ordered = reduce(s, {
      type: 'order',
      order: { instanceId: id, optionId: opt.id, delegateId: s.characters[0]!.id },
    });
    const next = reduce(ordered, { type: 'cancelOrder', instanceId: id });
    expect(next.orders.some((o) => o.instanceId === id)).toBe(false);
  });
});
