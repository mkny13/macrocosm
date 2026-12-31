import { JOURNEY_CONTENT } from '../content/index.ts';
import { byId, living } from './characters.ts';
import { clanFeelingWords, clanName } from './clans.ts';
import { crisisPending, startCrisis } from './crisis.ts';
import { isHarvestBeat, log } from './log.ts';
import { observeDirect, sight } from './observation.ts';
import { getNeighbors, revealPlace } from './places.ts';
import { applyResources } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import type {
  Character,
  GameState,
  JourneyState,
  JourneyTarget,
  Observed,
  ObservedSight,
  ScribeBias,
  ScribeReport,
} from './types.ts';

export const JOURNEY_FOOD_COST = JOURNEY_CONTENT.foodCost;

function fillLine(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) =>
    vars[k] !== undefined ? String(vars[k]) : m,
  );
}

function homeNameOf(state: GameState): string {
  const id = state.settlement?.placeId ?? state.world.here;
  return state.world.believed[id]?.name ?? state.world.places[id]?.name ?? id;
}

/** Determines the scribe's reporting bias from the regent holding the seat. */
export function scribeBiasOf(regent: Character): ScribeBias {
  if (regent.traits.honesty < 50 || regent.motivator === 'power' || regent.traits.ambition >= 65) {
    return 'flattering';
  }
  if (regent.quirks.includes('cautious') || regent.favor < 0) {
    return 'alarmist';
  }
  return 'loyal';
}

function shiftSight(
  key: Parameters<typeof sight>[0],
  orig: ObservedSight,
  delta: number,
): ObservedSight {
  const shifted = Math.max(0, orig.band + delta);
  return sight(key, shifted);
}

/** Applies the scribe's bias to a home observation snapshot without leaking ground truth. */
export function applyScribeBias(direct: Observed, bias: ScribeBias): Observed {
  if (bias === 'loyal') {
    return {
      ...direct,
      away: [...direct.away],
      ...(direct.settlement ? { settlement: { ...direct.settlement } } : {}),
    };
  }
  const delta = bias === 'flattering' ? 1 : -1;
  return {
    population: direct.population,
    warriors: bias === 'alarmist' ? shiftSight('warriors', direct.warriors, -1) : direct.warriors,
    food: shiftSight('food', direct.food, delta),
    cohesion: shiftSight('cohesion', direct.cohesion, delta),
    away: [...direct.away],
    ...(direct.settlement
      ? {
          settlement: {
            fields:
              bias === 'flattering'
                ? shiftSight('fields', direct.settlement.fields, 1)
                : direct.settlement.fields,
            herds:
              bias === 'flattering'
                ? shiftSight('herds', direct.settlement.herds, 1)
                : direct.settlement.herds,
            stores: shiftSight('stores', direct.settlement.stores, delta),
            nearFields:
              bias === 'flattering'
                ? shiftSight('fields', direct.settlement.nearFields, 1)
                : direct.settlement.nearFields,
            builds: direct.settlement.builds.map((b) => ({ ...b })),
            completed: [...direct.settlement.completed],
          },
        }
      : {}),
  };
}

/** Builds a delayed, scribe-filtered report of home from a pre-beat snapshot. */
export function buildScribeReport(
  state: GameState,
  direct: Observed,
  asOfTurn: number,
  regent: Character,
): ScribeReport {
  const bias = scribeBiasOf(regent);
  const observed = applyScribeBias(direct, bias);
  const summary = fillLine(JOURNEY_CONTENT.scribeFraming[bias], {
    regent: regent.name,
    home: homeNameOf(state),
  });
  return { asOfTurn, bias, observed, summary };
}

function revealJourneyTarget(
  state: GameState,
  rng: Rng,
  target: JourneyTarget,
): { targetName: string; beatsLeft: number; revealedClan?: JourneyState['revealedClan'] } | null {
  const homeId = state.settlement!.placeId;
  if (target.kind === 'place') {
    const place = state.world.places[target.placeId];
    if (!place || target.placeId === homeId) return null;
    revealPlace(state, target.placeId, undefined, rng, true);
    const beatsLeft = getNeighbors(homeId).includes(target.placeId) ? 1 : 2;
    return { targetName: place.name, beatsLeft };
  }

  const truth = state.clans.truth[target.clanId];
  if (!truth || truth.status === 'gone') return null;
  if (!state.clans.met.includes(target.clanId)) {
    state.clans.met.push(target.clanId);
  }
  const mood = clanFeelingWords(truth.feeling);
  state.clans.believed[target.clanId] = {
    placeId: truth.placeId,
    sizeGuess: truth.size,
    mood,
    lastHeard: state.turn,
    remembered: truth.memories.map((m) => ({ kind: m.kind, turn: m.turn })),
  };
  revealPlace(state, truth.placeId, undefined, rng, true);
  const name = clanName(state, target.clanId);
  const beatsLeft =
    truth.placeId === homeId || getNeighbors(homeId).includes(truth.placeId) ? 1 : 2;
  return {
    targetName: name,
    beatsLeft,
    revealedClan: { clanId: target.clanId, name, size: truth.size, mood, placeId: truth.placeId },
  };
}

/** Returns whether a character is a living home-grown council advisor eligible to serve as regent. */
export function isEligibleRegent(c: Character): boolean {
  return c.alive && c.office !== undefined && !c.clanId;
}

/** Lists all characters eligible to serve as regent while the chief is away. */
export function eligibleRegents(state: GameState): Character[] {
  return state.characters.filter(isEligibleRegent);
}

