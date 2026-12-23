// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCharacter, newGame, reduce } from '../../src/engine/index.ts';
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

describe('SettlementPanel regent eligibility', () => {
  it('excludes joined clan chiefs and un-officed councillors from Choose regent', () => {
    const state = newGame(43, { start: 'settling' });
    const homeAdvisors = state.characters.filter(
      (c) => c.alive && c.office !== undefined && !c.clanId,
    );
    expect(homeAdvisors.length).toBeGreaterThan(0);

    const clanChief = createCharacter(
      { next: () => 0.5, int: (min: number) => min, pick: <T,>(a: T[]) => a[0]! } as never,
      state,
      undefined,
      {
        name: 'Vorn the Joined',
        traits: { competence: 60, loyalty: 50, honesty: 60, ambition: 50 },
        motivator: 'kin',
        talents: ['warleader'],
        quirks: [],
        memories: [],
        clanId: 'clan_joined_1',
      },
    );
    state.characters.push(clanChief);

    render(<SettlementPanel state={state} dispatch={() => {}} />);

    const select = screen.getByLabelText('Choose regent') as HTMLSelectElement;
    const optionValues = Array.from(select.options).map((o) => o.value);
    const optionLabels = Array.from(select.options).map((o) => o.textContent);

    expect(optionValues).not.toContain(clanChief.id);
    expect(optionLabels.some((l) => l?.includes('Vorn the Joined'))).toBe(false);
    for (const advisor of homeAdvisors) {
      expect(optionValues).toContain(advisor.id);
    }
  });
});
