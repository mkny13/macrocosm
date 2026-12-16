// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
import type { Action, GameState } from '../../src/engine/types.ts';
import { COUNCIL_TAB, CouncilPane } from '../../src/ui/components/CouncilPane.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

function renderCouncil(state: GameState, dispatch: (a: Action) => void = () => {}) {
  return render(
    <CouncilPane
      state={state}
      dispatch={dispatch}
      tabs={[]}
      active={COUNCIL_TAB}
      onActivate={() => {}}
      onCloseTab={() => {}}
      onOpen={() => {}}
      onTalk={() => {}}
    />,
  );
}

describe('Customs section in CouncilPane', () => {
  it('shows each path next step in words with no numeric effect values, and dispatches adoptCustom', () => {
    const s = newGame(7);
    const dispatch = vi.fn<(a: Action) => void>();
    renderCouncil(s, dispatch);

    fireEvent.click(screen.getByRole('button', { name: /customs/i }));
    const section = screen.getByTestId('customs-section');

    expect(section.textContent).toContain('Honour the Dead');
    expect(section.textContent).toContain('Blooding the Young');
    expect(section.textContent).toContain('The Open Fire');
    expect(section.textContent).not.toMatch(/\d/);

    const adoptButtons = within(section).getAllByRole('button', { name: /^Adopt/i });
    expect(adoptButtons.length).toBe(3);
    fireEvent.click(adoptButtons[0]!);
    expect(dispatch).toHaveBeenCalledWith({ type: 'adoptCustom', id: 'honour-the-dead' });
  });

  it('lists adopted customs with confirm-gated revoke and advances the path to the next step', () => {
    let s = reduce(newGame(7), { type: 'adoptCustom', id: 'honour-the-dead' });
    s = { ...s, turn: 4, attention: 2 };
    const dispatch = vi.fn<(a: Action) => void>();
    renderCouncil(s, dispatch);

    fireEvent.click(screen.getByRole('button', { name: /customs/i }));
    const section = screen.getByTestId('customs-section');

    const adopted = within(section).getByTestId('customs-adopted');
    expect(adopted.textContent).toContain('Honour the Dead');

    const available = within(section).getByTestId('customs-next');
    expect(available.textContent).toContain("The Ancestors' Share");
    expect(available.textContent).not.toContain('Honour the Dead');
    expect(section.textContent).not.toMatch(/\d/);

    fireEvent.click(within(adopted).getByRole('button', { name: /Revoke/i }));
    expect(dispatch).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toMatch(/anger/i);
    expect(dialog.textContent).not.toMatch(/\d/);

    fireEvent.click(within(dialog).getByRole('button', { name: /Set aside/i }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'revokeCustom', id: 'honour-the-dead' });
  });

  it('disables adoption and shows no misleading prompt when blocked this season', () => {
    const s = reduce(newGame(7), { type: 'adoptCustom', id: 'honour-the-dead' });
    const dispatch = vi.fn<(a: Action) => void>();
    renderCouncil(s, dispatch);

    fireEvent.click(screen.getByRole('button', { name: /customs/i }));
    const section = screen.getByTestId('customs-section');
    const available = within(section).getByTestId('customs-next');

    expect(available.textContent).toMatch(/already adopted.*season/i);
    const adoptButtons = within(available).getAllByRole('button', { name: /^Adopt/i });
    for (const btn of adoptButtons) {
      expect((btn as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(btn);
    }
    expect(dispatch).not.toHaveBeenCalled();
  });
});
