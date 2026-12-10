// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame, reduce, WAR_MIN_WARRIORS } from '../../src/engine/index.ts';
import type { GameState } from '../../src/engine/types.ts';
import { ClanList } from '../../src/ui/components/ClanList.tsx';
import { SetPiece } from '../../src/ui/components/SetPiece.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});
afterEach(() => cleanup());

/** A tribal game with one met clan (believed and true) and enough spears to march. */
function withMetClan(seed = 42): { state: GameState; id: string; otherId: string } {
  const state = structuredClone(newGame(seed));
  const [id, otherId] = Object.keys(state.clans.truth).sort() as [string, string];
  state.clans.met = [id];
  state.clans.believed[id] = {
    placeId: state.clans.truth[id]!.placeId,
    sizeGuess: 20,
    lastHeard: 0,
  };
  state.resources.warriors = WAR_MIN_WARRIORS + 5;
  state.believed.warriors = state.resources.warriors;
  return { state, id, otherId };
}

describe('Make war from the clan list (#394)', () => {
  it('shows "Make war" for a met clan only while the engine allows war', () => {
    const { state, id } = withMetClan();
    const { unmount } = render(<ClanList state={state} dispatch={vi.fn()} />);
    expect(screen.getByTestId(`make-war-${id}`)).toBeDefined();
    expect(screen.getAllByRole('button', { name: /make war/i })).toHaveLength(1);
    unmount();

    const weak = structuredClone(state);
    weak.resources.warriors = WAR_MIN_WARRIORS - 1;
    render(<ClanList state={weak} dispatch={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /make war/i })).toBeNull();
  });

  it('never offers war on an unmet clan, even one the chief has heard of', () => {
    const { state, otherId } = withMetClan();
    state.clans.believed[otherId] = { placeId: 'x', sizeGuess: 10, lastHeard: 0 };
    render(<ClanList state={state} dispatch={vi.fn()} />);
    expect(screen.queryByTestId(`make-war-${otherId}`)).toBeNull();
  });

  it('the war sheet offers three objectives, living advisors (War Leader first) and "I will lead", then dispatches wageWar after confirm', () => {
    const { state, id } = withMetClan();
    // The War Leader is listed first even when appointed after the others.
    const last = state.characters[state.characters.length - 1]!;
    last.office = 'warleader';
    const dead = { ...structuredClone(state.characters[0]!), id: 'fallen', alive: false };
    state.characters.push(dead);
    const dispatch = vi.fn();
    render(<ClanList state={state} dispatch={dispatch} />);
    fireEvent.click(screen.getByTestId(`make-war-${id}`));

    const sheet = screen.getByTestId('war-sheet');
    const objectives = within(sheet).getAllByTestId(/^war-objective-/);
    expect(objectives.map((o) => o.dataset.testid)).toEqual([
      'war-objective-raid',
      'war-objective-grounds',
      'war-objective-break',
    ]);
    const commanders = within(sheet).getAllByTestId(/^war-commander-/);
    const living = state.characters.filter((c) => c.alive);
    expect(commanders).toHaveLength(living.length + 1);
    expect(commanders[0]?.dataset.testid).toBe('war-commander-chief');
    expect(commanders[0]?.textContent).toMatch(/I will lead/);
    const warleader = last;
    expect(state.characters.indexOf(warleader)).toBeGreaterThan(0);
    expect(commanders[1]?.dataset.testid).toBe(`war-commander-${warleader.id}`);
    expect(within(sheet).queryByTestId(`war-commander-${dead.id}`)).toBeNull();

    fireEvent.click(within(sheet).getByTestId('war-objective-break'));
    fireEvent.click(within(sheet).getByTestId(`war-commander-${warleader.id}`));
    fireEvent.click(within(sheet).getByRole('button', { name: /go to war/i }));
    expect(dispatch).not.toHaveBeenCalled();
    const confirm = screen.getByRole('dialog', { name: /^War on / });
    fireEvent.click(within(confirm).getByRole('button', { name: /march/i }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'wageWar',
      clanId: id,
      objective: 'break',
      commanderId: warleader.id,
    });
  });

  it('"I will lead" dispatches the chief as commander', () => {
    const { state, id } = withMetClan();
    const dispatch = vi.fn();
    render(<ClanList state={state} dispatch={dispatch} />);
    fireEvent.click(screen.getByTestId(`make-war-${id}`));
    fireEvent.click(screen.getByTestId('war-objective-raid'));
    fireEvent.click(screen.getByTestId('war-commander-chief'));
    fireEvent.click(screen.getByRole('button', { name: /go to war/i }));
    fireEvent.click(screen.getByRole('button', { name: /march/i }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'wageWar',
      clanId: id,
      objective: 'raid',
      commanderId: 'chief',
    });
  });
});

