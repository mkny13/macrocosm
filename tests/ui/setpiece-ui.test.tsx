// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import { triggerSetPiece } from '../../src/engine/setpiece.ts';
import type { Action } from '../../src/engine/types.ts';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';
import { SetPiece } from '../../src/ui/components/SetPiece.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

describe('SetPiece UI component', () => {
  it('renders Step 1 (Quarry & Ground) with counsel and options, dispatching choice', () => {
    const state = newGame(42);
    state.turn = 1; // Late summer
    triggerSetPiece(state, Rng.fromSeed(42));
    expect(state.setPiece).toBeDefined();

    const dispatch = vi.fn();
    render(<SetPiece state={state} dispatch={dispatch} onSelect={() => {}} />);

    // Step 1 title or badge
    expect(screen.getByText(/The Great Hunt/i)).toBeDefined();
    expect(screen.getByText(/Quarry and Ground/i)).toBeDefined();

    // Hunter counsel prompt
    const prompt = screen.getByTestId('setpiece-prompt');
    expect(prompt).toBeDefined();

    // Quarry options rendered
    const quarryButtons = screen.getAllByRole('button', { name: /gazelle|aurochs|small game|ibex/i });
    expect(quarryButtons.length).toBeGreaterThanOrEqual(2);

    // Click an option (e.g., aurochs)
    const aurochsBtn = quarryButtons.find((btn) => /aurochs/i.test(btn.textContent ?? ''));
    expect(aurochsBtn).toBeDefined();
    fireEvent.click(aurochsBtn!);

    // Click confirm / choose quarry
    const confirmBtn = screen.getByRole('button', { name: /choose quarry|commit quarry|set out/i });
    fireEvent.click(confirmBtn);

    expect(dispatch).toHaveBeenCalledWith({
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: 'aurochs',
    });
  });

  it('renders Step 2 (Plan & Role) with tactical plans and role selection', () => {
    let state = newGame(42);
    state.turn = 1;
    triggerSetPiece(state, Rng.fromSeed(42));
    state = reduce(state, { type: 'setPieceChoice', stepIndex: 0, optionId: 'aurochs' });
    expect(state.setPiece?.stepIndex).toBe(1);

    const dispatch = vi.fn();
    render(<SetPiece state={state} dispatch={dispatch} onSelect={() => {}} />);

    expect(screen.getByText(/Plan and Risky Role/i)).toBeDefined();

    // Plan choices (ambush, drive, long chase)
    const planChoices = screen.getAllByRole('button', { name: /ambush|drive|chase/i });
    expect(planChoices.length).toBeGreaterThanOrEqual(2);

    // Role options: chief personally or advisors
    expect(screen.getByRole('button', { name: /lead personally|take point/i })).toBeDefined();

    // Select drive plan
    const driveBtn = planChoices.find((btn) => /drive/i.test(btn.textContent ?? ''));
    expect(driveBtn).toBeDefined();
    fireEvent.click(driveBtn!);

    // Select Chief personally
    const chiefRoleBtn = screen.getByRole('button', { name: /lead personally|take point/i });
    fireEvent.click(chiefRoleBtn);

    // Confirm plan
    const launchBtn = screen.getByRole('button', { name: /launch the hunt|execute plan|commit plan/i });
    fireEvent.click(launchBtn);

    expect(dispatch).toHaveBeenCalledWith({
      type: 'setPieceChoice',
      stepIndex: 1,
      optionId: 'drive',
      roleCharacterId: 'chief',
    });
  });

  it('renders Step 3 (Resolution) with dramatic narrative beats and conclude button', () => {
    let state = newGame(42);
    state.turn = 1;
    triggerSetPiece(state, Rng.fromSeed(42));
    state = reduce(state, { type: 'setPieceChoice', stepIndex: 0, optionId: 'aurochs' });
    state = reduce(state, {
      type: 'setPieceChoice',
      stepIndex: 1,
      optionId: 'drive',
      roleCharacterId: 'chief',
    });
    expect(state.setPiece?.stepIndex).toBe(2);
    expect(state.setPiece?.resolution).toBeDefined();

    const dispatch = vi.fn();
    render(<SetPiece state={state} dispatch={dispatch} onSelect={() => {}} />);

    expect(screen.getByText(/The Spoils and Return/i)).toBeDefined();
    expect(screen.getByTestId('setpiece-resolution')).toBeDefined();

    // Conclude button dismisses set piece
    const concludeBtn = screen.getByRole('button', { name: /conclude hunt|proceed/i });
    fireEvent.click(concludeBtn);

    expect(dispatch).toHaveBeenCalledWith({
      type: 'setPieceChoice',
      stepIndex: 2,
      optionId: 'conclude',
    });
  });

  it('locks EndSeason in CouncilChat while setPiece is active', () => {
    const state = newGame(42);
    state.turn = 1;
    triggerSetPiece(state, Rng.fromSeed(42));
    expect(state.setPiece).toBeDefined();

    const dispatch = vi.fn();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    // End season button should be disabled while set piece is active
    const endSeasonBtn = screen.getByRole('button', { name: /End the season/i });
    expect(endSeasonBtn.hasAttribute('disabled')).toBe(true);

    fireEvent.click(endSeasonBtn);
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'endSeason' });
  });
});
