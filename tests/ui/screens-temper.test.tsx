// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, type Temperament } from '../../src/engine/index.ts';
import { App } from '../../src/ui/App.tsx';
import { GameOver, Title } from '../../src/ui/components/Screens.tsx';
import { SAVE_KEY } from '../../src/ui/store.ts';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const LABEL_FOR: Record<Temperament, string> = {
  gentle: 'Gentle',
  steady: 'Steady',
  relentless: 'Relentless',
  chaos: 'No pattern',
};

describe('Title screen temper of fortune slider (#424)', () => {
  it('defaults to Hidden and passes undefined temperament on Begin', () => {
    const onStart = vi.fn();
    render(<Title onStart={onStart} />);

    const slider = screen.getByRole('slider', { name: /temper of fortune/i }) as HTMLInputElement;
    expect(slider.min).toBe('0');
    expect(slider.max).toBe('4');
    expect(slider.value).toBe('0');
    expect(slider.getAttribute('aria-valuetext')).toBe('Hidden');

    for (const label of ['Hidden', 'Gentle', 'Steady', 'Relentless', 'No pattern']) {
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    }

    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    expect(onStart).toHaveBeenCalledWith(undefined, 'random', undefined);
  });

  it.each([
    ['1', 'Gentle', 'gentle'],
    ['2', 'Steady', 'steady'],
    ['3', 'Relentless', 'relentless'],
    ['4', 'No pattern', 'chaos'],
  ] as const)('stop %s (%s) passes %s temperament to onStart', (stop, label, expected) => {
    const onStart = vi.fn();
    render(<Title onStart={onStart} />);

    const slider = screen.getByRole('slider', { name: /temper of fortune/i });
    fireEvent.change(slider, { target: { value: stop } });
    expect(slider.getAttribute('aria-valuetext')).toBe(label);

    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    expect(onStart).toHaveBeenCalledWith(undefined, 'random', expected);
  });
});

describe('GameOver screen temper of fortune line (#424)', () => {
  it('names a drawn temperament and marks it as drawn without leaking tension', () => {
    const state = newGame(7);
    state.status = { kind: 'lost', reason: 'Starvation' };
    state.temper = { ...state.temper!, tension: 73, phase: 'peak', since: 4 };

    render(<GameOver state={state} onNew={() => {}} onQuit={() => {}} />);

    const line = screen.getByTestId('temperament');
    const expectedLabel = LABEL_FOR[state.temper.temperament];
    expect(line.textContent).toContain(expectedLabel);
    expect(line.textContent).toMatch(/drawn/i);
    expect(screen.queryByText(/73/)).toBeNull();
  });

  it('names a chosen chaos temperament as No pattern (chosen)', () => {
    const state = newGame(7, { temperament: 'chaos' });
    state.status = { kind: 'lost', reason: 'Starvation' };

    render(<GameOver state={state} onNew={() => {}} onQuit={() => {}} />);

    const line = screen.getByTestId('temperament');
    expect(line.textContent).toContain('No pattern');
    expect(line.textContent).toMatch(/chosen/i);
  });
});

describe('App wires temper slider to newGame (#424)', () => {
  it('passes chosen temperament from Title slider into the new GameState', () => {
    localStorage.clear();
    render(<App />);

    const slider = screen.getByRole('slider', { name: /temper of fortune/i });
    fireEvent.change(slider, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));

    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
    expect(saved?.temper?.temperament).toBe('relentless');
    expect(saved?.temper?.chosen).toBe(true);
  });
});
