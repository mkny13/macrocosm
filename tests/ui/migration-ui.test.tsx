// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame, reduce } from '../../src/engine/index.ts';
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

    const departureMsg = screen
      .getByText(/led the band toward the freshwater sea/i)
      .closest<HTMLElement>('.msg');
    expect(departureMsg).not.toBeNull();
    if (!departureMsg) throw new Error('Departure was not rendered as an advisor message');
    expect(within(departureMsg).getByText(hunter.name)).toBeDefined();
    expect(within(departureMsg).getByText(/set out/i)).toBeDefined();

    const arrivalMsg = screen
      .getByText(/The band arrives at the freshwater sea/i)
      .closest<HTMLElement>('.msg');
    expect(arrivalMsg).not.toBeNull();
    if (!arrivalMsg) throw new Error('Arrival was not rendered as an advisor message');
    expect(within(arrivalMsg).getByText(hunter.name)).toBeDefined();
    expect(within(arrivalMsg).getByText(/arrived/i)).toBeDefined();
    expect(arrivalMsg.classList.contains('card-arrival')).toBe(true);
  });

  it('renders failed migration report without set out tag and successful report with set out tag', () => {
    const state = newGame(21);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    const failedLog: LogEntry = {
      turn: 1,
      kind: 'report',
      text: `${hunter.name}: "We led the band toward the freshwater sea. It failed."`,
      characterId: hunter.id,
    };
    const successLog: LogEntry = {
      turn: 2,
      kind: 'report',
      text: `${hunter.name}: "We led the band toward the freshwater sea. It went well."`,
      characterId: hunter.id,
    };

    state.log.push(failedLog, successLog);

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    // Failed migration report is rendered with advisor voice but WITHOUT the 'set out' tag
    const failedMsg = screen
      .getByText(/led the band toward the freshwater sea\. It failed\./i)
      .closest<HTMLElement>('.msg');
    expect(failedMsg).not.toBeNull();
    if (!failedMsg)
      throw new Error('Failed migration report was not rendered as an advisor message');
    expect(within(failedMsg).getByText(hunter.name)).toBeDefined();
    expect(within(failedMsg).queryByText(/set out/i)).toBeNull();

    // Successful migration report is rendered WITH the 'set out' tag
    const successMsg = screen
      .getByText(/led the band toward the freshwater sea\. It went well\./i)
      .closest<HTMLElement>('.msg');
    expect(successMsg).not.toBeNull();
    if (!successMsg)
      throw new Error('Successful migration report was not rendered as an advisor message');
    expect(within(successMsg).getByText(hunter.name)).toBeDefined();
    expect(within(successMsg).getByText(/set out/i)).toBeDefined();
  });

  it('falls back to presenter voice for migration reports when characterId is omitted, omitting set out on failure', () => {
    const state = newGame(22);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    state.pending = [];

    const failedLogWithoutId: LogEntry = {
      turn: 1,
      kind: 'report',
      text: 'We led the band toward the freshwater sea. It failed.',
    };
    const successLogWithoutId: LogEntry = {
      turn: 2,
      kind: 'report',
      text: 'We led the band toward the freshwater sea. It went well.',
    };

    state.log.push(failedLogWithoutId, successLogWithoutId);

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    // Failed report without characterId falls back to presenter voice and has no 'set out' tag
    const failedMsg = screen
      .getByText(/led the band toward the freshwater sea\. It failed\./i)
      .closest<HTMLElement>('.msg');
    expect(failedMsg).not.toBeNull();
    if (!failedMsg)
      throw new Error('Failed report without characterId was not rendered as an advisor message');
    expect(within(failedMsg).getByText(hunter.name)).toBeDefined();
    expect(within(failedMsg).queryByText(/set out/i)).toBeNull();
    expect(within(failedMsg).getByRole('button', { name: `Open ${hunter.name}` })).toBeDefined();

    // Success report without characterId falls back to presenter voice and has 'set out' tag
    const successMsg = screen
      .getByText(/led the band toward the freshwater sea\. It went well\./i)
      .closest<HTMLElement>('.msg');
    expect(successMsg).not.toBeNull();
    if (!successMsg)
      throw new Error('Success report without characterId was not rendered as an advisor message');
    expect(within(successMsg).getByText(hunter.name)).toBeDefined();
    expect(within(successMsg).getByText(/set out/i)).toBeDefined();
    expect(within(successMsg).getByRole('button', { name: `Open ${hunter.name}` })).toBeDefined();
  });

  it('shows arrival line with presenter voice even when log entry characterId was omitted', () => {
    const state = newGame(25);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    state.pending = [];

    const arrivalLog: LogEntry = {
      turn: 2,
      kind: 'report',
      text: 'The band arrives at the freshwater sea. The journey is complete.',
    };

    state.log.push(arrivalLog);

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    const arrivalMsg = screen
      .getByText(/The band arrives at the freshwater sea/i)
      .closest<HTMLElement>('.msg');
    expect(arrivalMsg).not.toBeNull();
    if (!arrivalMsg) throw new Error('Arrival was not rendered as an advisor message');
    expect(within(arrivalMsg).getByText(hunter.name)).toBeDefined();
    expect(within(arrivalMsg).getByText(/arrived/i)).toBeDefined();
    expect(within(arrivalMsg).getByRole('button', { name: `Open ${hunter.name}` })).toBeDefined();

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

    const { rerender } = render(
      <CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />,
    );

    expect(screen.getAllByText(/The band arrives at the freshwater sea/i).length).toBeGreaterThan(
      0,
    );
    const arrivalMsg = screen
      .getByText(/The band arrives at the freshwater sea/i)
      .closest<HTMLElement>('.msg');
    expect(arrivalMsg).not.toBeNull();
    if (!arrivalMsg) throw new Error('Arrival was not rendered as an advisor message');
    expect(arrivalMsg.classList.contains('card-arrival')).toBe(true);
    expect(within(arrivalMsg).getByText(/arrived/i)).toBeDefined();
    expect(screen.queryByText(/it is not what we were told/i)).toBeNull();

    const divergentState = {
      ...state,
      log: state.log.map((entry) =>
        entry === arrivalLog
          ? { ...entry, priorBelief: { ...matchingTraits, game: matchingTraits.game + 15 } }
          : entry,
      ),
    };
    rerender(<CouncilChat state={divergentState} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.getByText(/it is not what we were told:.*game/i)).toBeDefined();

    rerender(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);
    expect(screen.queryByText(/it is not what we were told/i)).toBeNull();
  });

  it('normal play: a one-season migration spends the next season on the road, then arrives in camp', () => {
    let state = newGame(50);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    hunter.traits.competence = 100;
    hunter.traits.loyalty = 100;

    // A hazard-free one-season route: every move spends at least one season on the road (D-041)
    state.world.here = 'long-river-ford';
    state.world.believed['fertile-terrace'] = {
      id: 'fertile-terrace',
      name: 'the salt flats',
      kind: 'valley',
      traits: { game: 10, water: 10, shelter: 30, danger: 50 },
    };
    // Force break-camp pending briefing
    state.pending = [
      {
        briefingId: 'break-camp',
        instanceId: 'test-mig-normal',
        turn: state.turn,
        options: [
          {
            id: 'move:fertile-terrace',
            label: 'Break camp for the salt flats.',
            clarity: 90,
            difficulty: 10,
            delegates: ['huntmaster'],
            tempts: ['glory'],
            offends: [],
            success: {},
            partial: {},
            failure: {},
            done: 'led the band toward the salt flats',
          },
        ],
      },
    ];

    // Order move and end season
    state = reduce(state, {
      type: 'order',
      order: {
        instanceId: 'test-mig-normal',
        optionId: 'move:fertile-terrace',
        delegateId: hunter.id,
      },
    });

    state = reduce(state, { type: 'endSeason' });

    // Travel-pacing contract (D-041): the band spends the next season on the road
    expect(state.world.travel?.to).toBe('fertile-terrace');
    expect(state.world.here).toBe('long-river-ford');

    const { unmount } = render(<Scene state={state} onSelect={() => {}} selectedId={null} />);
    expect(document.querySelector('.fire')).toBeNull();
    expect(document.querySelector('.clearing')).toBeNull();
    expect(screen.getAllByText(/the salt flats/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 season left/i).length).toBeGreaterThan(0);
    unmount();

    // Ending the road season arrives in the new camp
    state = reduce(state, { type: 'endSeason' });
    expect(state.world.travel).toBeUndefined();
    expect(state.world.here).toBe('fertile-terrace');

    render(<Scene state={state} onSelect={() => {}} selectedId={null} />);
    expect(document.querySelector('.fire')).not.toBeNull();
    expect(screen.queryByText(/season left/i)).toBeNull();
  });

  it('arrival message does not falsely show mismatch after staying another season when game depletes', () => {
    const state = newGame(60);
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    // Initial matching belief at arrival
    const matchingTraits = { game: 65, water: 95, shelter: 45, danger: 25 };
    state.world.here = 'freshwater-sea';
    state.world.places['freshwater-sea'] = {
      ...state.world.places['freshwater-sea']!,
      traits: { ...matchingTraits },
      baseGame: 65,
    };
    state.world.believed['freshwater-sea'] = {
      id: 'freshwater-sea',
      name: 'the salt flats',
      kind: 'lake-shore',
      traits: { ...matchingTraits },
    };

    const arrivalLog: LogEntry = {
      turn: 2,
      kind: 'report',
      text: 'The band arrives at the salt flats. The journey is complete.',
      characterId: hunter.id,
      priorBelief: { ...matchingTraits },
      revealedTraits: { ...matchingTraits },
    };
    state.log.push(arrivalLog);

    // Later turn: band stays, place depletes (game drops to 64)
    state.turn = 3;
    state.world.places['freshwater-sea']!.traits.game = 64;
    state.world.believed['freshwater-sea']!.traits.game = 64;

    render(<CouncilChat state={state} dispatch={() => {}} onSelect={() => {}} />);

    // Even though current belief game is 64 != priorBelief 65,
    // the arrival message should NOT falsely show mismatch!
    expect(screen.queryByText(/it is not what we were told/i)).toBeNull();
  });
});
