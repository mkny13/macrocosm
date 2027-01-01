// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCharacter,
  eligibleRegents,
  type GameState,
  newGame,
  reduce,
} from '../../src/engine/index.ts';
import { SettlementPanel, settlementView } from '../../src/ui/components/SettlementPanel.tsx';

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

function settledWithCrisis(seed = 42): GameState {
  const state = newGame(seed, { start: 'settling' });
  const plotter = state.characters.find((c) => c.alive)!;
  state.pending.push({
    briefingId: 'coup-crisis',
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    crisis: { plotterId: plotter.id, plotIds: [], loyalIds: [] },
  });
  return state;
}

function settledWithSuccession(seed = 43): GameState {
  const state = newGame(seed, { start: 'settling' });
  state.pending.push({
    briefingId: 'succession',
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    succession: {
      deadName: 'The Old Chief',
      cause: 'age',
      candidates: [{ name: 'Heir One' }],
    },
  });
  return state;
}

describe('SettlementPanel during a pending crisis/succession', () => {
  it('settlementView reports canEmbark false while a crisis is pending', () => {
    const view = settlementView(settledWithCrisis());
    expect(view).not.toBeNull();
    expect(view!.crisisPending).toBe(true);
    expect(view!.canEmbark).toBe(false);
  });

  it('settlementView reports canEmbark false while a succession is pending', () => {
    const view = settlementView(settledWithSuccession());
    expect(view).not.toBeNull();
    expect(view!.crisisPending).toBe(true);
    expect(view!.canEmbark).toBe(false);
  });

  it('renders a disabled Embark button and a crisis-unavailable notice', () => {
    render(<SettlementPanel state={settledWithCrisis()} dispatch={() => {}} />);

    const embark = screen.getByRole('button', { name: /Embark/ }) as HTMLButtonElement;
    expect(embark.disabled).toBe(true);

    const notice = screen.getByText(/Journeys are halted while a crisis stands/);
    expect(notice).toBeDefined();
  });

  it('keeps canEmbark true when nothing is pending', () => {
    const state = newGame(44, { start: 'settling' });
    const view = settlementView(state);
    expect(view).not.toBeNull();
    expect(view!.crisisPending).toBe(false);
    expect(view!.canEmbark).toBe(true);
  });
});

describe('SettlementPanel elders veto state', () => {
  it('marks only the vetoed build as disabled and shows refusal until next turn', () => {
    const state = newGame(45, { start: 'settling' });
    state.polity = 'elders';
    state.believed.food = 200;
    state.resources.food = 200;
    state.settlement!.vetoedBuilds = { granary: state.turn };

    const view = settlementView(state)!;
    expect(view.availableBuilds.find((b) => b.kind === 'granary')?.vetoed).toBe(true);
    expect(view.availableBuilds.find((b) => b.kind === 'shrine')?.vetoed).toBe(false);
    expect(view.abandonVetoed).toBe(false);

    render(<SettlementPanel state={state} dispatch={() => {}} />);

    const granaryBtn = screen.getByRole('button', { name: /Granary/i }) as HTMLButtonElement;
    const shrineBtn = screen.getByRole('button', { name: /Shrine/i }) as HTMLButtonElement;
    const abandonBtn = screen.getByRole('button', {
      name: /Abandon settlement/i,
    }) as HTMLButtonElement;

    expect(granaryBtn.disabled).toBe(true);
    expect(shrineBtn.disabled).toBe(false);
    expect(abandonBtn.disabled).toBe(false);
    expect(screen.getByText(/Council of Elders vetoed/i)).toBeDefined();

    cleanup();

    // Next turn clears the veto UI state
    const nextTurnState: GameState = { ...state, turn: state.turn + 1 };
    const nextView = settlementView(nextTurnState)!;
    expect(nextView.availableBuilds.find((b) => b.kind === 'granary')?.vetoed).toBe(false);

    render(<SettlementPanel state={nextTurnState} dispatch={() => {}} />);
    const nextGranaryBtn = screen.getByRole('button', { name: /Granary/i }) as HTMLButtonElement;
    expect(nextGranaryBtn.disabled).toBe(false);
    expect(screen.queryByText(/Council of Elders vetoed/i)).toBeNull();
  });

  it('disables Abandon settlement and shows refusal when vetoedAbandonTurn matches current turn', () => {
    const state = newGame(46, { start: 'settling' });
    state.polity = 'elders';
    state.settlement!.vetoedAbandonTurn = state.turn;

    const view = settlementView(state)!;
    expect(view.abandonVetoed).toBe(true);

    render(<SettlementPanel state={state} dispatch={() => {}} />);

    const abandonBtn = screen.getByRole('button', {
      name: /Abandon settlement/i,
    }) as HTMLButtonElement;
    expect(abandonBtn.disabled).toBe(true);
    expect(screen.getByText(/Council of Elders vetoed abandoning/i)).toBeDefined();

    cleanup();

    const nextTurnState: GameState = { ...state, turn: state.turn + 1 };
    const nextView = settlementView(nextTurnState)!;
    expect(nextView.abandonVetoed).toBe(false);

    render(<SettlementPanel state={nextTurnState} dispatch={() => {}} />);
    const nextAbandonBtn = screen.getByRole('button', {
      name: /Abandon settlement/i,
    }) as HTMLButtonElement;
    expect(nextAbandonBtn.disabled).toBe(false);
    expect(screen.queryByText(/Council of Elders vetoed abandoning/i)).toBeNull();
  });

  it('disables Abandon and shows refusal after a veto during a journey', () => {
    const start = newGame(2, { start: 'settling' });
    start.polity = 'elders';
    start.believed.food = 200;
    start.resources.food = 200;
    for (const c of start.characters) c.traits.loyalty = 20;

    const away = reduce(start, {
      type: 'startJourney',
      target: settlementView(start)!.journeyTargets[0]!.target,
      regentId: eligibleRegents(start)[0]!.id,
    });
    expect(away.journey).toBeDefined();
    const vetoed = reduce(away, { type: 'abandonSettlement' });
    expect(vetoed.journey).toBeDefined();
    expect(vetoed.settlement!.vetoedAbandonTurn).toBe(vetoed.turn);

    render(<SettlementPanel state={vetoed} dispatch={() => {}} />);

    const abandonBtn = screen.getByRole('button', {
      name: /Abandon settlement/i,
    }) as HTMLButtonElement;
    expect(abandonBtn.disabled).toBe(true);
    expect(screen.getByText(/Council of Elders vetoed abandoning/i)).toBeDefined();
  });
});
