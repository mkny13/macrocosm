// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, openSettlingMatter, settlingPending } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { SettlingMatter } from '../../src/ui/components/SettlingMatter.tsx';

afterEach(cleanup);

describe('SettlingMatter', () => {
  it('renders stances, vote result, and Settle/Drop when passed', () => {
    const s = newGame(1);
    s.turn = 16;
    s.resources.population = 75;
    openSettlingMatter(s, Rng.fromSeed(1));
    const p = settlingPending(s)!;
    p.settling!.passed = true;

    const dispatch = vi.fn();
    render(<SettlingMatter state={s} p={p} dispatch={dispatch} />);

    expect(screen.getByTestId('settling-stances')).toBeTruthy();
    expect(screen.getByTestId('settling-voices')).toBeTruthy();
    expect(screen.getByTestId('settling-settle')).toBeTruthy();
    expect(screen.getByTestId('settling-drop')).toBeTruthy();
    expect(screen.queryByTestId('settling-force')).toBeNull();

    fireEvent.click(screen.getByTestId('settling-settle'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'answerSettling',
      instanceId: p.instanceId,
      choice: 'settle',
    });
  });

  it('renders Force/Drop when the vote fails', () => {
    const s = newGame(2);
    s.turn = 16;
    s.resources.population = 75;
    openSettlingMatter(s, Rng.fromSeed(2));
    const p = settlingPending(s)!;
    p.settling!.passed = false;

    const dispatch = vi.fn();
    render(<SettlingMatter state={s} p={p} dispatch={dispatch} />);

    expect(screen.getByTestId('settling-force')).toBeTruthy();
    expect(screen.getByTestId('settling-drop')).toBeTruthy();
    expect(screen.queryByTestId('settling-settle')).toBeNull();

    fireEvent.click(screen.getByTestId('settling-force'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'answerSettling',
      instanceId: p.instanceId,
      choice: 'force',
    });
  });
});
