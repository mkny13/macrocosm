// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  clanName,
  court,
  crisisPending,
  newGame,
  openParley,
  reduce,
  triggerSetPiece,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Action } from '../../src/engine/types.ts';
import { AdvisorSheet } from '../../src/ui/components/AdvisorSheet.tsx';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';
import { ICONS } from '../../src/ui/icons.generated.ts';

afterEach(() => {
  cleanup();
});

describe('CouncilChat appointment UI', () => {
  it('renders candidates with backer and impressions, concealing numeric traits, and dispatches appoint', () => {
    let state = newGame(42);
    // Banish huntmaster to open office and create pending appointment
    const hm = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
    state = reduce(state, { type: 'treat', characterId: hm.id, treatment: 'banish' });

    const appoint = state.pending.find((p) => p.office === 'huntmaster')!;
    expect(appoint).toBeDefined();
    expect(appoint.candidates).toBeDefined();
    const cand = appoint.candidates![0]!;

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    // Renders appointment section and candidate names
    expect(screen.getByTestId('appointment-choices')).toBeDefined();
    expect(screen.getByText(cand.name)).toBeDefined();

    // Renders backer info
    expect(screen.getByText(new RegExp(`Backed by ${cand.backer.name}`, 'i'))).toBeDefined();

    // Renders 1-2 word impression descriptors
    for (const imp of cand.impressions) {
      expect(screen.getByText(new RegExp(imp, 'i'))).toBeDefined();
    }

    // Never reveals numeric stats
    expect(screen.queryByText(new RegExp(`Competence: ${cand.traits.competence}`, 'i'))).toBeNull();
    expect(screen.queryByText(new RegExp(`Loyalty: ${cand.traits.loyalty}`, 'i'))).toBeNull();
    expect(screen.queryByText(new RegExp(`Ambition: ${cand.traits.ambition}`, 'i'))).toBeNull();
    expect(screen.queryByText(new RegExp(`Honesty: ${cand.traits.honesty}`, 'i'))).toBeNull();

    // Click candidate and appoint button
    const candButton = screen.getByText(cand.name).closest('button')!;
    fireEvent.click(candButton);

    const appointButton = screen.getByRole('button', { name: /Appoint to office/i });
    expect(appointButton).toBeDefined();
    expect(appointButton.hasAttribute('disabled')).toBe(false);
    fireEvent.click(appointButton);

    expect(dispatch).toHaveBeenCalledWith({
      type: 'appoint',
      instanceId: appoint.instanceId,
      candidateId: cand.id,
    });
  });

  it('warns that office stays vacant and displays "Leave vacant. End the season." when only an appointment is pending', () => {
    let state = newGame(42);
    // Banish huntmaster to create pending appointment
    const hm = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
    state = reduce(state, { type: 'treat', characterId: hm.id, treatment: 'banish' });

    // Mark all non-appointment matters as ordered
    for (const p of state.pending) {
      if (!p.candidates) {
        state.orders.push({
          instanceId: p.instanceId,
          optionId: 'opt-1',
          delegateId: state.characters[0]!.id,
        });
      }
    }

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    // Initially secondary "End the season" button without end-season testid
    const initialButton = screen.getByRole('button', { name: /^End the season$/i });
    expect(initialButton.className).toContain('secondary');
    expect(screen.queryByTestId('end-season')).toBeNull();

    // Click to prompt confirmation
    fireEvent.click(initialButton);

    // Warning states office will stay vacant, does NOT claim advisors will decide or gain standing
    expect(
      screen.getByText(/1 appointment remains unmade; the office will stay vacant\./i),
    ).toBeDefined();
    expect(screen.queryByText(/advisors will act on their own/i)).toBeNull();
    expect(screen.queryByText(/gain standing/i)).toBeNull();

    // Confirm button is "Leave vacant. End the season." and has end-season testid
    const confirmButton = screen.getByRole('button', {
      name: /^Leave vacant\. End the season\.$/i,
    });
    expect(confirmButton).toBeDefined();
    expect(screen.getByTestId('end-season')).toBe(confirmButton);

    // Clicking confirmation dispatches endSeason
    fireEvent.click(confirmButton);
    expect(dispatch).toHaveBeenCalledWith({ type: 'endSeason' });
  });

  it('distinguishes unanswered matters from vacant offices when both are pending', () => {
    let state = newGame(42);
    // Banish huntmaster to create pending appointment
    const hm = state.characters.find((c) => c.office === 'huntmaster' && c.alive)!;
    state = reduce(state, { type: 'treat', characterId: hm.id, treatment: 'banish' });

    // Leave 1 non-appointment matter unanswered, order any extras
    const nonAppointments = state.pending.filter((p) => !p.candidates);
    expect(nonAppointments.length).toBeGreaterThanOrEqual(1);
    for (const p of nonAppointments.slice(1)) {
      state.orders.push({
        instanceId: p.instanceId,
        optionId: 'opt-1',
        delegateId: state.characters[0]!.id,
      });
    }

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    const initialButton = screen.getByRole('button', { name: /^End the season$/i });
    fireEvent.click(initialButton);

    // Warning text distinguishes both counts
    expect(
      screen.getByText(
        /1 matter still await your word\. Your advisors will act on their own, and gain standing for it\. 1 appointment remains unmade; the office will stay vacant\./i,
      ),
    ).toBeDefined();

    // Confirmation button displays "Let them decide. End the season." because unanswered matters exist
    const confirmButton = screen.getByRole('button', {
      name: /^Let them decide\. End the season\.$/i,
    });
    expect(confirmButton).toBeDefined();
    expect(screen.getByTestId('end-season')).toBe(confirmButton);

    fireEvent.click(confirmButton);
    expect(dispatch).toHaveBeenCalledWith({ type: 'endSeason' });
  });

  it('allows immediate end season when all matters and appointments are resolved', () => {
    const state = newGame(42);
    // Order all pending matters
    for (const p of state.pending) {
      state.orders.push({
        instanceId: p.instanceId,
        optionId: 'opt-1',
        delegateId: state.characters[0]!.id,
      });
    }

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    // Button is primary with end-season testid immediately, no confirmation needed
    const endButton = screen.getByRole('button', { name: /^End the season$/i });
    expect(endButton.className).toContain('primary');
    expect(screen.getByTestId('end-season')).toBe(endButton);

    fireEvent.click(endButton);
    expect(dispatch).toHaveBeenCalledWith({ type: 'endSeason' });
    expect(screen.queryByText(/matter.*await your word/i)).toBeNull();
    expect(screen.queryByText(/appointment.*unmade/i)).toBeNull();
  });
});

