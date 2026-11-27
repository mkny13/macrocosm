// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import type { LogEntry } from '../../src/engine/types.ts';
import { CouncilChat } from '../../src/ui/components/CouncilChat.tsx';
import { Scene } from '../../src/ui/components/Scene.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

describe('Scene camp vs. on the road', () => {
  it('renders camp with campfire and believed current place name when not travelling', () => {
    const state = newGame(10);
    render(<Scene state={state} onSelect={() => {}} selectedId={null} />);

    // In camp: campfire and clearing are present
    expect(document.querySelector('.fire')).not.toBeNull();
    expect(document.querySelector('.clearing')).not.toBeNull();

    // In camp: shows current believed place name
    const hereBelief = state.world.believed[state.world.here];
    expect(hereBelief).toBeDefined();
    expect(screen.getAllByText(new RegExp(hereBelief!.name, 'i')).length).toBeGreaterThan(0);

    // Should NOT show "on the road" destination or seasons left
    expect(screen.queryByText(/on the road/i)).toBeNull();
    expect(screen.queryByText(/seasons left/i)).toBeNull();
  });

  it('renders on the road with destination and seasons left, and without campfire when travelling', () => {
    const state = newGame(10);
    state.world.travel = {
      to: 'freshwater-sea',
      seasonsLeft: 2,
    };

    render(<Scene state={state} onSelect={() => {}} selectedId={null} />);

    // On the road: campfire and camp clearing are not present
    expect(document.querySelector('.fire')).toBeNull();
    expect(document.querySelector('.clearing')).toBeNull();

    // On the road: trail and road label with destination and seasons left are present
    const destBelief = state.world.believed['freshwater-sea'];
    expect(destBelief).toBeDefined();
    expect(screen.getAllByText(new RegExp(destBelief!.name, 'i')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2 seasons left/i).length).toBeGreaterThan(0);

    // Advisors are still clickable to open dossiers
    const advisorButtons = screen.getAllByRole('button', { name: /open dossier/i });
    expect(advisorButtons.length).toBeGreaterThan(0);
  });
});

describe('CouncilChat travel lines and mismatch', () => {
  it('shows departure line and arrival line with presenter voice', () => {
    const state = newGame(20);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    const departureLog: LogEntry = {
      turn: 1,
      kind: 'report',
      text: `${hunter.name}: "We led the band toward the freshwater sea. Succeeded."`,
      characterId: hunter.id,
    };
    const arrivalLog: LogEntry = {
      turn: 2,
      kind: 'report',
      text: 'The band arrives at the freshwater sea. The journey is complete.',
      characterId: hunter.id,
    };

    state.log.push(departureLog, arrivalLog);

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    // Departure message is displayed with presenter
    expect(screen.getByText(/led the band toward the freshwater sea/i)).toBeDefined();

    // Arrival message is displayed
    expect(screen.getAllByText(/The band arrives at the freshwater sea/i).length).toBeGreaterThan(
      0,
    );

    // Arrival line has presenter voice (speaker name displayed with bubble)
    const speakers = screen.getAllByText(hunter.name);
    expect(speakers.length).toBeGreaterThan(0);
  });

  it('shows arrival line with presenter voice even when log entry characterId was omitted', () => {
    const state = newGame(25);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    const arrivalLog: LogEntry = {
      turn: 2,
      kind: 'report',
      text: 'The band arrives at the freshwater sea. The journey is complete.',
    };

    state.log.push(arrivalLog);

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    // Presenter name and portrait are rendered
    const speakers = screen.getAllByText(hunter.name);
    expect(speakers.length).toBeGreaterThan(0);
    expect(screen.getAllByText(/The band arrives at the freshwater sea/i).length).toBeGreaterThan(
      0,
    );
  });

  it('shows mismatch line naming the trait when revealed traits differ from earlier belief', () => {
    const state = newGame(30);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    // Earlier belief was game: 80, but actual revealed place traits are game: 65
    const priorBelief = { game: 80, water: 95, shelter: 45, danger: 25 };
    state.world.here = 'freshwater-sea';
    // Revealed belief in state.world.believed
    state.world.believed['freshwater-sea'] = {
      id: 'freshwater-sea',
      name: 'the freshwater sea',
      kind: 'lake-shore',
      traits: { game: 65, water: 95, shelter: 45, danger: 25 },
    };

    const arrivalLog: LogEntry = {
      turn: 2,
      kind: 'report',
      text: 'The band arrives at the freshwater sea. The journey is complete.',
      characterId: hunter.id,
      priorBelief,
    };

    state.log.push(arrivalLog);

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    // Arrival message is displayed
    expect(screen.getAllByText(/The band arrives at the freshwater sea/i).length).toBeGreaterThan(
      0,
    );

    // Mismatch line is displayed naming "game"
    expect(screen.getByText(/it is not what we were told:.*game/i)).toBeDefined();
  });

  it('does NOT show mismatch line when traits match earlier belief', () => {
    const state = newGame(40);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    const matchingTraits = { game: 65, water: 95, shelter: 45, danger: 25 };
    state.world.here = 'freshwater-sea';
    state.world.believed['freshwater-sea'] = {
      id: 'freshwater-sea',
      name: 'the freshwater sea',
      kind: 'lake-shore',
      traits: { ...matchingTraits },
    };

    const arrivalLog: LogEntry = {
      turn: 2,
      kind: 'report',
      text: 'The band arrives at the freshwater sea. The journey is complete.',
      characterId: hunter.id,
      priorBelief: { ...matchingTraits },
    };

    state.log.push(arrivalLog);

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    expect(screen.getAllByText(/The band arrives at the freshwater sea/i).length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText(/it is not what we were told/i)).toBeNull();
  });
});
