// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
import type { Action, GameState } from '../../src/engine/types.ts';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';

// Ventures (#155): the council panel shows who holds each one, never its true progress.

afterEach(() => cleanup());

function withVenture(progress: number): GameState {
  const s = reduce(newGame(7), {
    type: 'startVenture',
    title: 'Find the river people',
    goal: 'Meet them and learn if they trade.',
    holderId: newGame(7).characters[0]!.id,
  });
  return { ...s, ventures: [{ ...s.ventures![0]!, progress }] };
}

describe('Ventures in the council panel', () => {
  it('lists an active venture with its holder and never its progress number', () => {
    const s = withVenture(37);
    render(<CouncilChat state={s} dispatch={() => {}} onSelect={() => {}} />);
    const box = screen.getByTestId('ventures');
    expect(box.textContent).toContain('Find the river people');
    expect(box.textContent).toContain(s.characters[0]!.name);
    expect(box.textContent).not.toContain('37');
  });

  it('calls a venture off only after a second tap', () => {
    const s = withVenture(10);
    const dispatch = vi.fn<(a: Action) => void>();
    render(<CouncilChat state={s} dispatch={dispatch} onSelect={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Call it off' }));
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, call it off' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'dropVenture', id: s.ventures![0]!.id });
  });

  it('shows nothing when there are no ventures', () => {
    render(<CouncilChat state={newGame(7)} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.queryByTestId('ventures')).toBeNull();
  });

  it('formats venture start turn with Sowing/Harvest in chiefdom era', () => {
    let s = newGame(7, { start: 'settling' });
    const since = s.settlement!.sinceTurn; // turn 16 -> Sowing of year 5
    s = reduce(s, {
      type: 'startVenture',
      title: 'Clear the river terraces',
      goal: 'Prepare fields before the rains.',
      holderId: s.characters[0]!.id,
    });
    s = {
      ...s,
      ventures: [
        ...s.ventures!,
        {
          id: 'v-pre',
          title: 'Old road oath',
          goal: 'Remember the crossing.',
          holderId: s.characters[0]!.id,
          since: 5,
          progress: 20,
          status: 'active',
        },
      ],
    };
    render(<CouncilChat state={s} dispatch={() => {}} onSelect={() => {}} />);
    const box = screen.getByTestId('ventures');
    expect(box.textContent).toContain(`since Sowing of year 5`);
    expect(box.textContent).toContain(`since Summer of year 2`);
    expect(since).toBe(16);
  });
});
