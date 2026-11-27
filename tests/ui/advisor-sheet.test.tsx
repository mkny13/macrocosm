// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
import { AdvisorSheet } from '../../src/ui/components/AdvisorSheet.tsx';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

describe('AdvisorSheet and CouncilChat with exiled advisors', () => {
  it('renders active office and treatment buttons for a living advisor', () => {
    const state = newGame(1);
    const advisor = state.characters[0]!;
    expect(advisor.alive).toBe(true);

    render(<AdvisorSheet state={state} c={advisor} onClose={() => {}} onTreat={() => {}} />);

    expect(screen.getByText(/Keeper of Lore|Master of the Hunt/i)).toBeDefined();
    expect(screen.queryByText(/In exile/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Praise' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Banish' })).toBeDefined();
  });

  it('renders former office, exiled label, and hides treatment buttons for an exiled advisor', () => {
    let state = newGame(1);
    const advisor = state.characters[0]!;
    state = reduce(state, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'banish',
    });

    const exiled = state.characters.find((c) => c.id === advisor.id)!;
    expect(exiled.alive).toBe(false);

    render(<AdvisorSheet state={state} c={exiled} onClose={() => {}} onTreat={() => {}} />);

    expect(screen.getByText(/Former .* · Exiled/i)).toBeDefined();
    expect(screen.getByText('In exile.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Praise' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Banish' })).toBeNull();
    expect(screen.getByText(new RegExp(`You banish ${exiled.name}`))).toBeDefined();
  });

  it('allows selecting an exiled advisor from court log entry in CouncilChat', () => {
    let state = newGame(1);
    const advisor = state.characters[0]!;
    state = reduce(state, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'banish',
    });

    const onSelect = vi.fn();
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={onSelect} />);

    const avatarBtn = screen.getByRole('button', { name: `Open ${advisor.name}` });
    expect(avatarBtn).toBeDefined();
    fireEvent.click(avatarBtn);
    expect(onSelect).toHaveBeenCalledWith(advisor.id);
  });
});
