// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newGame, observe, upgradeSave } from '../../src/engine/index.ts';
import type { Character, PlaceBelief } from '../../src/engine/types.ts';
import { App } from '../../src/ui/App.tsx';
import { formatAttribution, MapOfReports } from '../../src/ui/components/MapOfReports.tsx';
import { computeMapLayout, intersects, PLACE_COORDS } from '../../src/ui/components/mapLayout.ts';

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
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

  it('provides accessible touch hit areas with radius >= 70 SVG units for all place nodes', () => {
    const state = newGame(42);
    const { container } = render(
      <MapOfReports
        believed={state.world.believed}
        here={state.world.here}
        characters={state.characters}
        turn={state.turn}
      />,
    );

    const hitAreas = container.querySelectorAll('.place-node .node-hit-area');
    expect(hitAreas.length).toBeGreaterThan(0);
    for (const hitArea of hitAreas) {
      const r = Number(hitArea.getAttribute('r'));
      expect(r).toBeGreaterThanOrEqual(70);
    }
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
    expect(
      screen.getByText(new RegExp(`Reported by ${scout.name}, Summer of year 2`, 'i')),
    ).toBeDefined();

    // Now click cane-spring which has no reportedBy (ancestral memory)
    const springNode = screen.getByRole('button', { name: /the cane spring/i });
    fireEvent.click(springNode);

    expect(screen.getByText(/Known from ancestral memory/i)).toBeDefined();

    // Close button dismisses the card
    const closeBtn = screen.getByRole('button', { name: /close report/i });
    fireEvent.click(closeBtn);
    expect(screen.queryByTestId('place-report-card')).toBeNull();
  });

  it('distinguishes arrival observation from initial ancestral knowledge', () => {
    const characters: Character[] = [];
    const initialBelief: PlaceBelief = {
      id: 'cane-spring',
      name: 'the cane spring',
      kind: 'spring',
      traits: { game: 50, water: 50, shelter: 50, danger: 50 },
      reportedTurn: 0,
    };
    const arrivalBelief: PlaceBelief = {
      id: 'fertile-terrace',
      name: 'the fertile terrace',
      kind: 'hill-country',
      traits: { game: 60, water: 60, shelter: 50, danger: 20 },
      reportedTurn: 3, // Turn 3: Winter of Year 1
    };

    expect(formatAttribution(initialBelief, characters)).toBe('Known from ancestral memory');
    expect(formatAttribution(arrivalBelief, characters)).toBe(
      'Observed upon arrival, Winter of year 1',
    );
  });

  it('supports keyboard navigation to open place reports', () => {
    const believed: Record<string, PlaceBelief | undefined> = {
      'cane-spring': {
        id: 'cane-spring',
        name: 'the cane spring',
        kind: 'spring',
        traits: { game: 50, water: 50, shelter: 50, danger: 50 },
        reportedTurn: 0,
      },
    };

    render(<MapOfReports believed={believed} here="cane-spring" characters={[]} turn={0} />);

    const springNode = screen.getByRole('button', { name: /the cane spring/i });
    fireEvent.keyDown(springNode, { key: 'Enter' });
    expect(screen.getByTestId('place-report-card')).toBeDefined();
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

  it('renders a seen place as seen and a scouted-only place as reported', () => {
    const state = newGame(42);
    const scout = state.characters.find((c) => c.office === 'huntmaster')!;
    const believed: Record<string, PlaceBelief | undefined> = {
      'cane-spring': {
        id: 'cane-spring',
        name: 'the cane spring',
        kind: 'spring',
        traits: { game: 75, water: 80, shelter: 65, danger: 15 },
        reportedTurn: 0,
        seenTurn: 0,
      },
      'gazelle-steppe': {
        id: 'gazelle-steppe',
        name: 'the gazelle steppe',
        kind: 'steppe-edge',
        traits: { game: 80, water: 15, shelter: 20, danger: 50 },
        reportedTurn: 5,
        reportedBy: scout.id,
      },
    };

    render(
      <MapOfReports
        believed={believed}
        here="cane-spring"
        characters={state.characters}
        turn={5}
        trail={['cane-spring']}
      />,
    );

    const seenNode = screen.getByRole('button', { name: /the cane spring/i });
    const reportedNode = screen.getByRole('button', { name: /the gazelle steppe/i });
    expect(seenNode.classList.contains('is-seen')).toBe(true);
    expect(seenNode.classList.contains('is-reported')).toBe(false);
    expect(reportedNode.classList.contains('is-reported')).toBe(true);
    expect(reportedNode.classList.contains('is-seen')).toBe(false);
  });

  it('draws the trail as a path through the visited places in order, with a mark per stay', () => {
    const state = newGame(42);
    const trail = ['cane-spring', 'freshwater-sea', 'oak-ridge'];
    const { container } = render(
      <MapOfReports
        believed={state.world.believed}
        here="oak-ridge"
        characters={state.characters}
        turn={state.turn}
        trail={trail}
      />,
    );

    const path = container.querySelector('.map-trail');
    expect(path).not.toBeNull();
    const d = path!.getAttribute('d')!;
    const pts = trail.map((id) => PLACE_COORDS[id]!);
    const expected = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    expect(d).toBe(expected);

    const marks = container.querySelectorAll('.map-trail-mark');
    expect(marks.length).toBe(trail.length);
  });

  it('draws stay marks above the place circles so they are visible', () => {
    const state = newGame(42);
    const trail = ['cane-spring', 'freshwater-sea', 'oak-ridge'];
    const { container } = render(
      <MapOfReports
        believed={state.world.believed}
        here="oak-ridge"
        characters={state.characters}
        turn={state.turn}
        trail={trail}
      />,
    );
    const places = container.querySelector('.places')!;
    const marks = container.querySelector('.trail-marks')!;
    expect(marks).not.toBeNull();
    // Later in document order = painted on top of the opaque node circles.
    expect(places.compareDocumentPosition(marks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // And not buried at a node centre.
    const centres = trail.map((id) => PLACE_COORDS[id]!);
    for (const m of container.querySelectorAll('.map-trail-mark')) {
      const cx = Number(m.getAttribute('cx'));
      const cy = Number(m.getAttribute('cy'));
      expect(centres.some((c) => c.x === cx && c.y === cy)).toBe(false);
    }
  });

  it('loads a version-3 save with no seenTurn or trail through upgradeSave and renders', () => {
    const state = newGame(42);
    const raw = JSON.parse(JSON.stringify(state));
    delete raw.world.trail;
    for (const b of Object.values(raw.world.believed)) {
      if (b) delete (b as Record<string, unknown>).seenTurn;
    }

    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(loaded!.world.trail).toBeUndefined();

    render(
      <MapOfReports
        believed={loaded!.world.believed}
        here={loaded!.world.here}
        characters={loaded!.characters}
        turn={loaded!.turn}
        trail={loaded!.world.trail ?? []}
      />,
    );
    expect(screen.getByText(/the cane spring/i)).toBeDefined();
  });
});

describe('App view toggle', () => {
  it('switches between camp scene and Map of reports without interrupting council chat or game state', () => {
    const state = newGame(42);
    localStorage.setItem('macrocosm.save.v3', JSON.stringify(state));

    render(<App />);

    // Starts in camp view: Scene is visible
    expect(screen.getByRole('img', { name: /your camp/i })).toBeDefined();
    expect(screen.queryByRole('img', { name: /map of reported places/i })).toBeNull();

    // Council chat is rendered
    expect(screen.getAllByTestId('briefing').length).toBeGreaterThan(0);

    // Click "Map of reports" toggle button
    const mapTab = screen.getByRole('tab', { name: /map of reports/i });
    fireEvent.click(mapTab);

    // Map of reports is now visible
    expect(screen.getByRole('img', { name: /map of reported places/i })).toBeDefined();
    expect(screen.queryByRole('img', { name: /your camp/i })).toBeNull();

    // Council chat remains docked and visible
    expect(screen.getAllByTestId('briefing').length).toBeGreaterThan(0);

    // Click "Camp" toggle button
    const campTab = screen.getByRole('tab', { name: /^camp$/i });
    fireEvent.click(campTab);

    // Camp scene is restored
    expect(screen.getByRole('img', { name: /your camp/i })).toBeDefined();
    expect(screen.queryByRole('img', { name: /map of reported places/i })).toBeNull();
  });
});

describe('computeMapLayout (phone map)', () => {
  const phone = { width: 412, height: 400 };

  function allBeliefs(ids: string[]): Record<string, PlaceBelief> {
    const state = newGame(42);
    const out: Record<string, PlaceBelief> = {};
    for (const id of ids) {
      out[id] = state.world.believed[id] ?? {
        id,
        name: `the ${id.replace(/-/g, ' ')}`,
        kind: 'spring',
        traits: { game: 50, water: 50, shelter: 50, danger: 50 },
        reportedTurn: 0,
      };
    }
    return out;
  }

  function check(believed: Record<string, PlaceBelief | undefined>, here: string) {
    const layout = computeMapLayout(believed, here, phone);
    const { viewBox: vb } = layout;
    const inside = (b: { x: number; y: number; w: number; h: number }) =>
      b.x >= vb.x - 0.01 &&
      b.y >= vb.y - 0.01 &&
      b.x + b.w <= vb.x + vb.w + 0.01 &&
      b.y + b.h <= vb.y + vb.h + 0.01;
    const items = layout.nodes.flatMap((n) => [
      { name: `label:${n.id}`, box: n.labelBox, own: n.id },
      ...(n.campBox ? [{ name: `camp:${n.id}`, box: n.campBox, own: n.id }] : []),
    ]);
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        expect(
          intersects(items[i]!.box, items[j]!.box),
          `${items[i]!.name} x ${items[j]!.name}`,
        ).toBe(false);
      }
      for (const n of layout.nodes) {
        expect(intersects(items[i]!.box, n.box), `${items[i]!.name} x node:${n.id}`).toBe(false);
      }
      expect(inside(items[i]!.box), `${items[i]!.name} inside viewBox`).toBe(true);
    }
    for (const n of layout.nodes) {
      expect(inside(n.box), `node ${n.id} inside viewBox`).toBe(true);
      const c = PLACE_COORDS[n.id]!;
      expect(c.x >= vb.x && c.x <= vb.x + vb.w && c.y >= vb.y && c.y <= vb.y + vb.h).toBe(true);
    }
    // Viewbox matches the container aspect: no letterboxing.
    expect(vb.w / vb.h).toBeCloseTo(phone.width / phone.height, 1);
    return layout;
  }

  it('starting world: no label/node/camp overlap and viewBox holds every known place', () => {
    const state = newGame(42);
    const layout = check(state.world.believed, state.world.here);
    // Zoomed in: far smaller than the old fixed 1000x620 map.
    expect(layout.viewBox.w).toBeLessThan(700);
    // Labels render at 13-15 CSS px on a 412px-wide screen.
    expect(layout.fontPx).toBeGreaterThanOrEqual(13);
    expect(layout.fontPx).toBeLessThanOrEqual(15);
  });

  it('the cane spring label is not covered by the long river ford, and Camp covers no label', () => {
    const b = allBeliefs(['cane-spring', 'long-river-ford', 'oak-ridge']);
    check(b, 'oak-ridge');
    check(b, 'cane-spring');
  });

  it('stays clean after a few discoveries and with every place known', () => {
    const ids = Object.keys(PLACE_COORDS);
    for (const here of ['cane-spring', 'oak-ridge', 'long-river-ford']) {
      check(allBeliefs(ids.slice(0, 5)), here === 'oak-ridge' ? 'oak-ridge' : ids[4]!);
      check(allBeliefs(ids), here);
    }
  });

  it('places 12 places and 4 met clans on Pixel 7 without any label/clan/node/camp collisions', () => {
    const ids = Object.keys(PLACE_COORDS);
    const clans = [
      { id: 'c1', name: 'the Heron Folk', placeId: 'cedar-pass' },
      { id: 'c2', name: 'the Tamarisk Clan', placeId: 'freshwater-sea' },
      { id: 'c3', name: 'the Red Stone Kin', placeId: 'oak-ridge' },
      { id: 'c4', name: 'the Salt Walkers', placeId: 'cane-spring' },
    ];
    const layout = computeMapLayout(
      allBeliefs(ids),
      'fertile-terrace',
      { width: 412, height: 746 },
      clans,
    );
    expect(layout.clans.length).toBe(4);
    const items = [
      ...layout.nodes.map((n) => ({ name: `label:${n.id}`, box: n.labelBox })),
      ...layout.nodes.flatMap((n) => (n.campBox ? [{ name: `camp:${n.id}`, box: n.campBox }] : [])),
      ...layout.clans.map((c) => ({ name: `clan:${c.id}`, box: c.box })),
    ];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        expect(
          intersects(items[i]!.box, items[j]!.box),
          `${items[i]!.name} x ${items[j]!.name}`,
        ).toBe(false);
      }
      for (const n of layout.nodes) {
        expect(intersects(items[i]!.box, n.box), `${items[i]!.name} x node:${n.id}`).toBe(false);
      }
    }
  });
});

