// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { describeChiefHealth, newGame, successionPending } from '../../src/engine/index.ts';
import type { Action, GameState } from '../../src/engine/types.ts';
import { GameOver } from '../../src/ui/components/Screens.tsx';
import { StatusBar } from '../../src/ui/components/StatusBar.tsx';
import { SuccessionMatter } from '../../src/ui/components/SuccessionMatter.tsx';

afterEach(() => cleanup());

function dead(): GameState {
  const s = newGame(3);
  const [a, b] = s.characters.filter((c) => c.alive);
  s.pending.push({
    briefingId: 'succession',
    instanceId: 'b900',
    turn: s.turn,
    succession: {
      deadName: 'Old Orran',
      cause: 'age',
      candidates: [
        { name: 'Varek', backerId: a!.id },
        { name: 'Sella', backerId: b!.id },
        { name: 'Tamsin' },
      ],
    },
  });
  return s;
}

describe('succession card', () => {
  it('lists candidates and backers, stands aside, and dispatches answerSuccession', () => {
    const s = dead();
    const seen: Action[] = [];
    const p = successionPending(s)!;
    render(<SuccessionMatter state={s} p={p} dispatch={(a) => seen.push(a)} />);
    const [a, b] = s.characters.filter((c) => c.alive);
    expect(screen.getAllByText(/Old Orran/)).toBeTruthy();
    expect(screen.getAllByText(/Varek/)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(a!.name)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(new RegExp(b!.name)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Speak for Sella'));
    expect(seen.at(-1)).toEqual({ type: 'answerSuccession', instanceId: 'b900', speakFor: 1 });
    fireEvent.click(screen.getByText('Stand aside'));
    expect(seen.at(-1)).toEqual({ type: 'answerSuccession', instanceId: 'b900', speakFor: null });
  });
});

describe('chief in the status bar', () => {
  it('shows age and a health word, never the number', () => {
    const s = newGame(3);
    s.chief = { age: 41, health: 30, reignStart: 0 };
    const { container } = render(<StatusBar state={s} />);
    expect(container.textContent).toContain('age 41');
    expect(container.textContent).toContain('ailing');
    expect(container.textContent).not.toMatch(/\b30\b/);
  });
  it('shows nothing for a save without a chief', () => {
    const s = newGame(3);
    delete s.chief;
    const { container } = render(<StatusBar state={s} />);
    expect(container.textContent).not.toContain('age ');
  });
  it('bands health', () => {
    expect([80, 75, 74, 50, 49, 25, 24, 0].map(describeChiefHealth)).toEqual([
      'hale',
      'hale',
      'tiring',
      'tiring',
      'ailing',
      'ailing',
      'failing',
      'failing',
    ]);
  });
});

describe('line of rulers', () => {
  it('lists every reign on the game-over screen', () => {
    const s = newGame(3);
    s.reigns = [
      { name: 'Old Orran', from: 0, to: 12, cause: 'age' },
      { name: 'Varek', from: 12 },
    ];
    s.status = { kind: 'lost', reason: 'The band scattered.' };
    render(<GameOver state={s} onNew={() => {}} onQuit={() => {}} />);
    expect(screen.getByTestId('line-of-rulers').textContent).toContain('Old Orran');
    expect(screen.getByTestId('line-of-rulers').textContent).toContain('Varek');
  });
});
