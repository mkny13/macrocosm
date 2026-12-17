// @vitest-environment jsdom

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyClanEffect,
  clanContactStep,
  clanIdentity,
  getNeighbors,
  newGame,
  PARLEY_COOLDOWN,
  recordClanMemory,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Action, GameState, PlaceBelief } from '../../src/engine/types.ts';
import { App } from '../../src/ui/App.tsx';
import { metClanMarks } from '../../src/ui/clanView.ts';
import { ClanList } from '../../src/ui/components/ClanList.tsx';
import { MapOfReports } from '../../src/ui/components/MapOfReports.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const place = (id: string, name: string): PlaceBelief => ({
  id,
  name,
  kind: 'valley',
  traits: { game: 10, water: 10, shelter: 30, danger: 20 },
  reportedTurn: 0,
});

/** A game where the first drawn clan is met, believed at salt-flats but truly elsewhere. */
function withMetClan(lastHeard = 0, turn = 0) {
  const state: GameState = newGame(42);
  const id = Object.keys(state.clans.truth)[0] as string;
  const def = clanIdentity(state, id)!;
  state.clans.truth[id]!.placeId = 'cane-spring';
  state.world.believed['salt-flats'] = place('salt-flats', 'the salt flats');
  state.clans.met = [id];
  state.clans.believed[id] = {
    placeId: 'salt-flats',
    sizeGuess: 30,
    mood: 'warm',
    lastHeard,
    reporterId: state.characters[0]?.id,
  };
  state.turn = turn;
  return { state, id, def };
}

describe('clans on the map', () => {
  it('draws a met clan at its believed place, not its true one', () => {
    const { state, id } = withMetClan();
    const { container } = render(
      <MapOfReports
        believed={state.world.believed}
        here={state.world.here}
        characters={state.characters}
        turn={state.turn}
        clans={metClanMarks(state)}
      />,
    );
    const mark = container.querySelector(`[data-testid="clan-mark-${id}"]`)!;
    expect(mark).not.toBeNull();
    expect(mark.closest('.place-node')?.getAttribute('aria-label')).toBe('the salt flats');
    const trueNode = container.querySelector('.place-node[aria-label="the cane spring"]')!;
    expect(trueNode.querySelector('.clan-mark')).toBeNull();
  });

  it('fades marks with the age of the report', () => {
    const cls = (lastHeard: number, turn: number) => {
      const { state, id } = withMetClan(lastHeard, turn);
      const { container, unmount } = render(
        <MapOfReports
          believed={state.world.believed}
          here={state.world.here}
          characters={state.characters}
          turn={state.turn}
          clans={metClanMarks(state)}
        />,
      );
      const c = container.querySelector(`[data-testid="clan-mark-${id}"]`)!.getAttribute('class');
      unmount();
      return c;
    };
    expect(cls(8, 8)).toContain('clan-age-0');
    expect(cls(6, 8)).toContain('clan-age-1');
    expect(cls(1, 8)).toContain('clan-age-2');
  });

  it('does not draw a clan with no believed place, but lists it', () => {
    const { state, id } = withMetClan();
    state.clans.believed[id] = { lastHeard: 0 };
    expect(metClanMarks(state)).toEqual([]);
    render(<ClanList state={state} />);
    expect(screen.getAllByTestId('clan-row')).toHaveLength(1);
  });
});

