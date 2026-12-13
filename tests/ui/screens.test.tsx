// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

afterEach(() => {
  cleanup();
});

import { getMotivator } from '../../src/content/motivators.ts';
import { MOTIVATOR_HINT, newGame } from '../../src/engine/index.ts';
import { GameOver, Title } from '../../src/ui/components/Screens.tsx';

describe('Title screen', () => {
  it('does not claim four starting advisors', () => {
    render(<Title onStart={() => {}} />);

    expect(screen.queryByText(/four advisors/i)).toBeNull();
    expect(
      screen.getByText(/Each season your advisors bring you matters to decide\./),
    ).toBeDefined();
  });

  it('sizes only the seed input; clan-count radios keep their natural width (#389)', () => {
    render(<Title onStart={() => {}} />);

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);
    for (const radio of radios) expect(window.getComputedStyle(radio).width).not.toBe('9rem');

    const css = readFileSync(join(process.cwd(), 'src', 'ui', 'components', 'Screens.css'), 'utf8');
    expect(css).not.toMatch(/\.title\s*input\b[^}]*?\bwidth\s*:\s*9rem\b/);
    expect(css).toMatch(/\.title\s*\.seed\s*input\b/);
    expect(css).toMatch(/\.title\s*\.clan-count\s*input\[type="radio"\]/);
    expect(css).toMatch(/\.title\s*\.clan-count\s*input\[type="checkbox"\]/);

    const seed = screen.getByLabelText(/seed/i);
    expect(seed).toBeDefined();
  });
});

describe('GameOver screen', () => {
  it('displays true motivator name and description rather than impression hint', () => {
    const state = newGame(1);
    state.status = { kind: 'lost', reason: 'Starvation' };
    const char = state.characters[0]!;
    char.motivator = 'duty';

    render(<GameOver state={state} onNew={() => {}} onQuit={() => {}} />);

    // Should display the true motivator name and description
    expect(
      screen.getByText(new RegExp(`True motivator:.*${getMotivator('duty').name}`, 'i')),
    ).toBeDefined();
    // Should NOT display the impression hint on game over screen
    expect(screen.queryByText(new RegExp(MOTIVATOR_HINT.duty, 'i'))).toBeNull();
  });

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
