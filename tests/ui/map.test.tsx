// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import type { Character, PlaceBelief } from '../../src/engine/types.ts';
import { MapOfReports } from '../../src/ui/components/MapOfReports.tsx';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
});

describe('MapOfReports component', () => {
  it('renders all places present in believed and excludes unrevealed places', () => {
    const state = newGame(42);
    // Initially cane-spring and freshwater-sea might be believed, or cane-spring alone
    expect(state.world.believed['cane-spring']).toBeDefined();

    const { rerender } = render(
      <MapOfReports
        believed={state.world.believed}
        here={state.world.here}
        characters={state.characters}
        turn={state.turn}
      />,
    );

    // cane-spring must be rendered
    expect(screen.getByText(/the cane spring/i)).toBeDefined();

    // unrevealed places like salt-flats or cedar-pass should not be rendered
    expect(state.world.believed['salt-flats']).toBeUndefined();
    expect(screen.queryByText(/the salt flats/i)).toBeNull();

    // Now reveal another place in believed
    const updatedBelieved = {
      ...state.world.believed,
      'salt-flats': {
        id: 'salt-flats',
        name: 'the salt flats',
        kind: 'valley' as const,
        traits: { game: 10, water: 10, shelter: 30, danger: 50 },
        reportedTurn: 2,
        reportedBy: state.characters[0]?.id,
      },
    };

    rerender(
      <MapOfReports
        believed={updatedBelieved}
        here={state.world.here}
        characters={state.characters}
        turn={state.turn}
      />,
    );

    expect(screen.getByText(/the salt flats/i)).toBeDefined();
  });

  it('visibly marks the band current location (here) with a camp marker', () => {
    const state = newGame(42);
    const { container } = render(
      <MapOfReports
        believed={state.world.believed}
        here="cane-spring"
        characters={state.characters}
        turn={state.turn}
      />,
    );

    // Camp marker label or indicator is displayed for cane-spring
    expect(screen.getByText(/Camp/)).toBeDefined();
    const campMarker = container.querySelector('.camp-marker');
    expect(campMarker).not.toBeNull();
  });

  it('clicking a place node displays report card with qualitative traits and attribution', () => {
    const state = newGame(42);
    const scout = state.characters.find((c) => c.office === 'huntmaster')!;

    const believed: Record<string, PlaceBelief | undefined> = {
      'cane-spring': {
        id: 'cane-spring',
        name: 'the cane spring',
        kind: 'spring',
        traits: { game: 75, water: 80, shelter: 65, danger: 15 },
        reportedTurn: 0,
      },
      'gazelle-steppe': {
        id: 'gazelle-steppe',
        name: 'the gazelle steppe',
        kind: 'steppe-edge',
        traits: { game: 80, water: 15, shelter: 20, danger: 50 },
        reportedTurn: 5, // turn 5: year 2, Summer
        reportedBy: scout.id,
      },
    };

    render(
      <MapOfReports
        believed={believed}
        here="cane-spring"
        characters={state.characters}
        turn={5}
      />,
    );

    // Click on gazelle steppe node
    const steppeNode = screen.getByRole('button', { name: /the gazelle steppe/i });
    fireEvent.click(steppeNode);

    // Report card appears
    const reportCard = screen.getByTestId('place-report-card');
    expect(reportCard).toBeDefined();

    // Qualitative traits
    expect(screen.getByText(/plenty of game/i)).toBeDefined();
    expect(screen.getByText(/dry creek|scarce water|meagre water/i)).toBeDefined();
    expect(screen.getByText(/tracks of hostile bands|perilous/i)).toBeDefined();

    // Source attribution
    expect(screen.getByText(new RegExp(`Reported by ${scout.name}`, 'i'))).toBeDefined();
    expect(screen.getByText(/year 2/i)).toBeDefined();

    // Now click cane-spring which has no reportedBy (ancestral memory)
    const springNode = screen.getByRole('button', { name: /the cane spring/i });
    fireEvent.click(springNode);

    expect(screen.getByText(/Known from ancestral memory/i)).toBeDefined();
  });

  it('proves data isolation: mutating state.world.places (ground truth) has zero effect on rendered output', () => {
    const state = newGame(42);
    const believed = { ...state.world.believed };

    const { container, rerender } = render(
      <MapOfReports
        believed={believed}
        here={state.world.here}
        characters={state.characters}
        turn={state.turn}
      />,
    );

    const initialHtml = container.innerHTML;

    // Mutate state.world.places ground truth dramatically:
    // Change cane-spring name and traits in ground truth
    state.world.places['cane-spring'] = {
      ...state.world.places['cane-spring']!,
      name: 'TRUTH_LEAK_SECRET_LAND',
      traits: { game: 999, water: 999, shelter: 999, danger: 999 },
    };
    // Add new undiscovered place in ground truth
    state.world.places['secret-oasis'] = {
      id: 'secret-oasis',
      name: 'the secret oasis',
      kind: 'spring',
      description: 'Hidden spring',
      traits: { game: 100, water: 100, shelter: 100, danger: 0 },
    };

    // Re-render MapOfReports with untouched believed prop
    rerender(
      <MapOfReports
        believed={believed}
        here={state.world.here}
        characters={state.characters}
        turn={state.turn}
      />,
    );

    const postMutationHtml = container.innerHTML;
    expect(postMutationHtml).toBe(initialHtml);
    expect(screen.queryByText(/TRUTH_LEAK_SECRET_LAND/)).toBeNull();
    expect(screen.queryByText(/the secret oasis/)).toBeNull();
  });
});
