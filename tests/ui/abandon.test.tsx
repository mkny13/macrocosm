// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import { App } from '../../src/ui/App.tsx';
import { ConfirmDialog } from '../../src/ui/components/ConfirmDialog.tsx';

const SAVE_KEY = 'macrocosm.save.v3';

describe('ConfirmDialog', () => {
  function setup() {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { container } = render(
      <ConfirmDialog
        title="Sure?"
        body="This cannot be undone."
        confirmLabel="Abandon"
        cancelLabel="Keep ruling"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    return { onConfirm, onCancel, container };
  }
  afterEach(cleanup);

  it('focuses the cancel button and is a modal dialog', () => {
    setup();
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep ruling' }));
    expect(screen.getByRole('button', { name: 'Abandon' }).className).toContain('danger');
  });
  it('Keep ruling cancels', () => {
    const { onConfirm, onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Keep ruling' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('Escape cancels', () => {
    const { onConfirm, onCancel } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('backdrop click cancels', () => {
    const { onConfirm, onCancel, container } = setup();
    fireEvent.click(container.querySelector('.sheet-dismiss') as Element);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('Abandon confirms', () => {
    const { onConfirm, onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Abandon' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('App abandon flow', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(SAVE_KEY, JSON.stringify(newGame(7)));
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  function openDialog() {
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Abandon' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Abandon this campaign' }));
  }

  it('the menu item opens the dialog without clearing the game or save', () => {
    openDialog();
    expect(screen.getByRole('dialog', { name: 'Abandon the campaign?' })).toBeTruthy();
    expect(screen.queryByRole('menuitem')).toBeNull();
    expect(localStorage.getItem(SAVE_KEY)).not.toBeNull();
  });
  it('Keep ruling leaves the game in place', () => {
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Keep ruling' }));
    expect(screen.queryByRole('dialog', { name: 'Abandon the campaign?' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
    expect(localStorage.getItem(SAVE_KEY)).not.toBeNull();
  });
  it('Escape leaves the game in place', () => {
    openDialog();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Abandon the campaign?' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
    expect(localStorage.getItem(SAVE_KEY)).not.toBeNull();
  });
  it('Escape and outside click close the menu', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menuitem')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
  it('only the Abandon confirm quits and clears the save', () => {
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Abandon' }));
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
    expect(localStorage.getItem(SAVE_KEY)).toBeNull();
  });
});
