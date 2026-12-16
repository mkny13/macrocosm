// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadSave, SAVE_KEY, useGame } from '../../src/ui/store.ts';
import { saveLines, talkKey } from '../../src/ui/talkLog.ts';

describe('useGame concurrent tab & storage sync', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('does not let a stale concurrent tab overwrite newer saved progress', async () => {
    const tabA = renderHook(() => useGame());
    act(() => {
      tabA.result.current.start(1);
    });
    expect(loadSave()?.turn).toBe(0);

    const tabB = renderHook(() => useGame());
    expect(tabB.result.current.state?.seed).toBe(1);
    expect(tabB.result.current.state?.turn).toBe(0);

    act(() => {
      tabA.result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(tabA.result.current.state?.turn).toBe(1));
    act(() => {
      tabA.result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(tabA.result.current.state?.turn).toBe(2));
    expect(loadSave()?.turn).toBe(2);

    // Tab B is still on turn 0; advancing it to turn 1 must not overwrite turn 2 in SAVE_KEY.
    act(() => {
      tabB.result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(tabB.result.current.state?.turn).toBe(1));
    expect(loadSave()?.seed).toBe(1);
    expect(loadSave()?.turn).toBe(2);
  });

  it('does not let a stale tab overwrite a different seed in SAVE_KEY', async () => {
    const tabA = renderHook(() => useGame());
    act(() => {
      tabA.result.current.start(1);
    });

    const tabB = renderHook(() => useGame());
    expect(tabB.result.current.state?.seed).toBe(1);

    act(() => {
      tabA.result.current.start(2);
    });
    expect(loadSave()?.seed).toBe(2);
    expect(loadSave()?.turn).toBe(0);

    act(() => {
      tabB.result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(tabB.result.current.state?.turn).toBe(1));
    expect(loadSave()?.seed).toBe(2);
    expect(loadSave()?.turn).toBe(0);
  });

  it('still writes and clears SAVE_KEY on explicit start() and quit()', async () => {
    const { result } = renderHook(() => useGame());
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();

    act(() => {
      result.current.start(7);
    });
    expect(loadSave()?.seed).toBe(7);

    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(loadSave()?.turn).toBe(1));

    // Explicit start() overwrites even when SAVE_KEY has a higher turn and different seed.
    act(() => {
      result.current.start(8);
    });
    expect(loadSave()?.seed).toBe(8);
    expect(loadSave()?.turn).toBe(0);

    act(() => {
      result.current.quit();
    });
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  });

  it('syncs state on window storage events for SAVE_KEY', async () => {
    const tabA = renderHook(() => useGame());
    act(() => {
      tabA.result.current.start(1);
    });

    const tabB = renderHook(() => useGame());
    expect(tabB.result.current.state?.turn).toBe(0);

    act(() => {
      tabA.result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(loadSave()?.turn).toBe(1));

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }));
    });
    expect(tabB.result.current.state?.turn).toBe(1);

    // Switching to a new seed in Tab A syncs Tab B and resets rememberedTurn.
    act(() => {
      tabA.result.current.start(99);
    });
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }));
    });
    expect(tabB.result.current.state?.seed).toBe(99);
    expect(tabB.result.current.state?.turn).toBe(0);

    const advisorId = tabB.result.current.state!.characters[0]!.id;
    saveLines(talkKey(99, advisorId), [
      { kind: 'you', text: 'Will you guard the spring?', to: [advisorId], turn: 0 },
      { kind: 'them', id: advisorId, text: 'I will guard it, Chief.', turn: 0 },
    ]);
    act(() => {
      tabB.result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() =>
      expect(
        (tabB.result.current.state?.talkMemory ?? []).some(
          (m) => m.advisorId === advisorId && m.turn === 0,
        ),
      ).toBe(true),
    );

    // Quitting in Tab A clears Tab B on storage event.
    act(() => {
      tabA.result.current.quit();
    });
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }));
    });
    expect(tabB.result.current.state).toBeNull();
  });
});
