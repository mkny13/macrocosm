// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, startWar, WAR_SETPIECE_ID } from '../../src/engine/index.ts';
import type { Action } from '../../src/engine/types.ts';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';

afterEach(() => {
  cleanup();
});

describe('EndSeason set-piece cross-link (generic set pieces)', () => {
  it('links the locked End Season note and agenda chip to the active War Party', () => {
    const calls: HTMLElement[] = [];
    window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      calls.push(this);
    };
    const state = newGame(42);
    const clanId = Object.keys(state.clans.truth)[0]!;
    if (!state.clans.met.includes(clanId)) state.clans.met.push(clanId);
    state.resources.warriors = 50;
    expect(startWar(state, clanId, 'raid', 'chief')).toBe(true);
    expect(state.setPiece?.defId).toBe(WAR_SETPIECE_ID);

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    const endButton = screen.getByRole('button', { name: 'End the season' }) as HTMLButtonElement;
    expect(endButton.disabled).toBe(true);

    const link = screen.getByTestId('end-season-setpiece-link');
    expect(link.textContent).toBe('Resolve it');
    const warn = link.closest('p.warn');
    expect(warn).not.toBeNull();
    expect(warn!.textContent).toContain(
      'The War Party requires your command. Resolve it before the season can end.',
    );
    expect(warn!.textContent).not.toContain('The Great Hunt');

    calls.length = 0;
    fireEvent.click(link);
    expect(calls.length).toBe(1);
    expect(calls[0]!.hasAttribute('data-setpiece-wrap')).toBe(true);

    const chip = screen.getByTestId('agenda-setpiece');
    expect(chip.textContent).toContain('The War Party');
    expect(dispatch).not.toHaveBeenCalled();
  });
});