const REIN = 93;

/** Plays a war under a loose-reined commander until one breaks an order; returns the final scene state. */
function warWithDeviation(): { state: GameState; cmdName: string } {
  for (let seed = 1; seed < 200; seed++) {
    const { state, id } = withMetClan(seed);
    const cmd = state.characters.find((c) => c.alive)!;
    cmd.rein = REIN;
    let s = reduce(state, { type: 'wageWar', clanId: id, objective: 'raid', commanderId: cmd.id });
    if (s.setPiece?.defId !== 'war-party') continue;
    s = reduce(s, {
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: 'hold',
      roleCharacterId: cmd.id,
    });
    s = reduce(s, {
      type: 'setPieceChoice',
      stepIndex: 1,
      optionId: 'hold',
      roleCharacterId: cmd.id,
    });
    if ((s.war?.deviations ?? 0) > 0) return { state: s, cmdName: cmd.name };
  }
  throw new Error('no deviating war found');
}

describe('the war set piece in the scene (#394)', () => {
  it('renders the posture call with the fogged scout reading and dispatches it for the commander', () => {
    const { state, id } = withMetClan();
    const s = reduce(state, {
      type: 'wageWar',
      clanId: id,
      objective: 'grounds',
      commanderId: 'chief',
    });
    const dispatch = vi.fn();
    render(<SetPiece state={s} dispatch={dispatch} onSelect={() => {}} />);
    expect(screen.getByText(/The War Party/)).toBeDefined();
    expect(screen.getByTestId('setpiece-prompt').textContent).toMatch(/Scouts/);
    fireEvent.click(screen.getByTestId('war-posture-feint'));
    fireEvent.click(screen.getByRole('button', { name: /give the word/i }));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: 'feint',
      roleCharacterId: 'chief',
    });
  });

  it('after a deviation the return shows what was ordered beside what the commander did, and never the rein', () => {
    const { state, cmdName } = warWithDeviation();
    expect(state.setPiece?.stepIndex).toBe(2);
    const { container } = render(<SetPiece state={state} dispatch={vi.fn()} onSelect={() => {}} />);
    const deeds = screen.getAllByTestId(/^war-deed-/);
    expect(deeds).toHaveLength(2);
    const broken = deeds.filter((d) => /against your word/.test(d.textContent ?? ''));
    expect(broken.length).toBe(state.war!.deviations);
    for (const d of broken) {
      expect(d.textContent).toContain(cmdName);
      expect(d.textContent).toMatch(/You ordered:/);
    }
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/\brein\b/i);
    expect(text).not.toContain(String(REIN));
    expect(container.innerHTML).not.toMatch(/\brein\b/i);
    expect(screen.getByRole('button', { name: /hear the reckoning/i })).toBeDefined();
  });

  it('when the chief leads, the return tells no tale of disobedience', () => {
    const { state, id } = withMetClan();
    let s = reduce(state, { type: 'wageWar', clanId: id, objective: 'raid', commanderId: 'chief' });
    s = reduce(s, {
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: 'hold',
      roleCharacterId: 'chief',
    });
    s = reduce(s, {
      type: 'setPieceChoice',
      stepIndex: 1,
      optionId: 'strike',
      roleCharacterId: 'chief',
    });
    render(<SetPiece state={s} dispatch={vi.fn()} onSelect={() => {}} />);
    expect(screen.queryByText(/against your word/)).toBeNull();
    expect(screen.getByTestId('setpiece-war-return')).toBeDefined();
  });
});