/** Embarks on a personal journey in the chiefdom era, leaving a chosen regent at home. */
export function startJourney(
  state: GameState,
  rng: Rng,
  target: JourneyTarget,
  regentId: string,
): boolean {
  if (state.era !== 'chiefdom' || !state.settlement) return false;
  if (state.journey) return false;
  if (state.believed.food < JOURNEY_FOOD_COST) return false;
  const regent = byId(state, regentId);
  if (!regent || !isEligibleRegent(regent)) return false;

  const revealed = revealJourneyTarget(state, rng, target);
  if (!revealed) return false;

  applyResources(state.resources, { food: -JOURNEY_FOOD_COST });
  applyResources(state.believed, { food: -JOURNEY_FOOD_COST });

  const scribeReport = buildScribeReport(state, observeDirect(state), state.turn, regent);
  state.journey = {
    target,
    regentId,
    startedTurn: state.turn,
    beatsLeft: revealed.beatsLeft,
    scribeReport,
    regentActions: [],
    ...(revealed.revealedClan ? { revealedClan: revealed.revealedClan } : {}),
  };

  const template =
    target.kind === 'place' ? JOURNEY_CONTENT.departPlace : JOURNEY_CONTENT.departClan;
  log(
    state,
    'season',
    fillLine(template, {
      regent: regent.name,
      home: homeNameOf(state),
      target: revealed.targetName,
    }),
    regent.id,
  );
  return true;
}

/** Ends the active journey and returns the chief home. */
export function returnHome(state: GameState, early = true): boolean {
  if (state.era !== 'chiefdom' || !state.settlement || !state.journey) return false;
  const regent = byId(state, state.journey.regentId);
  const template = early ? JOURNEY_CONTENT.returnEarly : JOURNEY_CONTENT.returnHome;
  log(
    state,
    'season',
    fillLine(template, {
      regent: regent?.name ?? 'the regent',
      home: homeNameOf(state),
    }),
    regent?.id,
  );
  state.journey = undefined;
  return true;
}

/** Has a living regent decide sowing on a Sowing beat before production runs. */
export function applyRegentSowing(state: GameState): void {
  if (state.era !== 'chiefdom' || !state.settlement || !state.journey) return;
  const regent = byId(state, state.journey.regentId);
  if (!regent?.alive) return;
  const s = state.settlement;
  if (!isHarvestBeat(state) && s.sown === undefined && s.fields > 0) {
    const plots = Math.max(1, Math.floor(s.fields / 2));
    s.sown = plots;
    state.journey.regentActions.push(
      fillLine(JOURNEY_CONTENT.regentActions.sow, { regent: regent.name, plots }),
    );
  }
}

function applyRegentStewardship(state: GameState, regent: Character, journey: JourneyState): void {
  const s = state.settlement!;
  regent.power = clamp(regent.power + 5, 0, 100);
  regent.traits.ambition = clamp(regent.traits.ambition + 2, 0, 100);

  const selfServing =
    regent.traits.honesty < 45 || regent.motivator === 'wealth' || regent.motivator === 'power';
  if (selfServing) {
    if (s.stores >= 3) s.stores -= 3;
    else applyResources(state.resources, { food: -3 });
    journey.regentActions.push(
      fillLine(JOURNEY_CONTENT.regentActions.skim, { regent: regent.name }),
    );
    return;
  }

  if (regent.traits.loyalty >= 65 && regent.traits.honesty >= 55) {
    applyResources(state.resources, { cohesion: 1 });
    applyResources(state.believed, { cohesion: 1 });
    journey.regentActions.push(
      fillLine(JOURNEY_CONTENT.regentActions.steady, { regent: regent.name }),
    );
  }
}

function checkRegentAmbition(
  state: GameState,
  rng: Rng,
  regent: Character,
  journey: JourneyState,
): boolean {
  const ambitious =
    regent.traits.ambition >= 55 || regent.traits.loyalty < 55 || regent.plotting > 0;
  if (!ambitious) return false;

  regent.plotting += 1;
  journey.regentActions.push(
    fillLine(JOURNEY_CONTENT.regentActions.ambition, { regent: regent.name }),
  );

  if (crisisPending(state) || regent.plotting < 2) return false;
  const coupChance = clamp(
    regent.traits.ambition - regent.traits.loyalty + regent.plotting * 15,
    15,
    85,
  );
  if (!rng.chance(coupChance)) return false;

  log(
    state,
    'coup',
    fillLine(JOURNEY_CONTENT.regentActions.coupWarning, { regent: regent.name }),
    regent.id,
  );
  startCrisis(state, rng, regent, living(state));
  state.journey = undefined;
  return true;
}

/** Resolves one beat of an active personal journey: regency actions, scribe report, and return. */
export function resolveJourneyBeat(
  state: GameState,
  rng: Rng,
  preBeatDirect: Observed,
  preBeatTurn: number,
): void {
  if (state.era !== 'chiefdom' || !state.settlement || !state.journey) return;
  const journey = state.journey;
  const regent = byId(state, journey.regentId);
  if (!regent?.alive) {
    returnHome(state, false);
    return;
  }

  applyRegentStewardship(state, regent, journey);
  if (checkRegentAmbition(state, rng, regent, journey)) return;

  journey.scribeReport = buildScribeReport(state, preBeatDirect, preBeatTurn, regent);

  if (state.turn > journey.startedTurn) {
    journey.beatsLeft -= 1;
    if (journey.beatsLeft <= 0) {
      returnHome(state, false);
    }
  }
}
