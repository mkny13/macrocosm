// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import { ErrorBoundary } from '../../src/ui/components/ErrorBoundary.tsx';
import { clearErrors, recentErrors } from '../../src/ui/feedback/errors.ts';
import { SAVE_KEY } from '../../src/ui/store.ts';

function Bomb(): ReactNode {
  throw new Error('boom');
}

describe('ErrorBoundary (#560)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearErrors();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    clearErrors();
    vi.restoreAllMocks();
  });

  it('shows a fallback message and reload button when a child throws, keeping the save in storage', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const savedRaw = JSON.stringify(newGame(5, { start: 'settling' }));
    localStorage.setItem(SAVE_KEY, savedRaw);
    const onReload = vi.fn();

    render(
      <ErrorBoundary onReload={onReload}>
        <Bomb />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(localStorage.getItem(SAVE_KEY)).toBe(savedRaw);
    expect(recentErrors().some((e) => e.message.includes('boom'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
