// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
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
  localStorage.setItem('macrocosm.skipIntro', 'true');
  localStorage.setItem('macrocosm.save.v3', JSON.stringify(newGame(42)));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  delete (window as unknown as { claude?: unknown }).claude;
});

describe('advisors open in council-pane tabs (D-046)', () => {
  it('clicking a face opens a tab, not a modal; the camp stays; closing returns to Council', () => {
    render(<App />);
    const face = document.querySelector('.scene [role="button"]') as Element;
    fireEvent.click(face);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.sheet-backdrop')).toBeNull();
    expect(screen.getByTestId('advisor')).toBeTruthy();
    expect(document.querySelector('.scene')).not.toBeNull();
    const tabs = screen.getByRole('tablist', { name: 'Council tabs' });
    expect(within(tabs).getAllByRole('tab').length).toBe(2);
    fireEvent.click(within(tabs).getByRole('button', { name: /^Close .* tab$/ }));
    expect(screen.queryByTestId('advisor')).toBeNull();
    expect(within(tabs).getAllByRole('tab').length).toBe(1);
  });

  it("without a model the channel shows the dossier and that advisor's matter options", () => {
    render(<App />);
    const face = document.querySelector('.scene [role="button"]') as Element;
    fireEvent.click(face);
    const channel = screen.getByTestId('advisor');
    expect(within(channel).getByRole('button', { name: /^Praise · 1 attention$/ })).toBeTruthy();
    expect(within(channel).getByTestId('standing-orders')).toBeTruthy();
    expect(screen.queryByTestId('audience')).toBeNull();
  });

  it('with a model the channel is collapsed and holds the conversation inline', () => {
    (window as unknown as { claude?: unknown }).claude = { use: async () => null };
    render(<App />);
    const face = document.querySelector('.scene [role="button"]') as Element;
    fireEvent.click(face);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('audience')).toBeTruthy();
    expect(screen.queryByTestId('standing-orders')).toBeNull();
  });
});