describe('MapOfReports away parties (#295)', () => {
  it('marks a scouting party on the route toward its target, only while away', () => {
    const state = newGame(42);
    const target = Object.keys(state.world.believed).find((id) => id !== state.world.here)!;
    const props = {
      believed: state.world.believed,
      here: state.world.here,
      characters: state.characters,
      turn: state.turn,
    };
    const { container, rerender } = render(<MapOfReports {...props} />);
    expect(container.querySelectorAll('.away-marker').length).toBe(0);
    rerender(
      <MapOfReports
        {...props}
        away={[{ kind: 'scout', leaderId: state.characters[0]!.id, toPlaceId: target }]}
      />,
    );
    expect(container.querySelectorAll('.away-marker').length).toBe(1);
  });

  it('formats attribution with Sowing/Harvest in chiefdom era and tribal seasons before settling', () => {
    const state = newGame(42, { start: 'settling' });
    const since = state.settlement!.sinceTurn; // turn 16 -> Sowing of year 5
    const settledBelief: PlaceBelief = {
      ...state.world.believed[state.world.here]!,
      reportedBy: state.characters[0]!.id,
      reportedTurn: since + 1, // turn 17 -> Harvest of year 5
    };
    const preBelief: PlaceBelief = {
      ...state.world.believed[state.world.here]!,
      reportedBy: undefined,
      reportedTurn: 5, // pre-settling -> Summer of year 2
    };
    expect(
      formatAttribution(settledBelief, state.characters, state.era, state.settlement),
    ).toContain('Harvest of year 5');
    expect(formatAttribution(preBelief, state.characters, state.era, state.settlement)).toContain(
      'Summer of year 2',
    );
    // Default (tribal) remains backward-compatible when era is omitted
    expect(formatAttribution(settledBelief, state.characters)).toContain('Summer of year 5');
  });
});

