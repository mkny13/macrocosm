import { describe, expect, it } from 'vitest';
import { newGame, upgradeSave } from '../../src/engine/index.ts';

describe('inspectedAt in saves', () => {
  it('loads a save without inspectedAt and keeps one with it', () => {
    const s = JSON.parse(JSON.stringify(newGame(1)));
    delete s.inspectedAt;
    expect(upgradeSave(s)?.inspectedAt).toBeUndefined();
    s.inspectedAt = { stores: 3 };
    s.log.push({ turn: 3, kind: 'inspection', text: 'You count the baskets.' });
    expect(upgradeSave(s)?.inspectedAt).toEqual({ stores: 3 });
  });
});
