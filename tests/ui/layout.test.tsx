// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
  it('maps tribal to fire and chiefdom to hall', () => {
    expect(stageOf('tribal')).toBe('fire');
    expect(stageOf('chiefdom')).toBe('hall');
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

describe('Look control', () => {
  function setup(phone: boolean) {
    mockMatchMedia(phone);
    localStorage.setItem('macrocosm.save.v3', JSON.stringify(newGame(42)));
    render(<App />);
  }

  for (const phone of [false, true]) {
    it(`opens the scene full screen under the status bar, closes on Escape (${phone ? 'phone' : 'desktop'})`, () => {
      setup(phone);
      expect(screen.queryByTestId('look-view')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /look/i }));
      const look = screen.getByTestId('look-view');
      expect(look.querySelector('.scene')).not.toBeNull();
      // the status bar is still visible, outside the overlay
      expect(document.querySelector('.status-bar')).not.toBeNull();
      expect(look.contains(document.querySelector('.status-bar'))).toBe(false);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('look-view')).toBeNull();
    });
  }

  it('the Map switch shows the map; Close closes', () => {
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: /look/i }));
    const look = screen.getByTestId('look-view');
    fireEvent.click(within(look).getByRole('tab', { name: /map/i }));
    expect(look.querySelector('.map-of-reports')).not.toBeNull();
    expect(look.querySelector('.scene')).toBeNull();
    fireEvent.click(within(look).getByRole('button', { name: /close/i }));
    expect(screen.queryByTestId('look-view')).toBeNull();
  });

  it('browser back (Android back) closes Look', () => {
    setup(true);
    fireEvent.click(screen.getByRole('button', { name: /look/i }));
    expect(screen.getByTestId('look-view')).toBeTruthy();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });
    expect(screen.queryByTestId('look-view')).toBeNull();
  });

  it('tapping an advisor face closes Look and opens that advisor', () => {
    setup(false);
    fireEvent.click(screen.getByRole('button', { name: /look/i }));
    const look = screen.getByTestId('look-view');
    const face = look.querySelector('.scene [role="button"]') as Element;
    expect(face).not.toBeNull();
    fireEvent.click(face);
    expect(screen.queryByTestId('look-view')).toBeNull();
    // the dossier opens as a council-pane tab, never a modal
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('advisor')).toBeTruthy();
  });

  it('opens Look to the Map when the phone Map tab is active', () => {
    setup(true);
    const nav = screen.getByRole('tablist', { name: /sections/i });
    fireEvent.click(within(nav).getByRole('tab', { name: /map/i }));
    fireEvent.click(screen.getByRole('button', { name: /look/i }));
    const look = screen.getByTestId('look-view');
    expect(look.querySelector('.map-of-reports')).not.toBeNull();
    expect(look.querySelector('.scene')).toBeNull();
  });
});

describe('phone tabs during a season replay (#295)', () => {
  it('brings the camp forward while a replay plays, then the council back', async () => {
    const { FireLayout } = await import('../../src/ui/layout/FireLayout.tsx');
    const state = newGame(42);
    const mk = (replaying: boolean) => (
      <FireLayout
        state={state}
        phone
        view="camp"
        camp={<div>camp</div>}
        map={<div>map</div>}
        council={<div>council</div>}
        replaying={replaying}
      />
    );
    const { rerender } = render(mk(false));
    const selected = () =>
      screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')
        ?.textContent;
    expect(selected()).toMatch(/council/i);
    rerender(mk(true));
    expect(selected()).toMatch(/camp/i);
    rerender(mk(false));
    expect(selected()).toMatch(/council/i);
  });
});