describe('clans list', () => {
  it('renders nothing when no clan is met', () => {
    const { container } = render(<ClanList state={newGame(42)} />);
    expect(container.textContent).toBe('');
  });

  it('shows name, chief, size, mood, last heard and reporter; tap opens the dossier', () => {
    const { state, id, def } = withMetClan(5, 6);
    const reporter = state.characters[0]!.name;
    recordClanMemory(state, id, 'gift', 'a gift', 5);
    render(<ClanList state={state} />);
    const row = screen.getByTestId('clan-row');
    expect(row.textContent).toContain(def.name);
    expect(row.textContent).toContain(def.chief.name);
    expect(row.textContent).toContain('a sizeable band');
    expect(row.textContent).toContain('warm');
    expect(row.textContent).toContain('Summer of year 2');
    expect(row.textContent).toContain(reporter);
    expect(screen.queryByTestId('clan-dossier')).toBeNull();
    fireEvent.click(row);
    expect(within(screen.getByTestId('clan-dossier')).getByText(/took a gift/i)).toBeDefined();
    fireEvent.click(row);
    expect(screen.queryByTestId('clan-dossier')).toBeNull();
  });

  it('says nothing remembered yet, and own eyes when no reporter', () => {
    const { state, id } = withMetClan();
    state.clans.believed[id]!.reporterId = undefined;
    render(<ClanList state={state} />);
    const row = screen.getByTestId('clan-row');
    expect(row.textContent).toContain('your own eyes');
    fireEvent.click(row);
    expect(screen.getByText('Nothing remembered yet')).toBeDefined();
  });

  it('shows Go meet on the same row when neighbouring and dispatches meetClan', () => {
    const { state, id, def } = withMetClan();
    const neighbor = getNeighbors(state.world.here)[0]!;
    state.clans.believed[id]!.placeId = neighbor;
    const dispatch = vi.fn<(a: Action) => void>();
    render(<ClanList state={state} dispatch={dispatch} />);
    const row = screen.getByTestId('clan-row');
    const item = row.closest('li')!;
    const meetBtn = within(item).getByRole('button', { name: `Go meet ${def.chief.name}` });
    fireEvent.click(meetBtn);
    expect(dispatch).toHaveBeenCalledWith({ type: 'meetClan', clanId: id });
  });

  it('hides Go meet when traveling, on cooldown, already pending parley, or not neighbouring', () => {
    const { state, id, def } = withMetClan(0, 10);
    const neighbor = getNeighbors(state.world.here)[0]!;
    state.clans.believed[id]!.placeId = neighbor;
    const dispatch = vi.fn<(a: Action) => void>();

    // Traveling
    state.world.travel = { to: neighbor, seasonsLeft: 1, startedTurn: 10 };
    const { rerender } = render(<ClanList state={state} dispatch={dispatch} />);
    expect(screen.queryByRole('button', { name: `Go meet ${def.chief.name}` })).toBeNull();
    state.world.travel = undefined;

    // On cooldown
    state.clans.parleyed = { [id]: 10 - (PARLEY_COOLDOWN - 1) };
    rerender(<ClanList state={state} dispatch={dispatch} />);
    expect(screen.queryByRole('button', { name: `Go meet ${def.chief.name}` })).toBeNull();
    state.clans.parleyed = undefined;

    // Pending parley
    state.pending.push({
      instanceId: 'p-parley',
      briefingId: 'parley-meet',
      turn: 10,
      parley: { clanId: id, cause: 'ordered' },
    });
    rerender(<ClanList state={state} dispatch={dispatch} />);
    expect(screen.queryByRole('button', { name: `Go meet ${def.chief.name}` })).toBeNull();
    state.pending.pop();

    // Far away (not here or neighbor)
    const near = new Set([state.world.here, ...getNeighbors(state.world.here)]);
    const farPlace = Object.keys(state.world.places).find((p) => !near.has(p));
    if (farPlace) {
      state.clans.believed[id]!.placeId = farPlace;
      rerender(<ClanList state={state} dispatch={dispatch} />);
      expect(screen.queryByRole('button', { name: `Go meet ${def.chief.name}` })).toBeNull();
    }
  });
});

