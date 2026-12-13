import type { OptionDef } from '../content/index.ts';
import { getNeighbors } from './places.ts';
import { clamp, type Rng } from './rng.ts';
import { scoutExposureText } from './text.ts';
import type {
  Character,
  GameState,
  Outcome,
  Pending,
  PlaceBelief,
  PlaceTraits,
  Resolution,
} from './types.ts';

export const SCOUTS_BRIEFING_ID = 'scouts';

/**
 * Dynamically generates scouting options:
 * - One hold/refrain option
 * - Dynamic scouting options scout:<placeId> for reachable unrevealed neighbouring places
 *   from state.world.here, or from the frontier of revealed places if all immediate neighbours are known.
 */
export function generateScoutOptions(state: GameState): OptionDef[] {
  const holdOption: OptionDef = {
    id: 'hold',
    label: 'Hold the scouts in camp this season.',
    clarity: 90,
    difficulty: 15,
    delegates: ['huntmaster', 'speaker', 'elder'],
    tempts: ['tradition', 'duty'],
    offends: [],
    success: {},
    partial: {},
    failure: {},
    done: 'held the scouts in camp',
  };

  const options: OptionDef[] = [holdOption];

  // 1. Direct unrevealed neighbours of here
  const here = state.world.here;
  const directUnrevealed = getNeighbors(here).filter(
    (id) => state.world.believed[id] === undefined,
  );

  let targetIds: string[];
  if (directUnrevealed.length > 0) {
    targetIds = directUnrevealed;
  } else {
    // 2. Frontier: unrevealed places adjacent to any revealed place in believed
    const frontier = new Set<string>();
    for (const revealedId of Object.keys(state.world.believed)) {
      if (!state.world.believed[revealedId]) continue;
      for (const n of getNeighbors(revealedId)) {
        if (state.world.believed[n] === undefined && state.world.places[n]) {
          frontier.add(n);
        }
      }
    }
    targetIds = [...frontier].sort((a, b) => a.localeCompare(b));
  }

  for (const placeId of targetIds) {
    const place = state.world.places[placeId];
    const placeName = place?.name ?? placeId;
    options.push({
      id: `scout:${placeId}`,
      label: `Send scouts toward ${placeName}.`,
      clarity: 75,
      difficulty: 40,
      delegates: ['huntmaster', 'speaker', 'warleader'],
      tempts: ['glory', 'wealth', 'tradition', 'power'],
      offends: ['kin'],
      success: {},
      partial: {},
      failure: {},
      done: `scouted toward ${placeName}`,
    });
  }

  return options;
}

/**
 * Computes reported traits applying outcome fuzzing and agenda bias,
 * and records the report in state.world.believed[targetPlaceId].
 */
export function resolveScoutReport(
  state: GameState,
  rng: Rng,
  targetPlaceId: string,
  delegate: Character,
  outcome: Outcome,
  lied: boolean,
  diverted = false,
  actualPlaceId?: string,
): PlaceBelief {
  const visitedId = actualPlaceId ?? targetPlaceId;
  const truth = state.world.places[visitedId] ?? state.world.places[targetPlaceId];
  const truthTraits: PlaceTraits = truth
    ? { ...truth.traits }
    : { game: 50, water: 50, shelter: 50, danger: 50 };

  let reportedTraits: PlaceTraits;

  if (lied) {
    // Lying scout claims success and skews traits by secret agenda:
    // - glory: inflates game (+20..+35) and downplays danger (-15..-25)
    // - wealth: inflates game (+15..+30) and water (+15..+25)
    // - tradition: inflates danger (+20..+35) and deflates game (-15..-25)
    // - power: inflates danger (+25..+40) and inflates shelter (+10..+20)
    switch (delegate.motivator) {
      case 'glory':
        reportedTraits = {
          game: clamp(truthTraits.game + rng.int(20, 35), 0, 100),
          water: truthTraits.water,
          shelter: truthTraits.shelter,
          danger: clamp(truthTraits.danger - rng.int(15, 25), 0, 100),
        };
        break;
      case 'wealth':
        reportedTraits = {
          game: clamp(truthTraits.game + rng.int(15, 30), 0, 100),
          water: clamp(truthTraits.water + rng.int(15, 25), 0, 100),
          shelter: truthTraits.shelter,
          danger: truthTraits.danger,
        };
        break;
      case 'tradition':
        reportedTraits = {
          game: clamp(truthTraits.game - rng.int(15, 25), 0, 100),
          water: truthTraits.water,
          shelter: truthTraits.shelter,
          danger: clamp(truthTraits.danger + rng.int(20, 35), 0, 100),
        };
        break;
      case 'power':
        reportedTraits = {
          game: truthTraits.game,
          water: truthTraits.water,
          shelter: clamp(truthTraits.shelter + rng.int(10, 20), 0, 100),
          danger: clamp(truthTraits.danger + rng.int(25, 40), 0, 100),
        };
        break;
      default:
        reportedTraits = {
          game: clamp(truthTraits.game + rng.int(10, 20), 0, 100),
          water: truthTraits.water,
          shelter: truthTraits.shelter,
          danger: clamp(truthTraits.danger - rng.int(10, 20), 0, 100),
        };
        break;
    }
  } else if (outcome === 'success') {
    // Honest competent scout: matches ground truth exactly
    reportedTraits = {
      game: truthTraits.game,
      water: truthTraits.water,
      shelter: truthTraits.shelter,
      danger: truthTraits.danger,
    };
  } else {
    // Honest partial or failure: fuzzed by execution quality without agenda skew
    const spread = outcome === 'partial' ? 15 : 25;
    const fuzzTrait = (val: number) => {
      let delta = rng.int(-spread, spread);
      if (delta === 0) delta = rng.pick([-1, 1]) * rng.int(1, spread);
      return clamp(val + delta, 0, 100);
    };

    reportedTraits = {
      game: fuzzTrait(truthTraits.game),
      water: fuzzTrait(truthTraits.water),
      shelter: fuzzTrait(truthTraits.shelter),
      danger: fuzzTrait(truthTraits.danger),
    };
  }

  const targetTruth = state.world.places[targetPlaceId];
  const belief: PlaceBelief = {
    id: targetPlaceId,
    name: targetTruth?.name ?? targetPlaceId,
    kind: targetTruth?.kind ?? 'valley',
    traits: reportedTraits,
    reportedBy: delegate.id,
    reportedTurn: state.turn,
    turn: state.turn,
    lied,
    diverted,
    exposed: false,
  };

  state.world.believed[targetPlaceId] = belief;
  return belief;
}

