// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame, officeTitle, reduce } from '../../src/engine/index.ts';
import { AdvisorChannel } from '../../src/ui/components/AdvisorChannel.tsx';
import { AdvisorSheet } from '../../src/ui/components/AdvisorSheet.tsx';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

describe('AdvisorSheet and CouncilChat with exiled advisors', () => {
  it('renders active office and treatment buttons for a living advisor', () => {
    const state = newGame(1);
    const advisor = state.characters[0]!;
    expect(advisor.alive).toBe(true);

    render(<AdvisorSheet state={state} c={advisor} onClose={() => {}} onTreat={() => {}} />);

    expect(screen.getByText(/Keeper of Lore|Master of the Hunt/i)).toBeDefined();
    expect(screen.queryByText(/In exile/i)).toBeNull();
    expect(screen.getByRole('button', { name: /^Praise/ })).toBeDefined();
    expect(screen.getByRole('button', { name: /^Banish/ })).toBeDefined();
  });

  it('renders former office, exiled label, and hides treatment buttons for an exiled advisor', () => {
    let state = newGame(1);
    const advisor = state.characters[0]!;
    state = reduce(state, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'banish',
    });

    const exiled = state.characters.find((c) => c.id === advisor.id)!;
    expect(exiled.alive).toBe(false);

    render(<AdvisorSheet state={state} c={exiled} onClose={() => {}} onTreat={() => {}} />);

    expect(screen.getByText(/Former .* · Exiled/i)).toBeDefined();
    expect(screen.getByText('In exile.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Praise/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Banish/ })).toBeNull();
    expect(screen.getByText(new RegExp(`You banish ${exiled.name}`))).toBeDefined();
  });

  it('allows selecting an exiled advisor from court log entry in CouncilChat', () => {
    let state = newGame(1);
    const advisor = state.characters[0]!;
    state = reduce(state, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'banish',
    });

    const onSelect = vi.fn();
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={onSelect} />);

    const avatarBtn = screen.getByRole('button', { name: `Open ${advisor.name}` });
    expect(avatarBtn).toBeDefined();
    fireEvent.click(avatarBtn);
    expect(onSelect).toHaveBeenCalledWith(advisor.id);
  });

  it('renders observed quirks and active memories in plain language without raw stats', () => {
    const state = newGame(1);
    const advisor = state.characters[0]!;
    advisor.perceived.quirks = ['proud', 'cautious'];
    advisor.memories = [
      {
        id: 'm1',
        kind: 'praised',
        turn: 0,
        weight: 2,
        summary: 'You spoke of my worth before the council',
      },
      {
        id: 'm2',
        kind: 'rebuked',
        turn: 1,
        weight: 5,
        summary: 'You shamed me before the council',
      },
    ];

    render(<AdvisorSheet state={state} c={advisor} onClose={() => {}} onTreat={() => {}} />);

    // Quirks displayed with labels and hints
    const quirksSection = screen.getByTestId('advisor-quirks');
    expect(quirksSection.textContent).toContain('Proud');
    expect(quirksSection.textContent).toContain('Cautious');

    // Known Memories displayed with plain language summaries without leaking numeric weights
    const memoriesSection = screen.getByTestId('advisor-memories');
    expect(memoriesSection.textContent).toContain('You spoke of my worth before the council');
    expect(memoriesSection.textContent).toContain('You shamed me before the council');
    // Ensure raw weight numbers are not displayed in the memory entry text
    expect(memoriesSection.textContent).not.toContain('weight: 5');
    expect(memoriesSection.textContent).not.toContain('wt: 5');
  });
});

