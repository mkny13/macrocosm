// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { VOICES } from '../../src/content/index.ts';
import { newGame } from '../../src/engine/index.ts';
import { SeasonSummary } from '../../src/ui/components/SeasonSummary.tsx';

afterEach(cleanup);

describe('SeasonSummary people section', () => {
  it('shows the advisor claim for the previous turn', () => {
    const state = newGame(42);
    state.turn = 1;
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const voice = VOICES[0]!;
    state.claims = { [voice.id]: { advisorId: elder.id, season: 0, claimedMood: -2 } };

    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    const section = screen.getByTestId('season-summary-voices');
    expect(section.textContent).toContain('The people');
    expect(section.textContent).toContain(`${elder.name} says ${voice.name} are restless.`);
  });

  it('omits the section when no claim is from the previous turn', () => {
    const state = newGame(42);
    state.turn = 1;
    const elder = state.characters.find((c) => c.office === 'elder')!;
    state.claims = { [VOICES[0]!.id]: { advisorId: elder.id, season: 5, claimedMood: -2 } };

    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    expect(screen.queryByTestId('season-summary-voices')).toBeNull();
    expect(screen.queryByText('The people')).toBeNull();
  });
});
