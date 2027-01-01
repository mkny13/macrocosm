import {
  ENVIRONMENT_EVENTS,
  type EnvironmentConditionDef,
  type EnvironmentEventDef,
  getBriefing,
  type PlaceTraitKey,
} from '../content/index.ts';
import { living, sameSeat } from './characters.ts';
import { seasonsOfState } from './log.ts';
import { buildMigrationOptions } from './migration.ts';
import { applyResources } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import { fill } from './text.ts';
import type { GameState, ResourceKey, Resources } from './types.ts';

export function matchesEnvironmentCondition(
  state: GameState,
  cond: EnvironmentConditionDef,
): boolean {
  if (
    cond.seasons &&
    !cond.seasons.some((s) => seasonsOfState(state).includes(s as 0 | 1 | 2 | 3))
  ) {
    return false;
  }
  if (cond.requiresFlags?.some((f) => !state.flags.includes(f))) return false;
  if (cond.forbidsFlags?.some((f) => state.flags.includes(f))) return false;

  const herePlace = state.world?.places ? state.world.places[state.world.here] : undefined;
  if (cond.placeKinds && herePlace && !cond.placeKinds.includes(herePlace.kind)) return false;

  if (herePlace) {
    if (cond.minPlaceTraits) {
      for (const [k, v] of Object.entries(cond.minPlaceTraits)) {
        if (v !== undefined && herePlace.traits[k as PlaceTraitKey] < v) return false;
      }
    }
    if (cond.maxPlaceTraits) {
      for (const [k, v] of Object.entries(cond.maxPlaceTraits)) {
        if (v !== undefined && herePlace.traits[k as PlaceTraitKey] > v) return false;
      }
    }
  }

  if (cond.minResources) {
    for (const [k, v] of Object.entries(cond.minResources)) {
      if (v !== undefined && state.resources[k as ResourceKey] < v) return false;
    }
  }
  if (cond.maxResources) {
    for (const [k, v] of Object.entries(cond.maxResources)) {
      if (v !== undefined && state.resources[k as ResourceKey] > v) return false;
    }
  }

  return true;
}

export const ENVIRONMENT_EVENT_CHANCE = 40; // 40% chance per season (~1.6 events/year)

export function resolveEnvironment(
  state: GameState,
  rng: Rng,
  candidateEvents?: readonly EnvironmentEventDef[],
): void {
  if (candidateEvents === undefined && !rng.chance(ENVIRONMENT_EVENT_CHANCE)) return;

  const pool = candidateEvents ?? ENVIRONMENT_EVENTS;
  const eligible = pool.filter((e) => matchesEnvironmentCondition(state, e.when));
  if (eligible.length === 0) return;

  const selected = rng.weighted(eligible.map((e) => ({ item: e, weight: e.weight })));
  if (!selected) return;

  const reporter = selected.reporter
    ? (living(state).find((c) => sameSeat(c.office, selected.reporter)) ?? living(state)[0])
    : undefined;

  // 1. Apply true effects to resources
  const resEffects = selected.effects.resources;
  if (resEffects) {
    applyResources(state.resources, resEffects);
  }

  // 2. Apply true effects to place traits
  const traitEffects = selected.effects.placeTraits;
  const herePlace = state.world?.places ? state.world.places[state.world.here] : undefined;
  if (traitEffects && herePlace) {
    for (const [k, v] of Object.entries(traitEffects)) {
      if (v !== undefined) {
        herePlace.traits[k as PlaceTraitKey] = clamp(
          herePlace.traits[k as PlaceTraitKey] + v,
          0,
          100,
        );
      }
    }
  }

  // 3. Flags
  if (selected.effects.flags) {
    for (const f of selected.effects.flags) {
      if (f.startsWith('!')) {
        const flagName = f.slice(1);
        state.flags = state.flags.filter((x) => x !== flagName);
      } else if (!state.flags.includes(f)) {
        state.flags.push(f);
      }
    }
  }

  // 4. Fog of court: reporting to believed resources
  const hasResourceLosses = Object.values(resEffects ?? {}).some((v) => (v ?? 0) < 0);
  const lie =
    hasResourceLosses &&
    reporter !== undefined &&
    rng.chance(((100 - reporter.traits.honesty) * 6) / 10 + reporter.fear / 3);

  if (resEffects) {
    if (lie) {
      const told: Partial<Resources> = Object.fromEntries(
        Object.entries(resEffects).map(([k, v]) => [
          k,
          (v ?? 0) < 0 ? Math.trunc((v ?? 0) / 3) : (v ?? 0),
        ]),
      );
      applyResources(state.believed, told);
      state.resolutions.push({
        turn: state.turn,
        instanceId: `env${state.turn}`,
        briefingId: selected.followUpBriefingId ?? selected.id,
        orderedOptionId: 'endure',
        executedOptionId: 'endure',
        delegateId: reporter.id,
        misunderstood: false,
        diverted: false,
        outcome: 'failure',
        reportedOutcome: 'success',
        lied: true,
        trueEffects: { resources: resEffects },
        reportedEffects: { resources: told },
        exposed: false,
      });
    } else {
      applyResources(state.believed, resEffects);
    }
  }

  // Believed place traits update
  const hereBelief = state.world?.believed ? state.world.believed[state.world.here] : undefined;
  if (traitEffects && hereBelief) {
    for (const [k, v] of Object.entries(traitEffects)) {
      if (v !== undefined) {
        const delta = lie && v < 0 ? Math.trunc(v / 3) : v;
        hereBelief.traits[k as PlaceTraitKey] = clamp(
          hereBelief.traits[k as PlaceTraitKey] + delta,
          0,
          100,
        );
      }
    }
  }

  // 5. Follow-up briefing queued in pending
  if (selected.followUpBriefingId) {
    const b = getBriefing(selected.followUpBriefingId);
    const item = {
      briefingId: selected.followUpBriefingId,
      instanceId: `b${state.nextId++}`,
      turn: state.turn + 1,
      options: b.routeOptions ? buildMigrationOptions(state) : undefined,
    };
    state.pending.push(item);
    if (b.once) {
      state.flags.push(`seen:${b.id}`);
    }
  }

  // 6. Log narrative text
  const narrative = fill(selected.flavorText, state, reporter);
  if (reporter) {
    state.log.push({
      turn: state.turn,
      kind: 'report',
      text: narrative,
      characterId: reporter.id,
    });
  } else {
    state.log.push({
      turn: state.turn,
      kind: 'season',
      text: narrative,
    });
  }
}
