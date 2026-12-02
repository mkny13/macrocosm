// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type GameState, newGame, observe } from '../../src/engine/index.ts';
import { Scene } from '../../src/ui/components/Scene.tsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function pair(): { prev: GameState; next: GameState } {
  const prev = newGame(5);
  prev.resources.population = 12;
  prev.resources.food = 40;
  prev.resources.warriors = 10;
  const next = structuredClone(prev);
  next.turn = prev.turn + 1;
  next.resources.population = 60; // more tents and people
  next.resources.food = 4; // baskets lost
  next.resources.warriors = 10;
  return { prev, next };
}

const count = (sel: string) => document.querySelectorAll(sel).length;

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduce && q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}

describe('season replay in the camp scene', () => {
  it('draws arriving and leaving items with captions in the chief’s words', () => {
    stubMotion(false);
    const { prev, next } = pair();
    const a = observe(prev);
    const b = observe(next);
    expect(b.population.draw).toBeGreaterThan(a.population.draw);
    expect(b.food.draw).toBeLessThan(a.food.draw);
    const { container } = render(
      <Scene state={next} before={a} onSelect={() => {}} selectedId={null} />,
    );
    expect(count('.scene .tent.arriving')).toBeGreaterThan(0);
    expect(count('.scene .store.leaving')).toBeGreaterThan(0);
    const caps = container.querySelector('.replay-captions')?.textContent ?? '';
    expect(caps).toMatch(/more fires/i);
    expect(caps).toMatch(/emptier/i);
    expect(caps).not.toMatch(/\d/);
  });

  it('under reduced motion shows the end state with captions and no animation classes', () => {
    stubMotion(true);
    const { prev, next } = pair();
    const { container } = render(
      <Scene state={next} before={observe(prev)} onSelect={() => {}} selectedId={null} />,
    );
    expect(count('.scene .arriving')).toBe(0);
    expect(count('.scene .leaving')).toBe(0);
    expect(container.querySelector('.replay-captions')?.textContent).toMatch(/more fires/i);
    expect(count('.scene .store')).toBe(Math.min(12, Math.ceil(observe(next).food.draw / 3)));
  });

  it('a tap skips to the end state', () => {
    stubMotion(false);
    const { prev, next } = pair();
    const { container } = render(
      <Scene state={next} before={observe(prev)} onSelect={() => {}} selectedId={null} />,
    );
    expect(count('.scene .leaving')).toBeGreaterThan(0);
    fireEvent.click(container.querySelector('.replay-skip') as Element);
    expect(count('.scene .arriving')).toBe(0);
    expect(count('.scene .leaving')).toBe(0);
  });

  it('ends by itself after a few seconds', () => {
    stubMotion(false);
    vi.useFakeTimers();
    const { prev, next } = pair();
    render(<Scene state={next} before={observe(prev)} onSelect={() => {}} selectedId={null} />);
    expect(count('.scene .leaving')).toBeGreaterThan(0);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(count('.scene .leaving')).toBe(0);
    expect(count('.scene .arriving')).toBe(0);
  });
});
