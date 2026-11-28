import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CHRONICLE_KEEP, CHRONICLE_PER_SEASON, newGame, reduce } from '../../src/engine/index.ts';
import type { GameState } from '../../src/engine/types.ts';

// The chronicle (D-043): short facts from talk and verdicts, bounded by the engine.

describe('the chronicle', () => {
  it('records a fact with the season and the advisors it concerns', () => {
    const s = newGame(7);
    const c = s.characters[0]!;
    const next = reduce(s, {
      type: 'record',
      text: '  The chief promised   Ama a share of the next hunt. ',
      about: [c.id, 'nobody'],
    });
    expect(next.chronicle).toEqual([
      { turn: s.turn, text: 'The chief promised Ama a share of the next hunt.', about: [c.id] },
    ]);
  });

  it('refuses empty and repeated facts, and more than a season can hold', () => {
    const s = newGame(7);
    expect(reduce(s, { type: 'record', text: '   ' })).toBe(s);
    const once = reduce(s, { type: 'record', text: 'A fact.' });
    expect(reduce(once, { type: 'record', text: 'a FACT.' })).toBe(once);
    let t: GameState = s;
    for (let i = 0; i < CHRONICLE_PER_SEASON; i++) t = reduce(t, { type: 'record', text: `F${i}` });
    expect(t.chronicle).toHaveLength(CHRONICLE_PER_SEASON);
    expect(reduce(t, { type: 'record', text: 'one too many' })).toBe(t);
  });

  it('keeps only the newest facts, and survives season ends', () => {
    let t: GameState = newGame(7);
    for (
      let season = 0;
      t.chronicle === undefined || t.chronicle.length < CHRONICLE_KEEP + 5;
      season++
    ) {
      for (let i = 0; i < CHRONICLE_PER_SEASON; i++)
        t = reduce(t, { type: 'record', text: `S${season} F${i}` });
      const ended = reduce(t, { type: 'endSeason' });
      if (ended.status.kind !== 'playing') break;
      t = ended;
      if (season > 20) break;
    }
    expect(t.chronicle!.length).toBeLessThanOrEqual(CHRONICLE_KEEP);
  });

  it('never changes anything but the chronicle', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (text) => {
        const s = newGame(3);
        const next = reduce(s, { type: 'record', text });
        const { chronicle, ...rest } = next;
        const { chronicle: _c, ...before } = s;
        expect(rest).toEqual(before);
        for (const e of chronicle ?? []) expect(e.text.length).toBeLessThanOrEqual(200);
      }),
      { numRuns: 60 },
    );
  });
});
