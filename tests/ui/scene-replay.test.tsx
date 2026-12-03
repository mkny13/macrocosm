// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type GameState, newGame, type Observed, observe } from '../../src/engine/index.ts';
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

/** Mirrors App: owns `before` and clears it when the scene says the replay is done. */
function Harness({ state, initial }: { state: GameState; initial: Observed }) {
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

  it('under reduced motion the captions survive an App-like onReplayDone that clears `before`', () => {
    stubMotion(true);
    const { prev, next } = pair();
    const { container } = render(<Harness state={next} initial={observe(prev)} />);
    expect(container.querySelector('.replay-captions')?.textContent).toMatch(/more fires/i);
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

describe('parties away and coming home (#295)', () => {
  function awayPair() {
    const { prev, next } = pair();
    prev.resources.warriors = 24;
    next.resources.warriors = 10; // the raid cost spears
    const hm = prev.characters.find((c) => c.alive)!;
    prev.pending.push({ briefingId: 'rival-raid-plan', instanceId: 'rr1', turn: prev.turn });
    prev.orders.push({ instanceId: 'rr1', optionId: 'strike', delegateId: hm.id });
    return { prev, next };
  }

  it('draws a party with the leader leaving the camp while the order stands', () => {
    stubMotion(true);
    const { prev } = awayPair();
    render(<Scene state={prev} onSelect={() => {}} selectedId={null} />);
    expect(count('.scene .away-party')).toBe(1);
    expect(count('.scene .away-party .away-leader')).toBe(1);
  });

  it('replay brings them home with fewer figures when the warriors band dropped, no numbers', () => {
    stubMotion(false);
    const { prev, next } = awayPair();
    const noLoss = { ...awayPair() };
    noLoss.next.resources.warriors = noLoss.prev.resources.warriors;
    const a = observe(prev);
    const { container, unmount } = render(
      <Scene state={next} before={a} onSelect={() => {}} selectedId={null} />,
    );
    const home = count('.scene .returning .away-figure');
    const gone = count('.scene .returning .away-gone');
    expect(gone).toBeGreaterThan(0);
    expect(container.querySelector('.replay-captions')?.textContent ?? '').not.toMatch(/\d/);
    unmount();
    render(
      <Scene
        state={noLoss.next}
        before={observe(noLoss.prev)}
        onSelect={() => {}}
        selectedId={null}
      />,
    );
    expect(count('.scene .returning .away-gone')).toBe(0);
    expect(count('.scene .returning .away-figure')).toBeGreaterThan(home);
  });
});

describe('returning parties, review fixes (#295)', () => {
  function raid() {
    const { prev, next } = pair();
    const hm = prev.characters.find((c) => c.alive)!;
    prev.pending.push({ briefingId: 'rival-raid-plan', instanceId: 'rr1', turn: prev.turn });
    prev.orders.push({ instanceId: 'rr1', optionId: 'strike', delegateId: hm.id });
    return { prev, next };
  }

  it('shows empty places for a one-band drop even when the drawn spears round the same', () => {
    stubMotion(false);
    const { prev, next } = raid();
    prev.resources.warriors = 10;
    next.resources.warriors = 8;
    const a = observe(prev);
    const b = observe(next);
    expect(b.warriors.band).toBeLessThan(a.warriors.band);
    render(<Scene state={next} before={a} onSelect={() => {}} selectedId={null} />);
    expect(count('.scene .returning .away-gone')).toBeGreaterThan(0);
  });

  it('under reduced motion the returning party still shows, with no animation', () => {
    stubMotion(true);
    const { prev, next } = raid();
    prev.resources.warriors = 24;
    next.resources.warriors = 10;
    render(<Scene state={next} before={observe(prev)} onSelect={() => {}} selectedId={null} />);
    expect(count('.scene .returning .away-figure')).toBeGreaterThan(0);
    expect(count('.scene .returning .away-gone')).toBeGreaterThan(0);
  });

  it('a real hunt turned by endSeason brings the hunters home, with no digits in the scene text', async () => {
    stubMotion(false);
    const { reduce } = await import('../../src/engine/game.ts');
    const { triggerSetPiece } = await import('../../src/engine/setpiece.ts');
    const { Rng } = await import('../../src/engine/rng.ts');
    let s = structuredClone(newGame(42));
    s.turn = 1;
    s.resources.population = 80;
    triggerSetPiece(s, Rng.fromSeed(42));
    for (const [stepIndex, optionId] of [
      [0, 'aurochs'],
      [1, 'ambush'],
      [2, 'conclude'],
    ] as const)
      s = reduce(s, { type: 'setPieceChoice', stepIndex, optionId });
    const before = observe(s);
    expect(before.away.map((p) => p.kind)).toEqual(['hunt']);
    const after = reduce(s, { type: 'endSeason' });
    const { container } = render(
      <Scene state={after} before={before} onSelect={() => {}} selectedId={null} />,
    );
    expect(count('.scene .returning')).toBe(1);
    expect(count('.scene .returning .away-figure') + count('.scene .returning .away-gone')).toBe(4);
    const text = [
      container.querySelector('.replay-captions')?.textContent ?? '',
      ...[...container.querySelectorAll('.away-party title')].map((t) => t.textContent ?? ''),
    ].join(' ');
    expect(text).not.toMatch(/\d/);
  });
});
