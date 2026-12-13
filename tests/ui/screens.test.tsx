// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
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
});
