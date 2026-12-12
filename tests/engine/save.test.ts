import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import { loadSave } from '../../src/ui/store.ts';

describe('loadSave', () => {
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('resumes a current save that has world state', () => {
    store['macrocosm.save.v3'] = JSON.stringify(newGame(1));
    expect(loadSave()?.world.here).toBeTruthy();
  });

  it('resets a version-2 save written before world state existed', () => {
    const { world: _w, ...old } = newGame(1);
    store['macrocosm.save.v2'] = JSON.stringify(old);
    expect(loadSave()).toBeNull();
  });

  it('upgrades a pre-PR version-3 save lacking motivator and talent fields without rejecting it', () => {
    const current = newGame(1);
    const prePrSave = JSON.parse(JSON.stringify(current));
    for (const c of prePrSave.characters) {
      delete c.motivator;
      delete c.talents;
      delete c.perceived.talents;
      c.agenda = 'glory';
    }
    store['macrocosm.save.v3'] = JSON.stringify(prePrSave);
    const loaded = loadSave();
    expect(loaded).not.toBeNull();
    expect(loaded!.characters[0]?.motivator).toBe('glory');
    expect(loaded!.characters[0]?.talents.length).toBeGreaterThan(0);
    expect(Array.isArray(loaded!.characters[0]?.perceived.talents)).toBe(true);
  });

  it('rejects corrupted saves with invalid character fields', () => {
    const corrupted = {
      version: 3,
      world: { here: 'camp' },
      characters: [{ load: 'corrupted-non-number' }],
    };
    store['macrocosm.save.v3'] = JSON.stringify(corrupted);
    expect(loadSave()).toBeNull();
  });

  it('loads an old tribal save without a settlement unchanged (#399)', () => {
    const old = JSON.parse(JSON.stringify(newGame(1)));
    delete old.settlement;
    store['macrocosm.save.v3'] = JSON.stringify(old);
    const loaded = loadSave();
    expect(loaded?.era).toBe('tribal');
    expect(loaded?.settlement).toBeUndefined();
  });

  it('round-trips a settled save with its settlement (#399)', () => {
    const settled = newGame(1, { start: 'settling' });
    store['macrocosm.save.v3'] = JSON.stringify(settled);
    const loaded = loadSave();
    expect(loaded?.era).toBe('chiefdom');
    expect(loaded?.settlement).toEqual(settled.settlement);
    expect(loaded?.turn).toBe(settled.turn);
  });

  it('loads a save without standing field and initializes it as an empty array', () => {
    const current = newGame(1);
    const saveWithoutStanding = JSON.parse(JSON.stringify(current));
    delete saveWithoutStanding.standing;
    store['macrocosm.save.v3'] = JSON.stringify(saveWithoutStanding);
    const loaded = loadSave();
    expect(loaded).not.toBeNull();
    expect(loaded!.standing).toEqual([]);
  });
});
