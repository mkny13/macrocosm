// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

afterEach(() => {
  cleanup();
});

import { newGame } from '../../src/engine/index.ts';
import { GameOver } from '../../src/ui/components/Screens.tsx';

describe('GameOver screen: What really happened list cap (#410)', () => {
  it('caps "What really happened" to the 12 most recent entries by default and toggles with Show all / Show fewer', () => {
    const state = newGame(1);
    state.status = { kind: 'lost', reason: 'Starvation' };
    const delegateId = state.characters[0]!.id;
    state.resolutions = Array.from({ length: 15 }, (_, i) => ({
      turn: i,
      instanceId: `res-${i}`,
      briefingId: 'unknown',
      orderedOptionId: 'a',
      executedOptionId: 'a',
      delegateId,
      misunderstood: false,
      diverted: true,
      outcome: 'success' as const,
      reportedOutcome: 'success' as const,
      lied: false,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    }));

    const { container } = render(<GameOver state={state} onNew={() => {}} onQuit={() => {}} />);

    const items = () => container.querySelectorAll('ul.truth:not(.people):not(.trail) li');
    expect(items()).toHaveLength(12);
    expect(screen.queryByText(/Spring y1,/)).toBeNull();
    expect(screen.queryByText(/Summer y1,/)).toBeNull();
    expect(screen.queryByText(/Autumn y1,/)).toBeNull();
    expect(screen.getByText(/Winter y1,/)).toBeDefined();
    expect(screen.getByText(/Autumn y4,/)).toBeDefined();

    const toggle = screen.getByRole('button', { name: 'Show all (15)' });
    fireEvent.click(toggle);

    expect(items()).toHaveLength(15);
    expect(screen.getByText(/Spring y1,/)).toBeDefined();
    expect(screen.getByText(/Summer y1,/)).toBeDefined();
    expect(screen.getByText(/Autumn y1,/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Show fewer' })).toBeDefined();
  });
});
