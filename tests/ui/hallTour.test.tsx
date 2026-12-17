// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame, openSettlingMatter, settlingPending } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { App } from '../../src/ui/App.tsx';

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
  mockMatchMedia(false);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('HallLayout and HallTour', () => {
  it('renders HallLayout with status bar, agenda, conversation panel, and End the beat button in chiefdom', () => {
    const state = newGame(42, { start: 'settling' });
    state.pending = newGame(42).pending;
    localStorage.setItem('macrocosm.save.v3', JSON.stringify(state));
    localStorage.setItem('macrocosm.hallTourSeen', 'true');
    render(<App />);
    const closeSummary = screen.queryByRole('button', { name: 'Close' });
    if (closeSummary) fireEvent.click(closeSummary);

    const hall = screen.getByTestId('hall-layout');
    expect(hall).toBeTruthy();
    expect(document.querySelector('.status-bar')).not.toBeNull();
    expect(screen.getByRole('navigation', { name: /agenda/i })).toBeTruthy();
    expect(document.querySelector('.council-pane')).not.toBeNull();
    expect(screen.getByRole('button', { name: /end the beat/i })).toBeTruthy();
  });

  it('shows the tour once on first load of a settled game, can be skipped, and stays dismissed on reload', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /begin at the settling/i }));

    const tour = screen.getByTestId('hall-tour');
    expect(tour).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /skip tour/i }));
    expect(screen.queryByTestId('hall-tour')).toBeNull();
    expect(screen.getByTestId('hall-layout')).toBeTruthy();

    // Reloading the app with the saved game keeps the tour dismissed
    cleanup();
    render(<App />);
    expect(screen.queryByTestId('hall-tour')).toBeNull();
    expect(screen.getByTestId('hall-layout')).toBeTruthy();
  });

  it('shows the era-change narration screen when the era changes from tribal to chiefdom', () => {
    const state = newGame(42);
    state.turn = 16;
    state.resources.population = 75;
    openSettlingMatter(state, Rng.fromSeed(42));
    const p = settlingPending(state)!;
    p.settling!.passed = true;
    localStorage.setItem('macrocosm.save.v3', JSON.stringify(state));
    render(<App />);
    const closeSummary = screen.queryByRole('button', { name: 'Close' });
    if (closeSummary) fireEvent.click(closeSummary);

    expect(screen.queryByTestId('hall-layout')).toBeNull();
    fireEvent.click(screen.getByTestId('settling-settle'));

    const narration = screen.getByTestId('era-narration');
    expect(narration).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /enter the hall/i }));
    expect(screen.queryByTestId('era-narration')).toBeNull();
    expect(screen.getByTestId('hall-layout')).toBeTruthy();
    expect(screen.getByTestId('hall-tour')).toBeTruthy();
  });

  it('drops back to the fire layout if the era collapses to tribal', () => {
    const state = newGame(42, { start: 'settling' });
    state.era = 'tribal';
    localStorage.setItem('macrocosm.save.v3', JSON.stringify(state));
    render(<App />);
    const closeSummary = screen.queryByRole('button', { name: 'Close' });
    if (closeSummary) fireEvent.click(closeSummary);

    expect(screen.queryByTestId('hall-layout')).toBeNull();
  });
});
