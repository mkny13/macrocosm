// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

afterEach(() => {
  cleanup();
});

import { getMotivator } from '../../src/content/motivators.ts';
import { COUP_LOSS_MARKER, MOTIVATOR_HINT, newGame } from '../../src/engine/index.ts';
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

  it('displays plotter-tied clues before unattributed winter-count gaps and labels generic gaps as unexplained', () => {
    const state = newGame(1);
    const plotter = state.characters[0]!;
    state.status = { kind: 'lost', reason: `${COUP_LOSS_MARKER} ${plotter.name} took your seat.` };
    state.log.push({
      turn: 3,
      kind: 'census',
      text: 'The winter count differs from what you were told: food -14, population -1.',
    });
    state.log.push({
      turn: 8,
      kind: 'whisper',
      text: `${plotter.name} met with captains in secret.`,
      characterId: plotter.id,
    });
    state.log.push({
      turn: 9,
      kind: 'coup',
      text: `${plotter.name} brought armed men to the hall.`,
      characterId: plotter.id,
    });

    render(<GameOver state={state} onNew={() => {}} onQuit={() => {}} />);

    const trail = screen.getByTestId('hindsight-trail');
    const items = [...trail.querySelectorAll('li')].map((li) => li.textContent ?? '');
    expect(items).toHaveLength(3);
    expect(items[0]).toContain('met with captains in secret');
    expect(items[0]).not.toMatch(/unexplained/i);
    expect(items[1]).toContain('brought armed men');
    expect(items[1]).not.toMatch(/unexplained/i);
    expect(items[2]).toContain('differs from what you were told');
    expect(items[2]).toMatch(/unexplained/i);
  });
});