describe('MapOfReports settled territory and borders (#550)', () => {
  it('draws seen settlement territory that spreads as the settlement grows and distinguishes reported far fields', () => {
    const state = newGame(42, { start: 'settling' });
    const small = {
      believed: state.world.believed,
      here: state.world.here,
      characters: state.characters,
      turn: state.turn,
      era: state.era,
      settlement: { sinceTurn: state.settlement!.sinceTurn },
      observedSettlement: {
        ...observe(state).settlement!,
        nearFields: { band: 2, words: 'a few scratched plots', draw: 2 },
      },
      reportedFields: 10,
    };

    const { container, rerender } = render(<MapOfReports {...small} />);
    const seenBorderSmall = container.querySelector('.settlement-territory.is-seen');
    const farBorderSmall = container.querySelector('.settlement-territory.is-reported');
    expect(seenBorderSmall).not.toBeNull();
    expect(farBorderSmall).not.toBeNull();
    const rSmall = Number(seenBorderSmall!.getAttribute('r'));
    const rFarSmall = Number(farBorderSmall!.getAttribute('r'));
    expect(rFarSmall).toBeGreaterThanOrEqual(rSmall);

    rerender(
      <MapOfReports
        {...small}
        observedSettlement={{
          ...small.observedSettlement,
          nearFields: { band: 5, words: 'broad tilled fields', draw: 6 },
          completed: ['granary', 'wall'],
        }}
        reportedFields={80}
      />,
    );
    const seenBorderLarge = container.querySelector('.settlement-territory.is-seen');
    const farBorderLarge = container.querySelector('.settlement-territory.is-reported');
    expect(Number(seenBorderLarge!.getAttribute('r'))).toBeGreaterThan(rSmall);
    expect(Number(farBorderLarge!.getAttribute('r'))).toBeGreaterThan(rFarSmall);
  });
});
