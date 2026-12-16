// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameState } from '../../src/engine/types.ts';
import type { TranscriptLine } from '../../src/llm/talkMemory.ts';
import { loadSave, SAVE_KEY, useGame } from '../../src/ui/store.ts';
import { saveLines, talkKey } from '../../src/ui/talkLog.ts';

// useGame() tracks the last summarized turn in `rememberedTurn` so it does not re-summarize the
// same turn. That ref must be reset on `start()` and `quit()`, otherwise a new game started after
// a turn-1+ game skips summarizing its own turn-0 talks (issue #503).
describe('useGame', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  function turn0Talk(advisorId: string): TranscriptLine[] {
    return [
      { kind: 'you', text: 'Will you guard the spring?', to: [advisorId], turn: 0 },
      { kind: 'them', id: advisorId, text: 'I will guard it, Chief.', turn: 0 },
    ];
  }

  function summarized(state: GameState | null, advisorId: string, turn: number): boolean {
    return (state?.talkMemory ?? []).some((m) => m.advisorId === advisorId && m.turn === turn);
  }

  it('summarizes turn-0 talks after quitting a turn-1 game and starting a new game', async () => {
    const { result } = renderHook(() => useGame());

    // Game 1: play to turn 1 so rememberedTurn.current becomes 1.
    act(() => {
      result.current.start(11);
    });
    expect(result.current.state?.turn).toBe(0);
    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(result.current.state?.turn).toBe(1));
    expect(result.current.state?.turn).toBe(1);

    // Quit and start a fresh game on a new seed.
    act(() => {
      result.current.quit();
    });
    expect(result.current.state).toBeNull();

    const newSeed = 42;
    act(() => {
      result.current.start(newSeed);
    });
    const state = result.current.state!;
    const advisorId = state.characters[0]!.id;
    expect(state.turn).toBe(0);

    // Record a turn-0 talk transcript for the new game, then end the season to reach turn 1.
    saveLines(talkKey(newSeed, advisorId), turn0Talk(advisorId));
    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });

    await waitFor(() => expect(summarized(result.current.state, advisorId, 0)).toBe(true));
    expect(summarized(result.current.state, advisorId, 0)).toBe(true);
  });

  it('summarizes turn-0 talks after start without quit', async () => {
    const { result } = renderHook(() => useGame());

    act(() => {
      result.current.start(11);
    });
    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(result.current.state?.turn).toBe(1));

    // Start a new game without quitting; rememberedTurn must still be reset.
    const newSeed = 42;
    act(() => {
      result.current.start(newSeed);
    });
    const state = result.current.state!;
    const advisorId = state.characters[0]!.id;
    expect(state.turn).toBe(0);

    saveLines(talkKey(newSeed, advisorId), turn0Talk(advisorId));
    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });

    await waitFor(() => expect(summarized(result.current.state, advisorId, 0)).toBe(true));
    expect(summarized(result.current.state, advisorId, 0)).toBe(true);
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
    saveLines(talkKey(99, advisorId), turn0Talk(advisorId));
    act(() => {
      tabB.result.current.dispatch({ type: 'endSeason' });
    });
    await waitFor(() => expect(summarized(tabB.result.current.state, advisorId, 0)).toBe(true));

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
