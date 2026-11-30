import { describe, expect, it } from 'vitest';
import {
  CHRONICLE_KEEP,
  CHRONICLE_PER_SEASON,
  hashState,
  newGame,
  reduce,
  upgradeSave,
} from '../../src/engine/index.ts';
import type { GameState } from '../../src/engine/types.ts';

// The chronicle (D-047 in docs/decisions): short facts, bounded by the engine, never read for meaning.

describe('the chronicle', () => {
  it('records a trimmed fact with the season and the advisors it concerns', () => {
    const s = newGame(7);
    const c = s.characters[0]!;
    const next = reduce(s, {
      type: 'record',
      text: `  The chief promised   Ama a share. ${'x'.repeat(300)}`,
      about: [c.id],
    });
    expect(next.chronicle).toHaveLength(1);
    const e = next.chronicle![0]!;
    expect(e.text.length).toBe(200);
    expect(e.text.startsWith('The chief promised Ama a share.')).toBe(true);
    expect(e.turn).toBe(s.turn);
    expect(e.about).toEqual([c.id]);
  });

  it('refuses empty text, unany unknown advisor, and repeats', () => {
    const s = newGame(7);
    expect(reduce(s, { type: 'record', text: '   ' })).toBe(s);
    expect(reduce(s, { type: 'record', text: 'A fact.', about: ['nobody'] })).toBe(s);
    expect(
      reduce(s, { type: 'record', text: 'A fact.', about: [s.characters[0]!.id, 'nobody'] }),
    ).toBe(s);
    const once = reduce(s, { type: 'record', text: 'A fact.' });
    expect(reduce(once, { type: 'record', text: 'a FACT.' })).toBe(once);
  });

  it('refuses the ninth fact in a season', () => {
    let t: GameState = newGame(7);
    for (let i = 0; i < CHRONICLE_PER_SEASON; i++) t = reduce(t, { type: 'record', text: `F${i}` });
    expect(t.chronicle).toHaveLength(CHRONICLE_PER_SEASON);
    expect(reduce(t, { type: 'record', text: 'one too many' })).toBe(t);
  });

  it('keeps only the newest 60', () => {
    let t: GameState = newGame(7);
    for (let season = 0; season < 10; season++) {
      t = { ...t, turn: t.turn + 1 };
      for (let i = 0; i < CHRONICLE_PER_SEASON; i++)
        t = reduce(t, { type: 'record', text: `S${season} F${i}` });
    }
    expect(t.chronicle).toHaveLength(CHRONICLE_KEEP);
    expect(t.chronicle!.at(-1)!.text).toBe('S9 F7');
    expect(t.chronicle![0]!.text).toBe('S2 F4');
  });

  it('stays absent until the first record, so hashes do not move', () => {
    const s = newGame(7);
    expect('chronicle' in s).toBe(false);
    expect(hashState(s)).toBe(hashState(newGame(7)));
  });

  it('round-trips through upgradeSave, present or absent', () => {
    const s = newGame(7);
    expect(upgradeSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
    const r = reduce(s, { type: 'record', text: 'A fact.' });
    expect(upgradeSave(JSON.parse(JSON.stringify(r)))?.chronicle).toEqual(r.chronicle);
  });
});
