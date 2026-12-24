// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  bandOf,
  NEAR_FIELDS_CAP,
  newGame,
  observe,
  reduce,
  upgradeSave,
} from '../../src/engine/index.ts';
import { MapOfReports } from '../../src/ui/components/MapOfReports.tsx';
import { Scene } from '../../src/ui/components/Scene.tsx';

afterEach(cleanup);

/** A v3 save made mid-journey before #550: the scribe's report has no near fields or builds. */
function oldJourneySave(fields: number) {
  const home = newGame(16, { start: 'settling' });
  home.settlement!.fields = fields;
  const regent = home.characters.find((c) => c.alive)!;
  const placeId = Object.keys(home.world.places).find((id) => id !== home.settlement!.placeId)!;
  const away = reduce(home, {
    type: 'startJourney',
    target: { kind: 'place', placeId },
    regentId: regent.id,
  });
  const raw = JSON.parse(JSON.stringify(away));
  const report = raw.journey.scribeReport.observed.settlement;
  delete report.nearFields;
  delete report.builds;
  delete report.completed;
  return raw;
}

describe('loading a pre-#550 save during a journey', () => {
  it('fills in the settlement sight the old report lacks, keeping near fields capped', () => {
    const loaded = upgradeSave(oldJourneySave(200))!;
    const seen = observe(loaded).settlement!;
    expect(seen.builds).toEqual([]);
    expect(seen.completed).toEqual([]);
    expect(seen.nearFields.band).toBe(bandOf(loaded.seed, 'fields', NEAR_FIELDS_CAP));
    expect(seen.nearFields.band).toBeLessThan(seen.fields.band);

    const small = upgradeSave(oldJourneySave(6))!;
    expect(observe(small).settlement!.nearFields).toEqual(observe(small).settlement!.fields);
  });

  it('renders the camp and the map', () => {
    const state = upgradeSave(oldJourneySave(12))!;
    expect(() =>
      render(<Scene state={state} onSelect={() => {}} selectedId={null} />),
    ).not.toThrow();
    expect(() =>
      render(
        <MapOfReports
          believed={state.world.believed}
          here={state.world.here}
          characters={state.characters}
          turn={state.turn}
          era={state.era}
          observedSettlement={observe(state).settlement}
          journey={state.journey}
        />,
      ),
    ).not.toThrow();
  });
});