describe('AdvisorSheet standing orders', () => {
  it('lists active standing orders with label, since season/year, and target, and revokes them', () => {
    const state = newGame(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    state.standing = [
      {
        id: 'so1',
        directiveId: 'ration-stores',
        holderId: elder.id,
        since: 0,
      },
      {
        id: 'so2',
        directiveId: 'watch-advisor',
        holderId: elder.id,
        since: 0,
        target: hunter.id,
      },
    ];

    const dispatch = vi.fn();
    render(
      <AdvisorSheet
        state={state}
        c={elder}
        onClose={() => {}}
        onTreat={() => {}}
        dispatch={dispatch}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Standing orders' })).toBeDefined();
    expect(screen.getByText('Ration the stores')).toBeDefined();
    expect(screen.getByText('Watch a named advisor')).toBeDefined();
    expect(screen.getByText(new RegExp(hunter.name))).toBeDefined();
    expect(screen.getAllByText(/Since Spring y1/i).length).toBe(2);

    const revokeButtons = screen.getAllByRole('button', { name: /Revoke/i });
    expect(revokeButtons.length).toBe(2);
    fireEvent.click(revokeButtons[0]!);
    expect(dispatch).toHaveBeenCalledWith({ type: 'revokeStanding', id: 'so1' });
  });

  it('issues a standing order without target from the give standing order control', () => {
    const state = newGame(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const dispatch = vi.fn();

    render(
      <AdvisorSheet
        state={state}
        c={elder}
        onClose={() => {}}
        onTreat={() => {}}
        dispatch={dispatch}
      />,
    );

    const select = screen.getByLabelText(/Give a standing order/i);
    expect(select).toBeDefined();

    fireEvent.change(select, { target: { value: 'ration-stores' } });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'issueStanding',
      holderId: elder.id,
      directiveId: 'ration-stores',
      target: undefined,
    });
  });

  it('opens target picker for directives needing target and dispatches issueStanding with chosen target', () => {
    const state = newGame(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    const dispatch = vi.fn();

    render(
      <AdvisorSheet
        state={state}
        c={elder}
        onClose={() => {}}
        onTreat={() => {}}
        dispatch={dispatch}
      />,
    );

    const select = screen.getByLabelText(/Give a standing order/i);
    fireEvent.change(select, { target: { value: 'watch-advisor' } });

    // Target picker should now be open
    const targetPicker = screen.getByTestId('target-picker');
    expect(targetPicker).toBeDefined();
    expect(screen.getByRole('button', { name: hunter.name })).toBeDefined();
    // Cannot pick self
    expect(screen.queryByRole('button', { name: elder.name })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: hunter.name }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'issueStanding',
      holderId: elder.id,
      directiveId: 'watch-advisor',
      target: hunter.id,
    });
  });

  it('disables duplicate directives and enforces 2-per-holder cap', () => {
    let state = newGame(1);
    const elder = state.characters.find((c) => c.office === 'elder')!;
    state.standing = [
      {
        id: 'so1',
        directiveId: 'ration-stores',
        holderId: elder.id,
        since: 0,
      },
    ];

    const { rerender } = render(
      <AdvisorSheet
        state={state}
        c={elder}
        onClose={() => {}}
        onTreat={() => {}}
        dispatch={() => {}}
      />,
    );

    const select = screen.getByLabelText(/Give a standing order/i) as HTMLSelectElement;
    expect(select.disabled).toBe(false);
    const rationOption = screen.getByRole('option', {
      name: /Ration the stores/i,
    }) as HTMLOptionElement;
    expect(rationOption.disabled).toBe(true);

    // Now add a 2nd order to reach cap
    state = structuredClone(state);
    state.standing!.push({
      id: 'so2',
      directiveId: 'watch-advisor',
      holderId: elder.id,
      since: 0,
    });

    rerender(
      <AdvisorSheet
        state={state}
        c={elder}
        onClose={() => {}}
        onTreat={() => {}}
        dispatch={() => {}}
      />,
    );

    expect(screen.getByText(/maximum 2 standing orders|at capacity/i)).toBeDefined();
  });

  it('formats standing orders, memories, and dossier entries with Sowing/Harvest in chiefdom era', () => {
    const state = newGame(1, { start: 'settling' });
    const elder = state.characters.find((c) => c.office === 'priest')!;
    const since = state.settlement!.sinceTurn; // turn 16 -> Sowing y5
    state.standing = [
      { id: 'so-settled', directiveId: 'ration-stores', holderId: elder.id, since },
      { id: 'so-pre', directiveId: 'watch-advisor', holderId: elder.id, since: 5 },
    ];
    elder.memories = [
      {
        id: 'm-settled',
        turn: since + 1,
        kind: 'praised',
        summary: 'Honored after settling',
        weight: 2,
      },
      { id: 'm-pre', turn: 0, kind: 'rebuked', summary: 'Rebuked on the road', weight: -2 },
    ];
    state.log.push({
      turn: since + 2,
      kind: 'report',
      text: 'Led the terrace survey',
      characterId: elder.id,
    });

    render(<AdvisorSheet state={state} c={elder} onClose={() => {}} onTreat={() => {}} />);

    expect(screen.getByText('Since Sowing y5')).toBeDefined();
    expect(screen.getByText('Since Summer y2')).toBeDefined();
    expect(screen.getByText('Harvest y5')).toBeDefined();
    expect(screen.getByText('Spring y1')).toBeDefined();
    expect(screen.getByText('Sowing y6')).toBeDefined();
  });
});

