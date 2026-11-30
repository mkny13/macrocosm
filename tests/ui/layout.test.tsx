// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import { App } from '../../src/ui/App.tsx';
import { stageOf } from '../../src/ui/layout/stage.ts';

function mockMatchMedia(matches: boolean) {
  window.matchMedia = ((query: string) => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('stageOf', () => {
  it('every era is the fire for now', () => {
    expect(stageOf('tribal')).toBe('fire');
    expect(stageOf('chiefdom')).toBe('fire');
  });
});

describe('phone layout', () => {
  it('shows Camp | Council | Map tabs with a Council badge that drops after an order', () => {
    mockMatchMedia(true);
    const state = newGame(42);
    const waiting = state.pending.filter(
      (p) => !p.candidates && !state.orders.some((o) => o.instanceId === p.instanceId),
    ).length;
    expect(waiting).toBeGreaterThan(0);
    localStorage.setItem('macrocosm.save.v3', JSON.stringify(state));
    render(<App />);

    const nav = screen.getByRole('tablist', { name: /sections/i });
    const tabs = within(nav).getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('data-tab'))).toEqual(['camp', 'council', 'map']);
    const council = within(nav).getByRole('tab', { name: /council/i });
    expect(council.getAttribute('aria-selected')).toBe('true');
    const badge = () => within(council).getByTestId('council-badge');
    expect(badge().textContent).toBe(String(waiting));

    // the top bar no longer carries the Camp/Map toggle on phones
    expect(document.querySelector('.topbar .view-toggle')).toBeNull();

    const card = document.querySelector('[data-matter]') as HTMLElement;
    fireEvent.click(within(card).getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(within(card).getAllByRole('button', { pressed: false })[0]!);
    fireEvent.click(within(card).getByRole('button', { name: /give the order/i }));
    expect(badge().textContent).toBe(String(waiting - 1));
  });
});
