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
});