describe('CouncilChat scrolling behavior', () => {
  it('scrolls set-piece into view with { block: "start" } when active, and updates on step changes', () => {
    const scrollCalls: Array<{ element: HTMLElement; options?: ScrollIntoViewOptions }> = [];
    window.HTMLElement.prototype.scrollIntoView = function (
      this: HTMLElement,
      options?: ScrollIntoViewOptions,
    ) {
      scrollCalls.push({ element: this, options });
    };

    let state = newGame(42);
    state.turn = 1;
    triggerSetPiece(state, Rng.fromSeed(42));
    expect(state.setPiece).toBeDefined();

    const dispatch = vi.fn<(action: Action) => void>();
    const { rerender } = render(
      <CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />,
    );

    const setPieceEl = screen.getByTestId('setpiece');
    expect(scrollCalls.length).toBeGreaterThanOrEqual(1);
    const lastCall = scrollCalls[scrollCalls.length - 1]!;
    expect(lastCall.element).toBe(setPieceEl);
    expect(lastCall.options).toEqual({ block: 'start' });

    // Advancing the stepIndex should trigger scrolling to set-piece again
    state = reduce(state, { type: 'setPieceChoice', stepIndex: 0, optionId: 'aurochs' });
    expect(state.setPiece?.stepIndex).toBe(1);

    scrollCalls.length = 0;
    rerender(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    expect(scrollCalls.length).toBeGreaterThanOrEqual(1);
    const stepCall = scrollCalls[scrollCalls.length - 1]!;
    expect(stepCall.element).toBe(screen.getByTestId('setpiece'));
    expect(stepCall.options).toEqual({ block: 'start' });
  });

  it('scrolls to feed end with { block: "end" } when setPiece is undefined', () => {
    const scrollCalls: Array<{ element: HTMLElement; options?: ScrollIntoViewOptions }> = [];
    window.HTMLElement.prototype.scrollIntoView = function (
      this: HTMLElement,
      options?: ScrollIntoViewOptions,
    ) {
      scrollCalls.push({ element: this, options });
    };

    const state = newGame(42);
    expect(state.setPiece).toBeUndefined();

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    expect(scrollCalls.length).toBeGreaterThanOrEqual(1);
    const lastCall = scrollCalls[scrollCalls.length - 1]!;
    expect(lastCall.element).toBe(screen.getByTestId('chat-feed-end'));
    expect(lastCall.options).toEqual({ block: 'end' });
    expect(screen.queryByTestId('setpiece')).toBeNull();
  });
});

describe('conversation as the default when a model is present (D-044)', () => {
  const claudeStub = { use: async () => null };
  const withClaude = () => {
    (window as unknown as { claude?: unknown }).claude = claudeStub;
  };
  afterEach(() => {
    delete (window as unknown as { claude?: unknown }).claude;
  });
  const firstMatter = (state: ReturnType<typeof newGame>) =>
    state.pending.find((p) => !p.candidates)!;

  it('with window.claude, a matter leads with Speak to, and options sit behind a plain order', () => {
    withClaude();
    const state = newGame(42);
    const onTalk = vi.fn();
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} onTalk={onTalk} />);
    const speak = screen.getAllByRole('button', { name: /^Speak to /i });
    expect(speak.length).toBeGreaterThan(0);
    expect(screen.queryByText('Your decision')).toBeNull();
    fireEvent.click(speak[0]!);
    expect(onTalk).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByRole('button', { name: /Give a plain order instead/i })[0]!);
    expect(screen.getAllByText('Your decision').length).toBeGreaterThan(0);
  });

  it('without window.claude, no talk control and options render as before', () => {
    const state = newGame(42);
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.queryByRole('button', { name: /^Speak to /i })).toBeNull();
    expect(screen.queryByRole('button', { name: /plain order instead/i })).toBeNull();
    expect(screen.getAllByText('Your decision').length).toBeGreaterThan(0);
  });

  it('a matter already ordered (e.g. in an audience) shows the order, not a decision', () => {
    withClaude();
    let state = newGame(42);
    const p = firstMatter(state);
    const { rerender } = render(
      <CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />,
    );
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!;
    const delegate = state.characters.find((c) => c.alive)!;
    state = reduce(state, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: opt.id, delegateId: delegate.id },
    });
    rerender(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.getAllByText(new RegExp(`${delegate.name} will see to it`)).length).toBe(1);
  });

  it('the dossier leads with Speak with when a model is present, and not otherwise', () => {
    const state = newGame(1);
    const c = state.characters[0]!;
    const { unmount } = render(
      <AdvisorSheet state={state} c={c} onClose={() => {}} onTreat={() => {}} onTalk={() => {}} />,
    );
    expect(screen.queryByRole('button', { name: /^Speak with /i })).toBeNull();
    unmount();
    withClaude();
    const onTalk = vi.fn();
    render(
      <AdvisorSheet state={state} c={c} onClose={() => {}} onTreat={() => {}} onTalk={onTalk} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Speak with /i }));
    expect(onTalk).toHaveBeenCalledWith(c.id);
    expect(screen.getByRole('button', { name: /^Banish/ })).toBeDefined();
  });
});

