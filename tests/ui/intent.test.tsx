// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
import type { Action } from '../../src/engine/types.ts';
import { MatterCard } from '../../src/ui/components/MatterCard.tsx';

afterEach(() => cleanup());

describe('MatterCard intent chips (#417)', () => {
  it('toggles and clears Why? chips, dispatches order with/without intent, and shows why on standing bubble', () => {
    const s = newGame(7);
    const p = s.pending[0]!;
    const actions: Action[] = [];

    const { rerender } = render(
      <MatterCard
        state={s}
        instanceId={p.instanceId}
        dispatch={(a) => actions.push(a)}
        onSelect={() => {}}
      />,
    );

    const chips = screen.getByTestId('intent-chips');
    const feedChip = within(chips).getByRole('button', { name: 'feed the band' });
    expect(feedChip.getAttribute('aria-pressed')).toBe('false');

    // Toggle on
    fireEvent.click(feedChip);
    expect(feedChip.getAttribute('aria-pressed')).toBe('true');

    // Toggle off
    fireEvent.click(feedChip);
    expect(feedChip.getAttribute('aria-pressed')).toBe('false');

    // Select an option and dispatch without intent
    const choices = document.querySelectorAll('.choices button.choice');
    fireEvent.click(choices[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Give the order' }));
    expect(actions.at(-1)).toMatchObject({
      type: 'order',
      order: { instanceId: p.instanceId },
    });
    expect((actions.at(-1) as Extract<Action, { type: 'order' }>).order.intent).toBeUndefined();

    // Now select an intent and dispatch
    const nextState = reduce(s, actions.at(-1)!);
    rerender(
      <MatterCard
        state={nextState}
        instanceId={p.instanceId}
        dispatch={(a) => actions.push(a)}
        onSelect={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const chips2 = screen.getByTestId('intent-chips');
    fireEvent.click(within(chips2).getByRole('button', { name: 'keep the peace' }));
    fireEvent.click(screen.getByRole('button', { name: 'Give the order' }));
    expect((actions.at(-1) as Extract<Action, { type: 'order' }>).order.intent).toBe('keep-peace');

    // Standing-order bubble displays the why
    const orderedState = reduce(nextState, actions.at(-1)!);
    rerender(
      <MatterCard
        state={orderedState}
        instanceId={p.instanceId}
        dispatch={(a) => actions.push(a)}
        onSelect={() => {}}
      />,
    );
    expect(document.querySelector('.bubble.you')?.textContent).toContain('— why: keep the peace');
  });
});