describe('AdvisorSheet and AdvisorChannel with a departed heir who became reigning chief', () => {
  it('labels a departed heir who is now state.leaderName as chief rather than exiled in AdvisorSheet', () => {
    const state = newGame(1);
    const heir = state.characters[0]!;
    heir.alive = false;
    state.leaderName = heir.name;
    const expectedOffice = `Former ${officeTitle(heir.office)} · Chief`;

    render(<AdvisorSheet state={state} c={heir} onClose={() => {}} onTreat={() => {}} />);

    expect(screen.getByRole('dialog', { name: `${heir.name}, ${expectedOffice}` })).toBeDefined();
    expect(screen.getByText(expectedOffice)).toBeDefined();
    expect(screen.getByText('Reigning chief.')).toBeDefined();
    expect(screen.getByText('The chief does not hold standing orders.')).toBeDefined();
    expect(screen.queryByText(/Exiled/i)).toBeNull();
    expect(screen.queryByText('In exile.')).toBeNull();
  });

  it('labels a departed heir who is now state.leaderName as chief rather than exiled in AdvisorChannel', () => {
    const state = newGame(1);
    const heir = state.characters[0]!;
    heir.alive = false;
    state.leaderName = heir.name;
    const expectedOffice = `Former ${officeTitle(heir.office)} · Chief`;

    render(<AdvisorChannel state={state} c={heir} dispatch={() => {}} onClose={() => {}} />);

    const channel = screen.getByTestId('advisor');
    expect(channel.getAttribute('aria-label')).toBe(`${heir.name}, ${expectedOffice}`);
    expect(
      screen.getAllByText(new RegExp(`Former ${officeTitle(heir.office)} · Chief`)).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Reigning chief.')).toBeDefined();
    expect(screen.getByText('The chief does not hold standing orders.')).toBeDefined();
    expect(screen.queryByText(/Exiled/i)).toBeNull();
    expect(screen.queryByText('In exile.')).toBeNull();
  });

  it('still labels a banished advisor as exiled in AdvisorChannel', () => {
    let state = newGame(1);
    const advisor = state.characters[0]!;
    state = reduce(state, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'banish',
    });
    const exiled = state.characters.find((c) => c.id === advisor.id)!;
    const expectedOffice = `Former ${officeTitle(exiled.office)} · Exiled`;

    render(<AdvisorChannel state={state} c={exiled} dispatch={() => {}} onClose={() => {}} />);

    const channel = screen.getByTestId('advisor');
    expect(channel.getAttribute('aria-label')).toBe(`${exiled.name}, ${expectedOffice}`);
    expect(screen.getByText('In exile.')).toBeDefined();
    expect(screen.getByText('Exiled advisors cannot hold orders.')).toBeDefined();
  });
});