describe('council agenda and folded history (#163)', () => {
  const chips = () => screen.queryAllByTestId('agenda-chip');

  it('pins one chip per unanswered matter, and ordering one marks it done and drops the count', () => {
    let state = newGame(42);
    const open = state.pending.filter((p) => !p.candidates);
    expect(open.length).toBeGreaterThanOrEqual(2);
    state.pending = open.slice(0, 2);
    const { rerender } = render(
      <CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />,
    );
    expect(chips().length).toBe(2);
    expect(screen.getByTestId('agenda-count').textContent).toBe('2 matters need you');
    const first = state.pending[0]!;
    const opt = (first.options ?? getBriefing(first.briefingId).options)[0]!;
    state = reduce(state, {
      type: 'order',
      order: {
        instanceId: first.instanceId,
        optionId: opt.id,
        delegateId: state.characters.find((c) => c.alive)!.id,
      },
    });
    rerender(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.getByTestId('agenda-count').textContent).toBe('1 matter needs you');
    expect(chips().filter((c) => c.getAttribute('data-done') === 'true').length).toBe(1);
  });

  it('reads "All matters answered" when nothing awaits an order', () => {
    const state = newGame(42);
    state.pending = state.pending.filter((p) => !p.candidates);
    for (const p of state.pending) {
      state.orders.push({
        instanceId: p.instanceId,
        optionId: 'opt-1',
        delegateId: state.characters[0]!.id,
      });
    }
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.getByTestId('agenda-count').textContent).toBe('All matters answered');
  });

  it('tapping a chip scrolls the feed to that matter', () => {
    const calls: HTMLElement[] = [];
    window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      calls.push(this);
    };
    const state = newGame(42);
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    calls.length = 0;
    fireEvent.click(chips()[0]!);
    expect(calls.length).toBe(1);
    expect(calls[0]!.getAttribute('data-matter')).toBe(state.pending[0]!.instanceId);
  });

  it('folds seasons older than the previous one to a line, and expands on click', () => {
    const state = newGame(42);
    state.turn = 3;
    state.log = [
      { turn: 0, kind: 'report', text: 'Old order one.' },
      { turn: 0, kind: 'report', text: 'Old order two.' },
      { turn: 0, kind: 'threat', text: 'Old raid.' },
      { turn: 1, kind: 'report', text: 'Prev season report.' },
      { turn: 2, kind: 'report', text: 'Recent season report.' },
      { turn: 3, kind: 'report', text: 'Current season report.' },
    ];
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.queryByText('Old order one.')).toBeNull();
    const fold = screen.getByTestId('season-fold-0');
    expect(fold.textContent).toMatch(/Spring, year 1: 2 orders, 1 raid/);
    expect(screen.getByTestId('season-fold-1')).toBeDefined();
    expect(screen.getByText('Recent season report.')).toBeDefined();
    expect(screen.getByText('Current season report.')).toBeDefined();
    fireEvent.click(fold);
    expect(screen.getByText('Old order one.')).toBeDefined();
  });
});

