import {
  BRIEFINGS,
  type BriefingDef,
  type ConditionDef,
  getTech,
  type OptionDef,
} from '../content/index.ts';
import { living } from './characters.ts';
import { fittingClans, gatheringGuests, raiderMatches } from './clans.ts';
import { composeMatter, cooledWeight } from './compose.ts';
import { isCustomAvailable } from './customs.ts';
import { temperOf } from './game.ts';
import { pitchBoosted } from './growth.ts';
import { BRIEFINGS_PER_SEASON, seasonsOfState } from './log.ts';
import { buildMigrationOptions, currentRouteHazards } from './migration.ts';
import { attachOpinions } from './opinions.ts';
import type { Rng } from './rng.ts';
import { generateScoutOptions } from './scouting.ts';
import { TEMPERAMENT_DATA } from './temper.ts';
import type { Character, GameState, Pending, Resources } from './types.ts';

export function matchesCondition(state: GameState, w: ConditionDef): boolean {
  if (w.minTurn !== undefined && state.turn < w.minTurn) return false;
  if (w.maxTurn !== undefined && state.turn > w.maxTurn) return false;
  if (w.seasons && !w.seasons.some((s) => seasonsOfState(state).includes(s as 0 | 1 | 2 | 3))) {
    return false;
  }
  if (w.requiresFlags?.some((f) => !state.flags.includes(f))) return false;
  if (w.forbidsFlags?.some((f) => state.flags.includes(f))) return false;
  if (w.requiresTechs?.some((t) => !state.techs.includes(t))) return false;
  if (w.forbidsTechs?.some((t) => state.techs.includes(t))) return false;
  // Conditions on resources read what the leader believes, not the truth.
  const seen = state.believed;
  for (const [k, v] of Object.entries(w.below ?? {}))
    if (seen[k as keyof Resources] >= v) return false;
  for (const [k, v] of Object.entries(w.above ?? {}))
    if (seen[k as keyof Resources] <= v) return false;
  if (!raiderMatches(state, w)) return false;
  if (w.clanMet !== undefined && !state.clans.met.includes(w.clanMet)) return false;
  if (
    w.minGatheringGuests !== undefined &&
    gatheringGuests(state).length <
      Math.min(w.minGatheringGuests, Object.keys(state.clans.truth).length)
  )
    return false;
  if (w.hazard !== undefined && !currentRouteHazards(state).includes(w.hazard)) return false;
  return true;
}

export function eligibleOptions(state: GameState, b: BriefingDef): OptionDef[] {
  return b.options.filter((o) => (o.when ? matchesCondition(state, o.when) : true));
}

function pitchEligible(state: GameState, pitch: NonNullable<BriefingDef['pitch']>): boolean {
  if (pitch.tech) {
    if (state.techs.includes(pitch.tech)) return false;
    return !getTech(pitch.tech).requires.some((req) => !state.techs.includes(req));
  }
  if (pitch.custom) return isCustomAvailable(state, pitch.custom);
  return true;
}

export function eligible(state: GameState, b: BriefingDef): boolean {
  if (b.appointment || b.parley || b.crisis || b.joinRequest) return false;
  if (b.era !== state.era) return false;
  if (b.once && state.flags.includes(`seen:${b.id}`)) return false;
  if (b.routeOptions && state.world?.travel) return false;
  if (b.scoutOptions && state.world?.travel) return false;
  if (b.scoutOptions && generateScoutOptions(state).length <= 1) return false;
  if (state.pending.some((p) => p.briefingId === b.id)) return false;
  if (!living(state).some((c) => c.office === b.presenter)) return false;
  if (b.clanFit && fittingClans(state, b.clanFit).length === 0) return false;
  if (b.pitch && !pitchEligible(state, b.pitch)) return false;
  if (!matchesCondition(state, b.when)) return false;
  if (!b.routeOptions && !b.scoutOptions && eligibleOptions(state, b).length === 0) return false;
  return true;
}

