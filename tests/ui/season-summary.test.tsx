// @vitest-environment jsdom

import * as fs from 'node:fs';
import * as path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import type { GameState } from '../../src/engine/types.ts';
import { App } from '../../src/ui/App.tsx';
import { SeasonSummary } from '../../src/ui/components/SeasonSummary.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

describe('SeasonSummary component', () => {
  function createTestState(): { state: GameState; prevTurn: number } {
    const state = newGame(42);
    // Move to turn 1 so prevTurn is 0
    state.turn = 1;
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    // Resolution 1: Normal match
    state.resolutions.push({
      turn: 0,
      instanceId: 'b1',
      briefingId: 'council-elders',
      orderedOptionId: 'listen',
      executedOptionId: 'listen',
      delegateId: elder.id,
      misunderstood: false,
      diverted: false,
      outcome: 'success',
      reportedOutcome: 'success',
      lied: false,
      trueEffects: { resources: { cohesion: 10 } },
      reportedEffects: { resources: { cohesion: 10 } },
      exposed: false,
    });

    // Resolution 2: Mismatch (e.g. misunderstood or diverted)
    state.resolutions.push({
      turn: 0,
      instanceId: 'b2',
      briefingId: 'hunt-plains',
      orderedOptionId: 'hunt-deep',
      executedOptionId: 'hunt-cautious',
      delegateId: hunter.id,
      misunderstood: true,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'partial',
      lied: true,
      trueEffects: { resources: { food: -10 } },
      reportedEffects: { resources: { food: 5 } },
      exposed: false,
    });

    // Seasonal events for turn 0
    state.log.push({
      turn: 0,
      kind: 'threat',
      text: 'The Ash Clan raided at dawn. Survivors report: "They took little. We held."',
      characterId: hunter.id,
    });
    state.log.push({
      turn: 0,
      kind: 'whisper',
      text: `${elder.name} whispers: "Watch ${hunter.name}. They speak against you."`,
      characterId: elder.id,
    });
    state.log.push({
      turn: 0,
      kind: 'census',
      text: 'The winter count differs from what you were told: food -15.',
    });

    // Older resolution from turn 99 (should not be in summary)
    state.resolutions.push({
      turn: 99,
      instanceId: 'bOld',
      briefingId: 'council-elders',
      orderedOptionId: 'listen',
      executedOptionId: 'listen',
      delegateId: elder.id,
      misunderstood: false,
      diverted: false,
      outcome: 'success',
      reportedOutcome: 'success',
      lied: false,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    });

    return { state, prevTurn: 0 };
  }

  it('renders modal dialog with required accessibility and test attributes', () => {
    const { state } = createTestState();
    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeDefined();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('data-testid')).toBe('season-summary');
  });

  it('displays briefing title, delegate name/portrait, ordered option, reported action, outcome, and resource changes', () => {
    const { state } = createTestState();
    const elder = state.characters.find((c) => c.office === 'elder')!;
    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    // Delegate name
    expect(screen.getAllByText(new RegExp(elder.name, 'i')).length).toBeGreaterThan(0);

    // Outcome description
    expect(screen.getByText(/went well/i)).toBeDefined();

    // Resource changes reported (+10 cohesion, +5 food)
    expect(screen.getByText(/\+10 cohesion/i)).toBeDefined();
    expect(screen.getByText(/\+5 food/i)).toBeDefined();
  });

  it('visually highlights orders where ordered differs from reported done (mismatch)', () => {
    const { state } = createTestState();
    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    const mismatchElements = document.querySelectorAll('.mismatch');
    expect(mismatchElements.length).toBeGreaterThan(0);
  });

  it('displays seasonal events from state.log for prevTurn (threats, whispers, census)', () => {
    const { state } = createTestState();
    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    expect(screen.getByText(/Ash Clan raided/i)).toBeDefined();
    expect(screen.getByText(/whispers:/i)).toBeDefined();
    expect(screen.getByText(/winter count differs/i)).toBeDefined();
  });

  it('calls onDismiss when primary continue button is clicked or Escape key is pressed', () => {
    const { state } = createTestState();
    const onDismiss = vi.fn();
    render(<SeasonSummary state={state} onDismiss={onDismiss} />);

    const continueBtn = screen.getByRole('button', { name: /continue/i });
    fireEvent.click(continueBtn);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it('satisfies strict fog of war: source code has zero references to hidden truth fields', () => {
    const filePath = path.resolve(__dirname, '../../src/ui/components/SeasonSummary.tsx');
    expect(fs.existsSync(filePath)).toBe(true);
    const content = fs.readFileSync(filePath, 'utf-8');

    // Forbidden hidden truth references
    expect(content).not.toMatch(/\b(r\.)?lied\b/);
    expect(content).not.toMatch(/\b(r\.)?diverted\b/);
    expect(content).not.toMatch(/\b(r\.)?trueEffects\b/);
    // We allow reportedOutcome, but not r.outcome
    expect(content).not.toMatch(/\br\.outcome\b/);
    expect(content).not.toMatch(/\boutcome\s*:\s*Outcome\b/);
  });

  it('integrates with App: ending a season displays SeasonSummary, and dismissing closes it', () => {
    localStorage.clear();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));

    // Season 0: Summary should not be present
    expect(screen.queryByTestId('season-summary')).toBeNull();

    // End season 0
    fireEvent.click(screen.getByRole('button', { name: /End the season/ }));
    const confirm = screen.queryByTestId('end-season');
    if (confirm) fireEvent.click(confirm);

    // Summary should now be visible
    expect(screen.getByTestId('season-summary')).toBeDefined();

    // Dismiss summary via continue button
    const continueBtn = screen.getByRole('button', { name: /continue/i });
    fireEvent.click(continueBtn);

    // Summary should now be gone
    expect(screen.queryByTestId('season-summary')).toBeNull();
  });
});