describe('model-written composed scenes (#183)', () => {
  function composed() {
    const state = newGame(7);
    const p = state.pending.find((x) => !x.candidates && !x.office)!;
    p.composed = { seedId: p.briefingId, factors: [{ id: 'place-hard-winter' }] };
    return { state, p };
  }

  it('shows the written title, opening and situation, with the option buttons intact', () => {
    const { state, p } = composed();
    p.composedText = {
      title: 'Smoke Over the Grove',
      opening: 'Chief, the hunters came back empty.',
      situation: 'The drying racks stand bare.',
    };
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.getByText('Smoke Over the Grove')).toBeDefined();
    expect(screen.getByTestId('matter-opening').textContent).toContain('hunters came back empty');
    expect(screen.getByText('The drying racks stand bare.')).toBeDefined();
    expect(document.querySelector(`[data-matter="${p.instanceId}"] h3`)?.textContent).toBe(
      'Smoke Over the Grove',
    );
    const options = getBriefing(p.briefingId).options;
    expect(document.querySelectorAll('.choice').length).toBeGreaterThanOrEqual(options.length);
  });

  it('without composedText shows the card as before, option buttons present', () => {
    const { state, p } = composed();
    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.queryByTestId('matter-opening')).toBeNull();
    expect(screen.getAllByText(getBriefing(p.briefingId).title).length).toBeGreaterThan(0);
    const options = getBriefing(p.briefingId).options;
    expect(document.querySelectorAll('.choice').length).toBeGreaterThanOrEqual(options.length);
  });
});