describe('unmet clans stay hidden', () => {
  it('never shows an unmet clan anywhere in App', () => {
    const { state, id } = withMetClan();
    const unmet = Object.keys(state.clans.truth).filter((c) => c !== id);
    // Even a stray belief about an unmet clan must not surface.
    for (const u of unmet) state.clans.believed[u] = { placeId: 'salt-flats', lastHeard: 0 };
    localStorage.setItem('macrocosm.skipIntro', 'true');
    localStorage.setItem('macrocosm.save.v3', JSON.stringify(state));
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /map of reports/i }));
    // The met clan does show (so the render is real) and no unmet one does.
    expect(container.textContent).toContain(clanIdentity(state, id)!.name);
    for (const u of unmet) {
      const name = clanIdentity(state, u)!.name;
      expect(container.textContent).not.toContain(name);
    }
  });
});

describe('src/ui never reads clan truth', () => {
  it('has no clans.truth access', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(p)) files.push(p);
      }
    };
    walk('src/ui');
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/clans\??\.truth/);
  });
});

describe('review fixes', () => {
  it('keeps the dossier when the speaker next reports the clan', () => {
    const { state, id } = withMetClan();
    recordClanMemory(state, id, 'gift', 'a gift', 5);
    expect(state.clans.believed[id]?.remembered).toHaveLength(1);
    state.world.here = 'salt-flats';
    state.clans.truth[id]!.placeId = 'salt-flats';
    const speaker = state.characters[0]!;
    speaker.office = 'speaker';
    state.turn = 5;
    clanContactStep(state, Rng.fromSeed(7));
    expect(state.clans.believed[id]?.lastHeard).toBe(5);
    expect(state.clans.believed[id]?.remembered).toEqual([{ kind: 'gift', turn: 0 }]);
  });

  it('records in the dossier what the chief was told, not a concealed insult', () => {
    const { state, id } = withMetClan();
    applyClanEffect(state, id, { kind: 'insult', weight: 3 }, true, { kind: 'gift', weight: 3 });
    applyClanEffect(state, id, { kind: 'insult', weight: 3 }, true, null);
    expect(state.clans.believed[id]?.remembered).toEqual([{ kind: 'gift', turn: 0 }]);
    expect(state.clans.truth[id]?.memories.map((m) => m.kind)).toEqual(['insult', 'insult']);
    applyClanEffect(state, id, { kind: 'insult', weight: 3 });
    expect(state.clans.believed[id]?.remembered?.at(-1)?.kind).toBe('insult');
  });

  it('keeps clan marks clear of the Camp badge', () => {
    const { state, id } = withMetClan();
    state.world.believed['cane-spring'] ??= place('cane-spring', 'the cane spring');
    state.world.here = 'cane-spring';
    state.clans.believed[id]!.placeId = 'cane-spring';
    const { container } = render(
      <MapOfReports
        believed={state.world.believed}
        here="cane-spring"
        characters={state.characters}
        turn={0}
        clans={metClanMarks(state)}
      />,
    );
    const text = container.querySelector(`[data-testid="clan-mark-${id}"] text`)!;
    const badge = container.querySelector('.camp-marker')!;
    const [, bx, by] = /translate\(([-\d.]+), ([-\d.]+)\)/.exec(badge.getAttribute('transform')!)!;
    const rect = badge.querySelector('rect')!;
    const y = Number(text.getAttribute('y'));
    const top = Number(by);
    const bottom = top + Number(rect.getAttribute('height'));
    expect(y < top - 2 || y > bottom + 2).toBe(true);
    void bx;
  });

  it('formats clan last-heard turn with Sowing/Harvest in chiefdom era', () => {
    const state = newGame(7, { start: 'settling' });
    const id = Object.keys(state.clans.truth)[0]!;
    state.clans.met = [id];
    state.clans.believed[id] = {
      ...state.clans.believed[id]!,
      lastHeard: state.settlement!.sinceTurn + 1, // turn 17 -> Harvest of year 5
      sizeGuess: 40,
      mood: 'friendly',
    };
    render(<ClanList state={state} />);
    expect(screen.getByText(/Last heard Harvest of year 5/)).toBeDefined();
  });
});
