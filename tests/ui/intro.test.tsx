// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTRO_BEATS, INTRO_CONTENT } from '../../src/content/index.ts';
import { introBeatSchema } from '../../src/content/schema.ts';
import { newGame } from '../../src/engine/index.ts';
import { App } from '../../src/ui/App.tsx';
import { Intro } from '../../src/ui/components/Intro.tsx';
import { Title } from '../../src/ui/components/Screens.tsx';

beforeEach(() => {
  localStorage.clear();
  delete (window as unknown as { claude?: unknown }).claude;
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

describe('Intro content and schema', () => {
  it('validates intro beats schema with 3 to 5 narration beats', () => {
    expect(INTRO_BEATS.length).toBeGreaterThanOrEqual(3);
    expect(INTRO_BEATS.length).toBeLessThanOrEqual(5);
    for (const beat of INTRO_BEATS) {
      expect(() => introBeatSchema.parse(beat)).not.toThrow();
    }
  });

  it('validates intro content structure and placeholders', () => {
    expect(INTRO_CONTENT.slides.length).toBeGreaterThanOrEqual(3);
    expect(INTRO_CONTENT.slides.length).toBeLessThanOrEqual(5);
    expect(INTRO_CONTENT.advisorGreetings.length).toBeGreaterThanOrEqual(2);
    expect(INTRO_CONTENT.coachedSteps.length).toBeGreaterThanOrEqual(3);
    expect(INTRO_CONTENT.voiceIntro).toBeDefined();

    // Placeholder check in slides
    const allSlideText = INTRO_CONTENT.slides.map((s) => `${s.title} ${s.body}`).join(' ');
    expect(allSlideText).toContain('{leader}');
    expect(allSlideText).toContain('{tribe}');
    expect(allSlideText).toContain('{here}');
    expect(allSlideText).toContain('{rival}');
  });
});

describe('Intro component narration slides', () => {
  it('advances through slides with Continue and Previous controls', () => {
    const state = newGame(42);
    const onComplete = vi.fn();

    render(<Intro state={state} onComplete={onComplete} onSkip={() => {}} />);

    // First slide should display seed-specific substituted leader, tribe, place, or rival
    expect(screen.getAllByText(new RegExp(state.leaderName, 'i')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /continue|next/i })).toBeDefined();

    // Advance to next slide
    fireEvent.click(screen.getByRole('button', { name: /continue|next/i }));

    // Previous button should now be enabled / visible
    const prevBtn = screen.getByRole('button', { name: /previous|back/i });
    expect(prevBtn).toBeDefined();
    fireEvent.click(prevBtn);

    // Back on first slide
    expect(screen.getAllByText(new RegExp(state.leaderName, 'i')).length).toBeGreaterThanOrEqual(1);
  });
});

describe('Intro component council introduction', () => {
  it('presents starting advisors with dialogue and allows inspecting dossier', () => {
    const state = newGame(42);
    render(<Intro state={state} onComplete={() => {}} onSkip={() => {}} />);

    // Advance through all narration slides into council introduction
    while (
      screen.queryByTestId('council-intro') === null &&
      screen.queryByRole('button', { name: /continue|next/i })
    ) {
      fireEvent.click(screen.getByRole('button', { name: /continue|next/i }));
    }

    const councilIntro = screen.getByTestId('council-intro');
    expect(councilIntro).toBeDefined();

    // Both starting advisors (Keeper of Lore and Hunt Master) should be present
    expect(screen.getByText(/Keeper of Lore/i)).toBeDefined();
    expect(screen.getByText(/Hunt Master|Master of the Hunt/i)).toBeDefined();

    // Inspect dossier button opens AdvisorSheet
    const inspectButtons = screen.getAllByRole('button', { name: /inspect dossier|dossier/i });
    expect(inspectButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(inspectButtons[0]!);

    expect(screen.getByTestId('advisor')).toBeDefined();
    // Close dossier
    fireEvent.click(screen.getAllByRole('button', { name: /close/i })[0]!);
    expect(screen.queryByTestId('advisor')).toBeNull();
  });

  it('includes voice intro when window.claude is present and omits it cleanly when absent', () => {
    const state = newGame(42);

    // Absent window.claude
    const { unmount } = render(<Intro state={state} onComplete={() => {}} onSkip={() => {}} />);
    while (
      screen.queryByTestId('council-intro') === null &&
      screen.queryByRole('button', { name: /continue|next/i })
    ) {
      fireEvent.click(screen.getByRole('button', { name: /continue|next/i }));
    }
    expect(screen.queryByTestId('voice-intro')).toBeNull();
    unmount();

    // Active window.claude
    (window as unknown as { claude: unknown }).claude = { active: true };
    render(<Intro state={state} onComplete={() => {}} onSkip={() => {}} />);
    while (
      screen.queryByTestId('council-intro') === null &&
      screen.queryByRole('button', { name: /continue|next/i })
    ) {
      fireEvent.click(screen.getByRole('button', { name: /continue|next/i }));
    }
    expect(screen.getByTestId('voice-intro')).toBeDefined();
    expect(screen.getByText(/Talk|Summon/i)).toBeDefined();
  });
});

describe('Coached matter walkthrough', () => {
  it('guides player through order, delegation, attention, and ending season', () => {
    const state = newGame(42);
    const onComplete = vi.fn();

    render(<Intro state={state} onComplete={onComplete} onSkip={() => {}} />);

    // Advance through slides and council intro into coached matter
    while (
      screen.queryByTestId('coached-matter') === null &&
      screen.queryByRole('button', { name: /continue|next|proceed|step forward/i })
    ) {
      fireEvent.click(screen.getByRole('button', { name: /continue|next|proceed|step forward/i }));
    }

    const coachedSection = screen.getByTestId('coached-matter');
    expect(coachedSection).toBeDefined();

    // Coach highlights and steps
    expect(screen.getAllByText(/order|delegat|attention|season/i).length).toBeGreaterThanOrEqual(1);

    // Advance through coached steps to finish button
    while (screen.queryByRole('button', { name: /next step/i })) {
      fireEvent.click(screen.getByRole('button', { name: /next step/i }));
    }

    // Completing or skipping coached matter triggers onComplete
    const finishBtn = screen.getByRole('button', { name: /finish intro|begin ruling|done/i });
    fireEvent.click(finishBtn);
    expect(onComplete).toHaveBeenCalled();
  });
});

describe('Skip the telling preference persistence', () => {
  it('renders skip control on Title and persists to localStorage', () => {
    expect(localStorage.getItem('macrocosm.skipIntro')).toBeNull();

    render(<Title onStart={() => {}} />);

    const skipCheckbox = screen.getByRole('checkbox', { name: /skip the telling/i });
    expect(skipCheckbox).toBeDefined();
    expect((skipCheckbox as HTMLInputElement).checked).toBe(false);

    fireEvent.click(skipCheckbox);
    expect((skipCheckbox as HTMLInputElement).checked).toBe(true);
    expect(localStorage.getItem('macrocosm.skipIntro')).toBe('true');

    cleanup();

    // Reload with stored preference
    render(<Title onStart={() => {}} />);
    const reloadedCheckbox = screen.getByRole('checkbox', { name: /skip the telling/i });
    expect((reloadedCheckbox as HTMLInputElement).checked).toBe(true);
  });

  it('App shows Intro for new game unless skipped', () => {
    // Without skip, new game shows intro
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    expect(screen.getByTestId('intro-container')).toBeDefined();

    cleanup();
    localStorage.removeItem('macrocosm.save.v3');

    // With skip enabled, new game immediately shows stage / camp
    localStorage.setItem('macrocosm.skipIntro', 'true');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    expect(screen.queryByTestId('intro-container')).toBeNull();
    expect(screen.getByRole('img', { name: 'Your camp' })).toBeDefined();
  });
});
