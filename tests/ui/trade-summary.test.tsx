// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/game.ts';
import { SeasonSummary } from '../../src/ui/components/SeasonSummary.tsx';

afterEach(cleanup);

describe('season summary lists a trading meet result', () => {
  it('shows a trade-flagged report from last season', () => {
    const s = newGame(5);
    s.turn = 3;
    s.log.push({
      turn: 2,
      kind: 'report',
      text: 'You traded with the Heron: a rite for knowledge.',
      trade: true,
    });
    render(<SeasonSummary state={s} onDismiss={() => {}} />);
    expect(screen.getByText(/You traded with the Heron/)).toBeTruthy();
  });
});
