// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import * as composeMatter from '../../src/llm/composeMatter.ts';
import * as sampleMod from '../../src/llm/sample.ts';
import * as talkMemory from '../../src/llm/talkMemory.ts';
import { loadSave, SAVE_KEY, useGame } from '../../src/ui/store.ts';
import { saveLines, talkKey } from '../../src/ui/talkLog.ts';

function makeMemoryStorage() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => (k in data ? data[k]! : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (i: number) => Object.keys(data)[i] ?? null,
    get length() {
      return Object.keys(data).length;
    },
    data,
  };
}

describe('Correctness scan 2/4: UI store (#428)', () => {
  let storage: ReturnType<typeof makeMemoryStorage>;

  beforeEach(() => {
    storage = makeMemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loadSave returns null on empty, truncated, and non-JSON storage values', () => {
    storage.setItem(SAVE_KEY, '');
    expect(loadSave()).toBeNull();

    storage.setItem(SAVE_KEY, '{"version":3');
    expect(loadSave()).toBeNull();

    storage.setItem(SAVE_KEY, 'not-json');
    expect(loadSave()).toBeNull();
  });

  it.fails('useGame should not let a stale concurrent tab overwrite newer saved progress (#506)', () => {
    vi.spyOn(sampleMod, 'getSample').mockResolvedValue(null);

    const { result: tabA } = renderHook(() => useGame());
    act(() => {
      tabA.current.start(1);
    });
    expect(tabA.current.state?.turn).toBe(0);

    // Tab B opens and loads the same turn-0 save from localStorage.
    const { result: tabB } = renderHook(() => useGame());
    expect(tabB.current.state?.seed).toBe(1);
    expect(tabB.current.state?.turn).toBe(0);

    // Tab A advances to turn 2 and persists turn 2 to localStorage.
    act(() => {
      tabA.current.dispatch({ type: 'endSeason' });
    });
    act(() => {
      tabA.current.dispatch({ type: 'endSeason' });
    });
    expect(tabA.current.state?.turn).toBe(2);
    expect(loadSave()?.turn).toBe(2);

    // Stale Tab B advances to turn 1 and blindly overwrites localStorage.
    act(() => {
      tabB.current.dispatch({ type: 'endSeason' });
    });
    expect(tabB.current.state?.turn).toBe(1);

    // Newer progress (turn 2) should not be overwritten by stale Tab B (turn 1).
    expect(loadSave()?.turn).toBe(2);
  });

  it.fails('useGame should summarize turn-0 talks after quitting a turn-1+ game and starting a new game (#503)', async () => {
    vi.spyOn(sampleMod, 'getSample').mockResolvedValue(null);
    const summarizeSpy = vi.spyOn(talkMemory, 'summarizeTalks');

    const { result } = renderHook(() => useGame());

    // Game 1 reaches turn 1, setting rememberedTurn.current = 1.
    act(() => {
      result.current.start(10);
    });
    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });
    expect(result.current.state?.turn).toBe(1);

    // Quit and start Game 2.
    act(() => {
      result.current.quit();
    });
    act(() => {
      result.current.start(20);
    });
    expect(result.current.state?.turn).toBe(0);

    // Record a turn-0 talk transcript for Game 2, then advance to turn 1.
    const elderId = result.current.state!.characters[0]!.id;
    saveLines(talkKey(20, elderId), [
      { kind: 'them', id: elderId, text: 'We should hunt.', turn: 0 },
    ]);
    summarizeSpy.mockClear();

    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });
    expect(result.current.state?.turn).toBe(1);

    await waitFor(
      () => {
        expect(summarizeSpy).toHaveBeenCalled();
      },
      { timeout: 100 },
    );
  });

  it.fails('useGame should re-request composed matter text when quitting and starting a new game with the same seed (#504)', async () => {
    const fakeSample: sampleMod.Sample = Object.assign(
      vi.fn(async () => ({ text: '[]', truncated: false })),
      {
        json: vi.fn(async () => [] as never),
        limits: vi.fn(async () => ({ maxPromptBytes: 10000 })),
      },
    );
    vi.spyOn(sampleMod, 'getSample').mockResolvedValue(fakeSample);
    const composeSpy = vi.spyOn(composeMatter, 'composeMatters').mockResolvedValue([]);
    vi.spyOn(composeMatter, 'needsText').mockImplementation((s) =>
      s.pending.filter((p) => !p.composedText),
    );

    const { result } = renderHook(() => useGame());

    act(() => {
      result.current.start(42);
    });
    await waitFor(
      () => {
        expect(composeSpy).toHaveBeenCalledTimes(1);
      },
      { timeout: 100 },
    );

    act(() => {
      result.current.quit();
    });
    composeSpy.mockClear();

    act(() => {
      result.current.start(42);
    });
    await waitFor(
      () => {
        expect(composeSpy).toHaveBeenCalledTimes(1);
      },
      { timeout: 100 },
    );
  });
});