describe('EndSeason set-piece cross-link', () => {
  it('links the locked End Season note to the active Great Hunt', () => {
    const calls: HTMLElement[] = [];
    window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      calls.push(this);
    };
    const state = newGame(42);
    state.turn = 1;
    triggerSetPiece(state, Rng.fromSeed(42));
    expect(state.setPiece).toBeDefined();

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    const endButton = screen.getByRole('button', { name: 'End the season' }) as HTMLButtonElement;
    expect(endButton.disabled).toBe(true);
    expect(screen.getByText(/The Great Hunt requires your command/i)).toBeDefined();

    const link = screen.getByTestId('end-season-setpiece-link');
    expect(link.textContent).toBe('Resolve the hunt');
    expect(link.closest('p.warn')).not.toBeNull();

    calls.length = 0;
    fireEvent.click(link);
    expect(calls.length).toBe(1);
    expect(calls[0]!.hasAttribute('data-setpiece-wrap')).toBe(true);
    // Same target as the agenda's set-piece chip.
    const chip = screen.getByTestId('agenda-setpiece');
    expect(chip.textContent).toContain('The Great Hunt');
    const huntPath = chip.querySelector('svg path')?.getAttribute('d');
    expect(huntPath).toBeTruthy();
    expect(ICONS['hunting-horn'].body).toContain(huntPath!);
    calls.length = 0;
    fireEvent.click(chip);
    expect(calls[0]!.hasAttribute('data-setpiece-wrap')).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('links the locked End Season note and agenda chip to the active Trading Meet', () => {
    const calls: HTMLElement[] = [];
    window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      calls.push(this);
    };
    const state = newGame(42);
    const clanId = Object.keys(state.clans.truth)[0]!;
    if (!state.clans.met.includes(clanId)) state.clans.met.push(clanId);
    state.clans.truth[clanId]!.feeling = 10;
    state.clans.truth[clanId]!.placeId = state.world.here;
    triggerSetPiece(state, Rng.fromSeed(42), 'trading-meet');
    expect(state.setPiece?.defId).toBe('trading-meet');
    expect(state.setPiece?.clanId).toBe(clanId);

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    const endButton = screen.getByRole('button', { name: 'End the season' }) as HTMLButtonElement;
    expect(endButton.disabled).toBe(true);
    expect(
      screen.getByText(
        new RegExp(
          `The Trading Meet with ${clanName(state, clanId)} waits on you\\. Settle it before the season can end\\.`,
        ),
      ),
    ).toBeDefined();

    const link = screen.getByTestId('end-season-setpiece-link');
    expect(link.textContent).toBe('Settle the meet');
    expect(link.closest('p.warn')).not.toBeNull();

    calls.length = 0;
    fireEvent.click(link);
    expect(calls.length).toBe(1);
    expect(calls[0]!.hasAttribute('data-setpiece-wrap')).toBe(true);

    const chip = screen.getByTestId('agenda-setpiece');
    expect(chip.textContent).toContain('The Trading Meet');
    const meetPath = chip.querySelector('svg path')?.getAttribute('d');
    expect(meetPath).toBeTruthy();
    expect(ICONS.campfire.body).toContain(meetPath!);
    calls.length = 0;
    fireEvent.click(chip);
    expect(calls[0]!.hasAttribute('data-setpiece-wrap')).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('EndSeason coup crisis', () => {
  it('blocks ending the season and links to the coup even if confirmation was already open', () => {
    const calls: HTMLElement[] = [];
    window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      calls.push(this);
    };
    const state = newGame(1);
    const dispatch = vi.fn<(action: Action) => void>();
    const { rerender } = render(
      <CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^End the season$/i }));
    expect(
      screen.getByRole('button', { name: /Let them decide\. End the season\./i }),
    ).toBeDefined();

    const [plotter, ...rest] = state.characters.filter((c) => c.alive);
    plotter!.motivator = 'power';
    plotter!.plotting = 4;
    plotter!.power = 70;
    plotter!.traits.ambition = 100;
    plotter!.traits.loyalty = 0;
    for (const c of rest) {
      c.plotting = 0;
      c.power = 0;
    }
    court(state, Rng.fromSeed(1));
    const crisis = crisisPending(state);
    expect(crisis).toBeDefined();
    rerender(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    const endButton = screen.getByRole('button', {
      name: /^End the season$/i,
    }) as HTMLButtonElement;
    expect(endButton.disabled).toBe(true);
    expect(endButton.title).toMatch(/coup.*answer/i);
    expect(screen.getByText(/coup.*answer.*before.*season/i)).toBeDefined();
    expect(screen.queryByText(/Let them decide/i)).toBeNull();
    expect(screen.queryByText(/advisors will act on their own/i)).toBeNull();
    fireEvent.click(endButton);
    expect(dispatch).not.toHaveBeenCalledWith({ type: 'endSeason' });

    calls.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Answer the coup' }));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.getAttribute('data-matter')).toBe(crisis!.instanceId);
  });
});

describe('EndSeason warning for thread-triggered parleys (#283)', () => {
  const firstClan = (state: ReturnType<typeof newGame>) => Object.keys(state.clans.truth)[0]!;
  const plainMatter = (state: ReturnType<typeof newGame>) =>
    state.pending.find((p) => !p.candidates && !p.parley)!;
  // openParley needs the clan met; a fresh game has met nobody yet.
  const openTestParley = (
    state: ReturnType<typeof newGame>,
    cause: 'thread' | 'ordered',
    threadId?: string,
  ) => {
    const clanId = firstClan(state);
    if (!state.clans.met.includes(clanId)) state.clans.met.push(clanId);
    expect(openParley(state, clanId, cause, threadId)).toBe(true);
    return clanId;
  };

  it('treats an unanswered thread parley as a lead that will cost the player, not a plain matter', () => {
    const state = newGame(42);
    state.pending = [];
    openTestParley(state, 'thread', 'thread-abc');
    const parley = state.pending.find((p) => p.parley?.threadId === 'thread-abc')!;
    expect(parley).toBeDefined();

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /^End the season$/i }));

    expect(
      screen.getByText(/An old lead has come back\. Left unanswered, it will cost you\./i),
    ).toBeDefined();
    expect(screen.queryByText(/advisors will act on their own/i)).toBeNull();
    expect(screen.queryByText(/gain standing/i)).toBeNull();

    // The confirm button still shows because the parley is unanswered.
    const confirmButton = screen.getByRole('button', {
      name: /^Let them decide\. End the season\.$/i,
    });
    expect(confirmButton).toBeDefined();
    expect(screen.getByTestId('end-season')).toBe(confirmButton);
  });

  it('keeps a non-thread parley and an ordinary matter as plain matters that advisors will act on', () => {
    const state = newGame(42);
    const ordinary = plainMatter(state);
    expect(ordinary).toBeDefined();
    state.pending = [ordinary!];
    openTestParley(state, 'ordered');
    const parley = state.pending.find((p) => p.parley && !p.parley.threadId)!;
    expect(parley).toBeDefined();

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /^End the season$/i }));

    expect(
      screen.getByText(
        /2 matters still await your word\. Your advisors will act on their own, and gain standing for it\./i,
      ),
    ).toBeDefined();
    expect(screen.queryByText(/will cost you/i)).toBeNull();
  });

  it('shows both lines with correct counts when a thread lead and a plain matter are both unanswered', () => {
    const state = newGame(42);
    const ordinary = plainMatter(state);
    expect(ordinary).toBeDefined();
    state.pending = [ordinary!];
    openTestParley(state, 'thread', 'thread-xyz');

    const dispatch = vi.fn<(action: Action) => void>();
    render(<CouncilChat state={state} dispatch={dispatch} onSelect={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /^End the season$/i }));

    expect(
      screen.getByText(
        /1 matter still await your word\. Your advisors will act on their own, and gain standing for it\. An old lead has come back\. Left unanswered, it will cost you\./i,
      ),
    ).toBeDefined();
  });
});