/**
 * Checks for exposing a lying scout report upon arrival at placeId:
 * - 55% chance to expose
 * - Deducts 15 from perceived.honesty (and 12 from perceived.loyalty if diverted)
 * - Logs an exposure report
 */
export function exposeScoutLie(state: GameState, rng: Rng, placeId: string): boolean {
  const belief = state.world.believed[placeId];
  if (!belief?.reportedBy || !belief.lied || belief.exposed) {
    return false;
  }

  const res = state.resolutions.find(
    (r) =>
      r.delegateId === belief.reportedBy &&
      r.lied &&
      r.turn === (belief.reportedTurn ?? belief.turn) &&
      (r.orderedOptionId === `scout:${placeId}` || r.executedOptionId === `scout:${placeId}`),
  );
  if (res?.exposed) {
    belief.exposed = true;
    return false;
  }

  if (!rng.chance(55)) {
    return false;
  }

  belief.exposed = true;
  if (res) {
    res.exposed = true;
  }
  const delegate = state.characters.find((c) => c.id === belief.reportedBy);
  if (delegate) {
    delegate.perceived.honesty = clamp(delegate.perceived.honesty - 15, 0, 100);
    if (belief.diverted) {
      delegate.perceived.loyalty = clamp(delegate.perceived.loyalty - 12, 0, 100);
    }
  }

  const placeName = state.world.places[placeId]?.name ?? placeId;
  const text = scoutExposureText(state, placeName, delegate, Boolean(belief.diverted));
  state.log.push({
    turn: state.turn,
    kind: 'census',
    text,
    characterId: delegate?.id,
  });

  return true;
}

/**
 * Routes scout:<placeId> orders from resolution pipeline.
 */
export function handleScoutOrder(
  state: GameState,
  rng: Rng,
  r: Resolution,
  delegate: Character,
  pending?: Pending,
  options?: OptionDef[],
): void {
  if (!r.orderedOptionId.startsWith('scout:') && !r.executedOptionId.startsWith('scout:')) {
    return;
  }

  const targetPlaceId = r.orderedOptionId.startsWith('scout:')
    ? r.orderedOptionId.slice(6)
    : r.executedOptionId.slice(6);

  let actualPlaceId = targetPlaceId;
  if (r.misunderstood) {
    if (r.executedOptionId.startsWith('scout:') && r.executedOptionId !== r.orderedOptionId) {
      actualPlaceId = r.executedOptionId.slice(6);
    } else {
      const opts = options ?? pending?.options;
      const otherScoutOpts = opts
        ?.filter((o) => o.id.startsWith('scout:') && o.id !== `scout:${targetPlaceId}`)
        .map((o) => o.id.slice(6));
      if (otherScoutOpts && otherScoutOpts.length > 0) {
        actualPlaceId = rng.pick(otherScoutOpts) ?? targetPlaceId;
      } else {
        const neighbors = getNeighbors(state.world.here).filter((n) => n !== targetPlaceId);
        if (neighbors.length > 0) {
          actualPlaceId = rng.pick(neighbors) ?? targetPlaceId;
        }
      }
    }
  }

  resolveScoutReport(
    state,
    rng,
    targetPlaceId,
    delegate,
    r.outcome,
    r.lied,
    r.diverted,
    actualPlaceId,
  );
}
