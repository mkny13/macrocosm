// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sample } from '../../src/llm/sample.ts';
import { useGame } from '../../src/ui/store.ts';

vi.mock('../../src/llm/sample.ts', () => ({
  getSample: vi.fn(),
}));

vi.mock('../../src/llm/composeMatter.ts', async (importActual) => {
  const actual = await importActual<typeof import('../../src/llm/composeMatter.ts')>();
  return { ...actual, composeMatters: vi.fn().mockResolvedValue([]) };
});

vi.mock('../../src/llm/threadMatter.ts', async (importActual) => {
  const actual = await importActual<typeof import('../../src/llm/threadMatter.ts')>();
  return { ...actual, writeThreadMatters: vi.fn().mockResolvedValue([]) };
});

import { composeMatters } from '../../src/llm/composeMatter.ts';
import { getSample } from '../../src/llm/sample.ts';
import { writeThreadMatters } from '../../src/llm/threadMatter.ts';

const composeMattersMock = composeMatters as unknown as ReturnType<typeof vi.fn>;
const writeThreadMattersMock = writeThreadMatters as unknown as ReturnType<typeof vi.fn>;

const sample: Sample = Object.assign(
  vi.fn(async () => ({ text: '{}', truncated: false })),
  { json: vi.fn(), limits: vi.fn() },
);

describe('useGame', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(getSample).mockResolvedValue(sample);
    composeMattersMock.mockClear();
    writeThreadMattersMock.mockClear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('re-requests composed matter text when quitting and starting a new game with the same seed', async () => {
    const { result } = renderHook(() => useGame());
    expect(result.current.state).toBeNull();

    // Game 1: start seed 42, turn-0 matters are composed.
    act(() => {
      result.current.start(42);
    });
    expect(result.current.state?.seed).toBe(42);
    await waitFor(() => expect(composeMattersMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(writeThreadMattersMock).toHaveBeenCalledTimes(1));

    // Quit drops the game; the `asked` ref must be cleared so a reused seed re-composes.
    act(() => {
      result.current.quit();
    });
    expect(result.current.state).toBeNull();

    // Game 2: same seed 42 again, turn-0 matters must be composed once more.
    act(() => {
      result.current.start(42);
    });
    expect(result.current.state?.seed).toBe(42);
    await waitFor(() => expect(composeMattersMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(writeThreadMattersMock).toHaveBeenCalledTimes(2));
  });
});