describe('CouncilChat jump highlight timer', () => {
  it('clears the pending flash timer on unmount', () => {
    vi.useFakeTimers();
    try {
      const state = newGame(42);
      const { unmount } = render(
        <CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />,
      );
      const chips = screen.getAllByTestId('agenda-chip');
      expect(chips.length).toBeGreaterThanOrEqual(1);

      fireEvent.click(chips[0]!);
      expect(vi.getTimerCount()).toBe(1);

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the second jump highlight for its own full 1.5 s when triggered 1 s after the first', () => {
    vi.useFakeTimers();
    try {
      const state = newGame(42);
      expect(state.pending.length).toBeGreaterThanOrEqual(2);
      const firstId = state.pending[0]!.instanceId;
      const secondId = state.pending[1]!.instanceId;

      const { container } = render(
        <CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />,
      );
      const chips = screen.getAllByTestId('agenda-chip');

      fireEvent.click(chips[0]!);
      expect(container.querySelector(`[data-matter="${firstId}"]`)?.className).toContain('flash');

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      fireEvent.click(chips[1]!);
      const secondWrap = container.querySelector(`[data-matter="${secondId}"]`)!;
      expect(secondWrap.className).toContain('flash');

      // 500 ms later (1500 ms since first jump): second highlight must still be active.
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(secondWrap.className).toContain('flash');

      // Still active at 1499 ms since second jump, then clears at 1500 ms.
      act(() => {
        vi.advanceTimersByTime(999);
      });
      expect(secondWrap.className).toContain('flash');

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(secondWrap.className).not.toContain('flash');
    } finally {
      vi.useRealTimers();
    }
  });
});
