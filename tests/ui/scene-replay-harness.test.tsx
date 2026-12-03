// @vitest-environment jsdom
// Regression for #324: under reduced motion the parent clearing `before` via onReplayDone
// must not empty the captions. Scene is rendered inside a harness that mirrors App.

import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, type Observed, observe } from '../../src/engine/index.ts';
import { Scene } from '../../src/ui/components/Scene.tsx';
import { REPLAY_MS } from '../../src/ui/replay.ts';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Harness({ state, initial }: { state: ReturnType<typeof newGame>; initial: Observed }) {
  const [before, setBefore] = useState<Observed | undefined>(initial);
  return (
    <Scene
      state={state}
      before={before}
      onReplayDone={() => setBefore(undefined)}
      onSelect={() => {}}
      selectedId={null}
    />
  );
}

describe('reduced-motion replay with an App-like parent (#324)', () => {
  function setup() {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion'),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const prev = newGame(5);
    prev.resources.population = 12;
    prev.resources.food = 40;
    prev.resources.warriors = 10;
    const next = structuredClone(prev);
    next.turn = prev.turn + 1;
    next.resources.population = 60;
    next.resources.food = 4;
    return render(<Harness state={next} initial={observe(prev)} />).container;
  }
  const caps = (c: HTMLElement) => c.querySelector('.replay-captions')?.textContent;

  it('keeps the captions after the replay time with a parent that clears `before`', () => {
    const container = setup();
    expect(caps(container)).toMatch(/more fires/i);
    act(() => {
      vi.advanceTimersByTime(REPLAY_MS + 500);
    });
    expect(caps(container)).toMatch(/more fires/i);
  });

  it('keeps the captions after a skip tap with a parent that clears `before`', () => {
    const container = setup();
    const skipBtn = container.querySelector('.replay-skip');
    expect(skipBtn).not.toBeNull();
    act(() => {
      fireEvent.click(skipBtn as Element);
    });
    expect(caps(container)).toMatch(/more fires/i);
    act(() => {
      vi.advanceTimersByTime(REPLAY_MS + 500);
    });
    expect(caps(container)).toMatch(/more fires/i);
  });

  it('never calls onReplayDone under reduced motion, on tap or after the replay time', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion'),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const prev = newGame(5);
    prev.resources.population = 12;
    const next = structuredClone(prev);
    next.turn = prev.turn + 1;
    next.resources.population = 60;
    const done = vi.fn();
    const { container } = render(
      <Scene
        state={next}
        before={observe(prev)}
        onReplayDone={done}
        onSelect={() => {}}
        selectedId={null}
      />,
    );
    const skipBtn = container.querySelector('.replay-skip');
    if (skipBtn) fireEvent.click(skipBtn);
    act(() => {
      vi.advanceTimersByTime(20000);
    });
    expect(done).not.toHaveBeenCalled();
    expect(container.querySelector('.replay-captions')?.textContent).toMatch(/more fires/i);
  });
});
