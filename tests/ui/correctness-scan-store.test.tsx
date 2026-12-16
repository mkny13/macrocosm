// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composeMatters } from '../../src/llm/composeMatter.ts';
import type { Sample } from '../../src/llm/sample.ts';
import { writeThreadMatters } from '../../src/llm/threadMatter.ts';
import { useGame } from '../../src/ui/store.ts';

// useGame() tracks `${seed}:${instanceId}` in `asked` so each matter's scene/thread text is
// requested once per game. Neither `start()` nor `quit()` cleared it, so quitting and starting a
// new game on a reused seed left the previous game's entries in place and skipped composing the
// new game's turn-0 matters (issue #504).
vi.mock('../../src/llm/sample.ts', () => ({
  getSample: vi.fn(() => Promise.resolve({} as Sample)),
}));

vi.mock('../../src/llm/composeMatter.ts', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    composeMatters: vi.fn(() => Promise.resolve([] as never[])),
  };
});

vi.mock('../../src/llm/threadMatter.ts', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    writeThreadMatters: vi.fn(() => Promise.resolve([] as never[])),
  };
});

describe('useGame', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should re-request composed matter text when quitting and starting a new game with the same seed', async () => {
    const { result } = renderHook(() => useGame());

    // Game 1 on seed 42: turn-0 matters are composed, so their text is requested once.
    act(() => {
      result.current.start(42);
    });
    expect(result.current.state?.seed).toBe(42);
    await waitFor(() => expect(composeMatters).toHaveBeenCalledTimes(1));
    expect(writeThreadMatters).toHaveBeenCalledTimes(1);

    // Quit sets the game aside.
    act(() => {
      result.current.quit();
    });
    expect(result.current.state).toBeNull();

    // Game 2 on the same seed: turn-0 matters must be asked for again.
    act(() => {
      result.current.start(42);
    });
    expect(result.current.state?.seed).toBe(42);
    await waitFor(() => expect(composeMatters).toHaveBeenCalledTimes(2));
    expect(writeThreadMatters).toHaveBeenCalledTimes(2);
  });
});