/** Scale a tagged seed's weight by the active temper phase; chaos and untagged seeds stay unchanged. */
function temperWeight(state: GameState, b: BriefingDef, weight: number): number {
  if (weight <= 0 || !b.tone) return weight;
  const t = temperOf(state);
  if (t.temperament === 'chaos') return weight;
  const factor = TEMPERAMENT_DATA[t.temperament].weights[t.phase][b.tone];
  if (factor === 100) return weight;
  return Math.max(1, Math.floor((weight * factor) / 100));
}

/** Draw weight after cooldown, pitch boost, and temper phase reweighting (D-020, #423). */
export function drawWeightOf(state: GameState, b: BriefingDef): number {
  const w = cooledWeight(state, b);
  const pitched = b.pitch?.tech && pitchBoosted(state, b.pitch.tech) ? w * 2 : w;
  return temperWeight(state, b, pitched);
}

export function drawBriefings(state: GameState, rng: Rng): void {
  // On the road, the road comes first: one hazard briefing for the route being walked.
  let nonAppointmentCount = state.pending.filter(
    (p) => !p.candidates && !p.parley && !p.crisis && !p.succession && !p.joinRequest,
  ).length;
  if (state.world?.travel && nonAppointmentCount < BRIEFINGS_PER_SEASON) {
    const hazards = BRIEFINGS.filter((b) => b.when.hazard !== undefined && eligible(state, b)).map(
      (b) => ({ item: b, weight: b.weight }),
    );
    const hazard = rng.weighted(hazards);
    if (hazard) {
      const hazardOpts = eligibleOptions(state, hazard);
      const hazardItem: Pending = {
        briefingId: hazard.id,
        instanceId: `b${state.nextId++}`,
        turn: state.turn,
      };
      if (hazardOpts.length < hazard.options.length) {
        hazardItem.options = hazardOpts;
      }
      attachOpinions(state, hazardItem, presenterOf(state, hazard));
      state.pending.push(hazardItem);
      nonAppointmentCount++;
    }
  }
  for (let i = nonAppointmentCount; i < BRIEFINGS_PER_SEASON; i++) {
    const open = BRIEFINGS.filter((b) => b.when.hazard === undefined && eligible(state, b));
    // Recently settled seeds are held back; if that empties the pool, fall back to all of it.
    const pick =
      rng.weighted(open.map((b) => ({ item: b, weight: drawWeightOf(state, b) }))) ??
      rng.weighted(open.map((b) => ({ item: b, weight: temperWeight(state, b, b.weight) })));
    if (!pick) break;
    const item: Pending = {
      briefingId: pick.id,
      instanceId: `b${state.nextId++}`,
      turn: state.turn,
    };
    if (pick.routeOptions) {
      item.options = buildMigrationOptions(state);
    } else if (pick.scoutOptions) {
      item.options = generateScoutOptions(state);
    } else {
      const opts = eligibleOptions(state, pick);
      if (opts.length < pick.options.length) {
        item.options = opts;
      }
    }
    if (pick.clanFit) {
      // A clan seed binds one fitting clan; the turn picks among several, so no dice are drawn.
      const fits = fittingClans(state, pick.clanFit);
      item.clanId = fits[state.turn % fits.length];
    }
    if (!pick.appointment) item.composed = composeMatter(state, pick, rng, item.clanId);
    attachOpinions(state, item, presenterOf(state, pick));
    state.pending.push(item);
    if (pick.once) state.flags.push(`seen:${pick.id}`);
  }
}

export function presenterOf(state: GameState, b: BriefingDef): Character | undefined {
  return (
    living(state).find((c) => c.office === b.presenter) ??
    living(state).find((c) =>
      b.options.some((o) => c.office !== undefined && o.delegates.includes(c.office)),
    ) ??
    living(state)[0]
  );
}
