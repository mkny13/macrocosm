// @vitest-environment jsdom

import * as fs from 'node:fs';
import * as path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VOICES } from '../../src/content/index.ts';
import { newGame, rivalName } from '../../src/engine/index.ts';
import type { GameState } from '../../src/engine/types.ts';
import { claimLine } from '../../src/engine/voices.ts';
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
      text: `The ${rivalName(state)} raided at dawn. Survivors report: "They took little. We held."`,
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

    expect(screen.getByText(new RegExp(`${rivalName(state)} raided`, 'i'))).toBeDefined();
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

  it('prevents background interaction and advancing another season while summary is open', () => {
    localStorage.clear();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));

    // End season 0
    fireEvent.click(screen.getByRole('button', { name: /End the season/ }));
    const confirm = screen.queryByTestId('end-season');
    if (confirm) fireEvent.click(confirm);

    // Summary is visible
    expect(screen.getByTestId('season-summary')).toBeDefined();

    // Background stage is inert
    const stage = document.querySelector('main.stage');
    expect(stage?.hasAttribute('inert')).toBe(true);

    // If an end-season button is attempted to be clicked while summary is open, it does not advance
    const endSeasonBtn = screen.queryByRole('button', { name: /End the season/i });
    if (endSeasonBtn) {
      fireEvent.click(endSeasonBtn);
    }
    // Summary is still for season 0 -> 1 (Season Summary: Spring, Year 1)
    expect(screen.getByText(/Season Summary: Spring, Year 1/i)).toBeDefined();
  });

  it('traps focus within the modal dialog when tabbing', () => {
    const { state } = createTestState();
    render(
      <div>
        <button type="button" data-testid="outside-button">
          Outside
        </button>
        <SeasonSummary state={state} onDismiss={() => {}} />
      </div>,
    );

    const dialog = screen.getByRole('dialog');
    const focusableElements = dialog.querySelectorAll<HTMLElement>(
      'button:not([tabindex="-1"]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    expect(focusableElements.length).toBeGreaterThan(0);
    const firstElement = focusableElements[0]!;
    const lastElement = focusableElements[focusableElements.length - 1]!;

    // Forward tab from last element should wrap to first element
    lastElement.focus();
    expect(document.activeElement).toBe(lastElement);
    fireEvent.keyDown(lastElement, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(firstElement);

    // Backward tab (Shift+Tab) from first element should wrap to last element
    firstElement.focus();
    expect(document.activeElement).toBe(firstElement);
    fireEvent.keyDown(firstElement, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(lastElement);
  });

  it('does not reveal concealed alternate destination or flag mismatch when scout misunderstands destination', () => {
    const state = newGame(42);
    state.turn = 1;
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    state.world.places['place-a'] = {
      id: 'place-a',
      name: 'The Cane River',
      kind: 'river-ford',
      description: 'A rushing river.',
      traits: { game: 50, water: 50, shelter: 50, danger: 50 },
    };
    state.world.places['place-b'] = {
      id: 'place-b',
      name: 'The Dark Cave',
      kind: 'hill-country',
      description: 'A deep cave.',
      traits: { game: 50, water: 50, shelter: 50, danger: 50 },
    };

    state.resolutions.push({
      turn: 0,
      instanceId: 'b-scout',
      briefingId: 'scouts',
      orderedOptionId: 'scout:place-a',
      executedOptionId: 'scout:place-b',
      delegateId: hunter.id,
      misunderstood: true,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    });

    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    // Scout report must reflect the commanded target, concealing the alternate destination
    expect(screen.getByText(/scouted toward The Cane River/i)).toBeDefined();
    expect(screen.queryByText(/scouted toward The Dark Cave/i)).toBeNull();

    // Since the scout reported doing what was commanded, there should be no mismatch badge
    expect(screen.queryByTestId('mismatch-badge')).toBeNull();
  });

  it('excludes environmental and raid resolutions from order cards to avoid exposing concealed lies', () => {
    const state = newGame(42);
    state.turn = 1;
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;

    // 1 real order resolution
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
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    });

    // 1 environmental lie resolution
    state.resolutions.push({
      turn: 0,
      instanceId: 'env0',
      briefingId: 'harsh-winter',
      orderedOptionId: 'endure',
      executedOptionId: 'endure',
      delegateId: elder.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    });

    // 1 raid lie resolution
    state.resolutions.push({
      turn: 0,
      instanceId: 'raid0',
      briefingId: 'rival-raid-plan',
      orderedOptionId: 'raid',
      executedOptionId: 'raid',
      delegateId: hunter.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'partial',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    });

    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    const cards = screen.getAllByTestId('summary-card');
    expect(cards.length).toBe(1);
    expect(screen.queryByText(/harsh-winter/i)).toBeNull();
    expect(screen.queryByText(/rival-raid-plan/i)).toBeNull();
  });

  it('displays no order given when briefing was unanswered and advisor acted independently', () => {
    const state = newGame(42);
    state.turn = 1;
    const elder = state.characters.find((c) => c.office === 'elder')!;

    state.resolutions.push({
      turn: 0,
      instanceId: 'b-alone',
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

    state.log.push({
      turn: 0,
      kind: 'court',
      characterId: elder.id,
      text: `With no word from you, ${elder.name} acted on "Council of Elders" alone.`,
    });

    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    expect(screen.getByText(/No order given/i)).toBeDefined();
    expect(screen.queryByTestId('mismatch-badge')).toBeNull();
  });

  it('displays a Standing orders section with each holder reported result and reported outcome without revealing truth', () => {
    const { state } = createTestState();
    const elder = state.characters.find((c) => c.office === 'elder')!;

    // Add standing order resolutions for prevTurn (turn 0)
    state.resolutions.push({
      turn: 0,
      instanceId: 'standing-so1-0',
      briefingId: 'ration-stores',
      orderedOptionId: 'ration-stores',
      executedOptionId: 'ration-stores',
      delegateId: elder.id,
      misunderstood: false,
      diverted: true,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: { resources: { cohesion: -2 }, delegate: { power: 5 } },
      reportedEffects: { resources: { food: 2, cohesion: -1 } },
      exposed: false,
      standing: true,
    });

    state.log.push({
      turn: 0,
      kind: 'report',
      text: `${elder.name}: "We measured every basket. The stores grow, though the hearths complain." (+2 food, -1 cohesion)`,
      characterId: elder.id,
      standing: true,
    });

    render(<SeasonSummary state={state} onDismiss={() => {}} />);

    // Standing orders section exists
    const standingSection = screen.getByTestId('season-summary-standing');
    expect(standingSection).toBeDefined();
    expect(screen.getByRole('heading', { name: /Standing orders/i })).toBeDefined();

    // Contains holder name and directive label
    expect(standingSection.textContent).toContain(elder.name);
    expect(standingSection.textContent).toContain('Ration the stores');

    // Contains reported text and outcome
    expect(standingSection.textContent).toContain('We measured every basket');
    expect(standingSection.textContent).toContain('went well');

    // Does NOT contain hidden truth (e.g. failure, diverted, lied)
    expect(standingSection.textContent).not.toContain('failed');
    expect(standingSection.textContent).not.toContain('diverted');
  });

  it('shows "The people" with the advisor claim line for prevTurn claims', () => {
    const { state } = createTestState();
    const elder = state.characters.find((c) => c.office === 'elder')!;
    const voice = VOICES[0]!;
    state.claims = { [voice.id]: { advisorId: elder.id, season: 0, claimedMood: -2 } };
    render(<SeasonSummary state={state} onDismiss={() => {}} />);
    const section = screen.getByTestId('season-summary-voices');
    expect(section.textContent).toContain('The people');
    expect(section.textContent).toContain(claimLine(elder.name, voice.name, -2));
  });

  it('omits "The people" when no claim is from prevTurn', () => {
    const { state } = createTestState();
    const elder = state.characters.find((c) => c.office === 'elder')!;
    state.claims = { [VOICES[0]!.id]: { advisorId: elder.id, season: 5, claimedMood: -2 } };
    render(<SeasonSummary state={state} onDismiss={() => {}} />);
    expect(screen.queryByTestId('season-summary-voices')).toBeNull();
    expect(screen.queryByText('The people')).toBeNull();
  });
});
