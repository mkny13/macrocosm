// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
import { SettlementPanel } from '../../src/ui/components/SettlementPanel.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SettlementPanel journey action keys', () => {
  it('renders repeated regent actions without duplicate React keys', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    let state = newGame(42, { start: 'settling' });
    const regent =
      state.characters.find((c) => c.office === 'elder' && c.alive) ??
      state.characters.find((c) => c.alive)!;
    const targetId = Object.keys(state.world.believed).find(
      (id) => id !== state.settlement!.placeId,
    )!;
    state = reduce(state, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetId },
      regentId: regent.id,
    });
    expect(state.journey).not.toBeNull();

    const action = 'The regent repeats the same ambitious maneuver.';
    state = {
      ...state,
      journey: {
        ...state.journey!,
        regentActions: [action, action],
      },
    };

    render(<SettlementPanel state={state} dispatch={() => {}} />);

    const items = within(screen.getByTestId('journey-status')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toBe(action);
    expect(items[1]?.textContent).toBe(action);

    const messages = error.mock.calls.map((args) => args.map(String).join(' '));
    expect(messages.filter((m) => /same key|duplicate key/i.test(m))).toEqual([]);
  });
});
