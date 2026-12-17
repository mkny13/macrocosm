// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sample } from '../../src/llm/sample.ts';
import { readTalks } from '../../src/ui/feedback/capture.ts';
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

describe('readTalks', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('readTalks skips a corrupt talk key instead of aborting and dropping remaining valid keys', () => {
    localStorage.setItem('macrocosm.talk.42.c1', '{not-json');
    localStorage.setItem(
      'macrocosm.talk.42.c2',
      JSON.stringify([{ kind: 'them', id: 'c2', turn: 0, text: 'We hold.' }]),
    );
    const talks = readTalks(localStorage, 42);
    expect(talks.c2).toEqual([{ kind: 'them', id: 'c2', turn: 0, text: 'We hold.' }]);
    expect(talks.c1).toBeUndefined();
  });
});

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

  it.fails('in-flight summarizeTalks from a quit game does not leak talkMemory into a new game with the same seed (#542)', async () => {
    const resolvers: ((v: Sample | null) => void)[] = [];
    vi.mocked(getSample).mockImplementation(
      () =>
        new Promise<Sample | null>((r) => {
          resolvers.push(r);
        }),
    );

    const { result } = renderHook(() => useGame());
    act(() => {
      result.current.start(42);
    });

    // Save a turn-0 talk transcript for seed 42 before ending the season.
    const advisorId = result.current.state!.characters.find((c) => c.alive)!.id;
    localStorage.setItem(
      `macrocosm.talk.42.${advisorId}`,
      JSON.stringify([{ kind: 'them', id: advisorId, turn: 0, text: 'Hold the ridge.' }]),
    );

    // End season -> turn becomes 1, triggering summarizeTalks (awaiting getSample).
    act(() => {
      result.current.dispatch({ type: 'endSeason' });
    });
    expect(result.current.state?.turn).toBe(1);

    // Quit and immediately start a fresh game with the same seed 42 while getSample is still in flight.
    act(() => {
      result.current.quit();
    });
    act(() => {
      result.current.start(42);
    });
    expect(result.current.state?.turn).toBe(0);
    expect(result.current.state?.talkMemory).toBeUndefined();

    // Resolve all pending getSample() promises (including Game 1's summarizeTalks).
    await act(async () => {
      for (const r of resolvers) r(null);
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(result.current.state?.talkMemory).toBeUndefined();
  });
});
