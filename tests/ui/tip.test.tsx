// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import { StatusBar } from '../../src/ui/components/StatusBar.tsx';

afterEach(() => {
  cleanup();
});

function getChipButton(container: HTMLElement, label: string) {
  const els = within(container).getAllByText(label);
  for (const el of els) {
    const btn = el.closest('button');
    if (btn) return btn;
  }
  throw new Error(`No button found containing text: ${label}`);
}

describe('Tip tooltips on HUD chips', () => {
  it('renders camp HUD chips without title attributes', () => {
    const state = newGame(42);
    const { container } = render(<StatusBar state={state} />);

    // Chips are visible with their labels
    expect(getChipButton(container, String(state.believed.population))).toBeDefined();
    expect(getChipButton(container, String(state.believed.warriors))).toBeDefined();
    expect(getChipButton(container, String(state.believed.food))).toBeDefined();
    expect(getChipButton(container, String(state.believed.cohesion))).toBeDefined();
    expect(getChipButton(container, String(state.believed.knowledge))).toBeDefined();

    // No redundant title attributes remain
    expect(screen.queryByTitle('People, as reported')).toBeNull();
    expect(screen.queryByTitle('Warriors, as reported')).toBeNull();
    expect(screen.queryByTitle('Food, as reported')).toBeNull();
    expect(screen.queryByTitle('Cohesion, as reported')).toBeNull();
    expect(screen.queryByTitle('Lore')).toBeNull();
  });

  it('shows tooltip on focus containing "Food" and "As reported"', () => {
    const state = newGame(42);
    const { container } = render(<StatusBar state={state} />);

    const foodChip = getChipButton(container, String(state.believed.food));
    expect(foodChip).toBeDefined();

    fireEvent.focus(foodChip);

    // Tooltip should appear with Food and attribution
    expect(screen.getByText(/Food/)).toBeDefined();
    expect(screen.getByText(/As reported/)).toBeDefined();
  });

  it('hides tooltip on Escape', () => {
    const state = newGame(42);
    const { container } = render(<StatusBar state={state} />);

    const foodChip = getChipButton(container, String(state.believed.food));
    fireEvent.focus(foodChip);
    expect(screen.getByText(/Food/)).toBeDefined();

    fireEvent.keyDown(foodChip, { key: 'Escape' });
    expect(screen.queryByText(/Food/)).toBeNull();
  });

  it('toggles tooltip on click', () => {
    const state = newGame(42);
    const { container } = render(<StatusBar state={state} />);

    const peopleChip = getChipButton(container, String(state.believed.population));
    expect(peopleChip).toBeDefined();

    // First click opens
    fireEvent.click(peopleChip);
    expect(screen.getByText(/People/)).toBeDefined();

    // Second click closes
    fireEvent.click(peopleChip);
    expect(screen.queryByText(/People/)).toBeNull();
  });

  it('shows attention tooltip when attention chip is focused', () => {
    const state = newGame(42);
    render(<StatusBar state={state} phone />);

    // Attention is rendered inside a Tip on phone
    const attentionContainer = screen.getByText(/Attention left:/);
    expect(attentionContainer).toBeDefined();

    const attentionButton = attentionContainer.closest('button');
    expect(attentionButton).toBeDefined();

    fireEvent.focus(attentionButton as HTMLElement);
    expect(screen.getByText(/Attention:/)).toBeDefined();
    expect(screen.getByText(/praise, reward, rebuke, banish/)).toBeDefined();
  });
});
