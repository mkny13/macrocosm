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

  it('renders observed quirks and active memories in plain language without raw stats', () => {
    const state = newGame(1);
    const advisor = state.characters[0]!;
    advisor.perceived.quirks = ['proud', 'cautious'];
    advisor.memories = [
      {
        id: 'm1',
        kind: 'praised',
        turn: 0,
        weight: 2,
        summary: 'You spoke of my worth before the council',
      },
      {
        id: 'm2',
        kind: 'rebuked',
        turn: 1,
        weight: 5,
        summary: 'You shamed me before the council',
      },
    ];

    render(<AdvisorSheet state={state} c={advisor} onClose={() => {}} onTreat={() => {}} />);

    // Quirks displayed with labels and hints
    const quirksSection = screen.getByTestId('advisor-quirks');
    expect(quirksSection.textContent).toContain('Proud');
    expect(quirksSection.textContent).toContain('Cautious');

    // Known Memories displayed with plain language summaries without leaking numeric weights
    const memoriesSection = screen.getByTestId('advisor-memories');
    expect(memoriesSection.textContent).toContain('You spoke of my worth before the council');
    expect(memoriesSection.textContent).toContain('You shamed me before the council');
    // Ensure raw weight numbers are not displayed in the memory entry text
    expect(memoriesSection.textContent).not.toContain('weight: 5');
    expect(memoriesSection.textContent).not.toContain('wt: 5');
  });
});
