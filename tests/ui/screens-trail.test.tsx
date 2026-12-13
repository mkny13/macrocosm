// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { COUP_LOSS_MARKER, newGame } from '../../src/engine/index.ts';
import { GameOver } from '../../src/ui/components/Screens.tsx';

afterEach(() => {
  cleanup();
});

describe('GameOver hindsight trail ordering', () => {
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
