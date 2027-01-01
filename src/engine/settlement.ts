import {
  getBuildDef,
  SETTLEMENT_DANGERS,
  SETTLEMENT_ECONOMY_CONFIG,
  SETTLING_CONFIG,
  type SettlementDangerDef,
} from '../content/index.ts';
import { byId, hasOffice, living } from './characters.ts';
import { hasRaider } from './clans.ts';
import { isHarvestBeat, log } from './log.ts';
import { demoteTribalOffices, eldersVetoRoll } from './polity.ts';
import { applyResources } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { applySplit, rollSplitOutcome } from './settling.ts';
import type { BuildKind, GameState, Resources, Settlement } from './types.ts';
import { MOOD_MAX, MOOD_MIN } from './voices.ts';

/** Creates initial settlement state when a band settles down (#403). */
export function createSettlement(placeId: string, sinceTurn: number): Settlement {
  const { initialFields, initialHerds, initialStores } = SETTLEMENT_ECONOMY_CONFIG;
  return {
    sinceTurn,
    placeId,
    fields: initialFields,
    herds: initialHerds,
    stores: initialStores,
    builds: [],
    completed: [],
    believed: { fields: initialFields, herds: initialHerds, stores: initialStores },
  };
}

export function hasBuild(s: Settlement, kind: BuildKind): boolean {
  return s.completed.includes(kind);
}

export function storageCapacity(state: GameState): number {
  const pop = state.resources.population;
  const pottery = state.techs.includes('pottery') ? Math.floor(pop / 2) : 0;
  const granary =
    state.settlement && hasBuild(state.settlement, 'granary')
      ? getBuildDef('granary').storageBonus
      : 0;
  return pop + pottery + granary;
}

export function settlementDefenseBonus(state: GameState): number {
  if (state.era !== 'chiefdom' || !state.settlement) return 0;
  return hasBuild(state.settlement, 'wall') ? getBuildDef('wall').defenseBonus : 0;
}

export function settlementRaidChanceBonus(state: GameState): number {
  if (state.era !== 'chiefdom' || !state.settlement) return 0;
  const granary = hasBuild(state.settlement, 'granary')
    ? getBuildDef('granary').raidChanceBonus
    : 0;
  return SETTLEMENT_ECONOMY_CONFIG.settledRaidChanceBonus + granary;
}

export function settlementRaidLossDivisor(state: GameState): number {
  if (state.era !== 'chiefdom' || !state.settlement) return 1;
  return hasBuild(state.settlement, 'wall') ? 2 : 1;
}

export function activeBuildLabour(s: Settlement): number {
  let total = 0;
  for (const b of s.builds) total += getBuildDef(b.kind).labourRequired;
  return total;
}

function stewardOf(state: GameState, delegateId?: string) {
  if (delegateId) {
    const d = byId(state, delegateId);
    if (d?.alive) return d;
  }
  const c = living(state);
  return c.find((x) => hasOffice(x, 'huntmaster')) ?? c.find((x) => hasOffice(x, 'elder')) ?? c[0];
}

function ensureBelieved(s: Settlement): { fields: number; herds: number; stores: number } {
  if (!s.believed) {
    s.believed = { fields: s.fields, herds: s.herds, stores: s.stores };
  }
  return s.believed;
}

/** Player or bot chooses how many plots to sow during the Sowing beat. */
export function sowFields(
  state: GameState,
  rng: Rng,
  amount: number,
  delegateId?: string,
): boolean {
  if (state.era !== 'chiefdom' || !state.settlement) return false;
  if (isHarvestBeat(state)) return false;
  const s = state.settlement;
  const plots = Math.floor(amount);
  if (plots < 0 || plots > s.fields) return false;

  s.sown = plots;
  const steward = stewardOf(state, delegateId);
  const b = ensureBelieved(s);
  if (steward && rng.chance(Math.floor((100 - steward.traits.honesty) / 3))) {
    b.fields = Math.max(0, s.fields + rng.int(1, 3));
  } else {
    b.fields = s.fields;
  }
  log(
    state,
    'season',
    plots === 0
      ? 'You leave the fields fallow for the season.'
      : `Word goes out to sow ${plots} plots of grain.`,
    steward?.id,
  );
  return true;
}

/** Orders a lasting build (granary, shrine, wall) overseen by an advisor. */
export function orderBuild(
  state: GameState,
  kind: BuildKind,
  delegateId: string,
  rng?: Rng,
): boolean {
  if (state.era !== 'chiefdom' || !state.settlement) return false;
  const s = state.settlement;
  if (s.vetoedBuilds?.[kind] === state.turn) return false;
  if (s.completed.includes(kind) || s.builds.some((b) => b.kind === kind)) return false;
  const delegate = byId(state, delegateId);
  if (!delegate?.alive) return false;
  const def = getBuildDef(kind);
  if (state.believed.food < def.foodCost) return false;

  const rollRng = rng ?? Rng.fromSeed((state.seed ^ state.turn ^ 0x6275696c) | 0);
  if (eldersVetoRoll(state, rollRng, 'build')) {
    s.vetoedBuilds = { ...s.vetoedBuilds, [kind]: state.turn };
    log(state, 'court', `The Council of Elders vetoes raising the ${def.name}.`, delegate.id);
    return true;
  }

  applyResources(state.resources, { food: -def.foodCost });
  applyResources(state.believed, { food: -def.foodCost });
  s.builds.push({ kind, beatsLeft: def.beats, delegateId });
  log(state, 'season', `${delegate.name} sets hands to raising the ${def.name}.`, delegate.id);
  return true;
}

/** Advances active builds, applies completed build upkeep/effects, and updates herds. */
export function advanceSettlement(state: GameState, rng: Rng): void {
  if (state.era !== 'chiefdom' || !state.settlement) return;
  const s = state.settlement;
  const believed = ensureBelieved(s);

  advanceBuilds(state, s);
  applyCompletedBuildEffects(state, rng, s, believed);
  stepHerds(state, rng, s, believed);
}

function advanceBuilds(state: GameState, s: Settlement): void {
  const remaining: Settlement['builds'] = [];
  for (const b of s.builds) {
    const next = b.beatsLeft - 1;
    if (next <= 0) {
      s.completed.push(b.kind);
      const def = getBuildDef(b.kind);
      log(state, 'season', `The ${def.name} stands finished.`, b.delegateId);
    } else {
      remaining.push({ ...b, beatsLeft: next });
    }
  }
  s.builds = remaining;
}

function applyCompletedBuildEffects(
  state: GameState,
  rng: Rng,
  s: Settlement,
  believed: { fields: number; herds: number; stores: number },
): void {
  let foodDelta = 0;
  let cohesionDelta = 0;
  let knowledgeDelta = 0;
  for (const kind of s.completed) {
    const def = getBuildDef(kind);
    foodDelta -= def.upkeepFood;
    cohesionDelta += def.cohesionPerBeat;
    knowledgeDelta += def.knowledgePerBeat;
  }
  if (foodDelta !== 0 || cohesionDelta !== 0 || knowledgeDelta !== 0) {
    const delta: Partial<Resources> = {
      ...(foodDelta !== 0 ? { food: foodDelta } : {}),
      ...(cohesionDelta !== 0 ? { cohesion: cohesionDelta } : {}),
      ...(knowledgeDelta !== 0 ? { knowledge: knowledgeDelta } : {}),
    };
    applyResources(state.resources, delta);
    applyResources(state.believed, delta);
  }

  if (hasBuild(s, 'shrine') && isHarvestBeat(state)) {
    for (const vid of ['elders', 'mothers'] as const) {
      const v = state.voices[vid];
      if (v) {
        v.trueMood = clamp(v.trueMood + 1, MOOD_MIN, MOOD_MAX);
        v.believedMood = clamp(v.believedMood + 1, MOOD_MIN, MOOD_MAX);
      }
    }
  }

  if (hasBuild(s, 'granary') && s.stores > 10) {
    skimGranary(state, rng, s, believed);
  }
}

function skimGranary(
  state: GameState,
  rng: Rng,
  s: Settlement,
  believed: { fields: number; herds: number; stores: number },
): void {
  const steward = stewardOf(state);
  if (!steward) return;
  const greedy = steward.quirks.includes('greedy');
  const dishonest = steward.traits.honesty < 50;
  if ((greedy || dishonest) && rng.chance(greedy ? 35 : 20)) {
    const skimmed = Math.min(s.stores, rng.int(2, 6));
    s.stores -= skimmed;
    // Steward hides the theft in what they report.
    believed.stores = Math.max(0, believed.stores);
  }
}

function stepHerds(
  state: GameState,
  rng: Rng,
  s: Settlement,
  believed: { fields: number; herds: number; stores: number },
): void {
  if (s.herds <= 0) return;
  const delta = rng.int(-2, 4);
  s.herds = Math.max(0, s.herds + delta);
  const steward = stewardOf(state);
  const lie = steward && rng.chance(Math.floor((100 - steward.traits.honesty) / 3));
  believed.herds = lie ? Math.max(0, s.herds + rng.int(1, 3)) : s.herds;
}

export interface SettledHarvestResult {
  produce: number;
  rots: boolean;
  grows: boolean;
  spoilDivisor: number;
}

/** Computes food production for a settled half-year beat (Sowing or Harvest). */
export function settledProduction(state: GameState, rng: Rng): SettledHarvestResult {
  const s = state.settlement!;
  const r = state.resources;
  const harvest = isHarvestBeat(state);
  const granary = hasBuild(s, 'granary');
  const spoilDivisor = granary ? 4 : 2;

  if (!harvest) {
    if (s.sown === undefined) {
      s.sown = Math.min(s.fields, Math.max(1, Math.floor(r.population / 5)));
    }
    const herdFood = Math.floor(s.herds / 3);
    const forage = Math.floor(r.population / 8);
    return { produce: herdFood + forage, rots: false, grows: false, spoilDivisor };
  }

  const sown = s.sown ?? Math.min(s.fields, Math.max(1, Math.floor(r.population / 5)));
  const weatherPct = rng.int(80, 125);
  const blightPct = s.badHarvest ? 50 : 100;
  s.badHarvest = false;

  const labourAvail = Math.max(1, r.population - r.warriors - activeBuildLabour(s));
  const labourNeeded = Math.max(1, sown * 2);
  const labourPct =
    labourAvail >= labourNeeded
      ? 100
      : Math.max(40, Math.floor((labourAvail * 100) / labourNeeded));

  let fieldYield = Math.floor((sown * 4 * weatherPct * labourPct * blightPct) / 1_000_000);
  if (state.techs.includes('agriculture')) {
    fieldYield += Math.floor(fieldYield / 4);
  }
  const herdYield = Math.floor(s.herds / 2);
  delete s.sown;

  if (labourAvail > labourNeeded + 10 && rng.chance(35)) {
    s.fields += 1;
  }

  return { produce: fieldYield + herdYield, rots: true, grows: true, spoilDivisor };
}

/** Moves surplus into settlement stores or draws from stores during a food deficit. */
export function settleStores(state: GameState, produce: number, eat: number): number {
  const s = state.settlement;
  if (!s) return 0;
  const believed = ensureBelieved(s);
  const cap = storageCapacity(state);
  let foodAdjustment = 0;

  if (produce > eat && s.stores < cap) {
    const bank = Math.min(cap - s.stores, Math.floor((produce - eat) / 2));
    s.stores += bank;
    believed.stores += bank;
    foodAdjustment = -bank;
  } else if (state.resources.food + produce < eat && s.stores > 0) {
    const needed = eat - (state.resources.food + produce);
    const drawn = Math.min(s.stores, needed);
    s.stores -= drawn;
    believed.stores = Math.max(0, believed.stores - drawn);
    foodAdjustment = drawn;
  }

  const granary = hasBuild(s, 'granary');
  const pottery = state.techs.includes('pottery');
  const rotDivisor = (granary ? 16 : 8) * (pottery ? 2 : 1);
  const storeSpoil = Math.floor(s.stores / rotDivisor);
  if (storeSpoil > 0) {
    s.stores = Math.max(0, s.stores - storeSpoil);
    believed.stores = Math.max(0, believed.stores - storeSpoil);
  }
  return foodAdjustment;
}

/** Syncs Steward-reported settlement numbers to truth at the Harvest census. */
export function syncSettlementCensus(state: GameState): void {
  const s = state.settlement;
  if (!s) return;
  const b = ensureBelieved(s);
  const diffs: string[] = [];
  if (b.fields !== s.fields)
    diffs.push(`fields ${s.fields - b.fields > 0 ? '+' : ''}${s.fields - b.fields}`);
  if (b.herds !== s.herds)
    diffs.push(`herds ${s.herds - b.herds > 0 ? '+' : ''}${s.herds - b.herds}`);
  if (b.stores !== s.stores)
    diffs.push(`stores ${s.stores - b.stores > 0 ? '+' : ''}${s.stores - b.stores}`);
  if (diffs.length > 0) {
    log(
      state,
      'census',
      `The settlement count differs from the Steward's tally: ${diffs.join(', ')}.`,
    );
  }
  s.believed = { fields: s.fields, herds: s.herds, stores: s.stores };
}

function matchesDanger(state: GameState, d: SettlementDangerDef): boolean {
  if (d.minPopulation !== undefined && state.resources.population < d.minPopulation) return false;
  if (d.harvestOnly && !isHarvestBeat(state)) return false;
  if (d.requiresRaider && !hasRaider(state) && state.rivalStrength <= 0) return false;
  return true;
}

/** Evaluates content-driven staying-put dangers in the chiefdom era. */
export function resolveSettlementDangers(
  state: GameState,
  rng: Rng,
  candidateDangers?: readonly SettlementDangerDef[],
): SettlementDangerDef | undefined {
  if (state.era !== 'chiefdom' || !state.settlement) return undefined;
  if (
    candidateDangers === undefined &&
    !rng.chance(SETTLEMENT_ECONOMY_CONFIG.dangerChancePerBeat)
  ) {
    return undefined;
  }

  const pool = candidateDangers ?? SETTLEMENT_DANGERS;
  const eligible = pool.filter((d) => matchesDanger(state, d));
  if (eligible.length === 0) return undefined;

  const picked = rng.weighted(eligible.map((d) => ({ item: d, weight: d.weight })));
  if (!picked) return undefined;

  applyDangerEffects(state, rng, picked);
  log(state, 'season', `${picked.title}: ${picked.narrative}`);
  return picked;
}

function applyDangerEffects(state: GameState, rng: Rng, d: SettlementDangerDef): void {
  const s = state.settlement!;
  const believed = ensureBelieved(s);
  const e = d.effects;

  const resDelta: Partial<Resources> = {
    ...(e.population ? { population: e.population } : {}),
    ...(e.cohesion ? { cohesion: e.cohesion } : {}),
    ...(e.food ? { food: e.food } : {}),
  };
  if (Object.keys(resDelta).length > 0) {
    applyResources(state.resources, resDelta);
    const steward = stewardOf(state);
    const lie =
      steward !== undefined &&
      rng.chance(Math.floor(((100 - steward.traits.honesty) * 6) / 10 + steward.fear / 3));
    const told = lie
      ? (Object.fromEntries(
          Object.entries(resDelta).map(([k, v]) => [k, Math.trunc((v ?? 0) / 3)]),
        ) as Partial<Resources>)
      : resDelta;
    applyResources(state.believed, told);
  }

  if (e.fields) {
    s.fields = Math.max(1, s.fields + e.fields);
    believed.fields = s.fields;
  }
  if (e.herds) {
    s.herds = Math.max(0, s.herds + e.herds);
    believed.herds = s.herds;
  }
  if (e.stores) {
    s.stores = Math.max(0, s.stores + e.stores);
    believed.stores = s.stores;
  }
  if (e.rivalStrength) {
    state.rivalStrength = clamp(state.rivalStrength + e.rivalStrength, 0, 999);
  }
  if (e.badHarvest) {
    s.badHarvest = true;
  }
  if (e.voiceMood) {
    for (const v of Object.values(state.voices)) {
      v.trueMood = clamp(v.trueMood + e.voiceMood, MOOD_MIN, MOOD_MAX);
      v.believedMood = clamp(v.believedMood + e.voiceMood, MOOD_MIN, MOOD_MAX);
    }
  }
}

/** Abandons the settlement at a steep price: cohesion blow, builds lost, split roll, return to tribal. */
export function abandonSettlement(state: GameState, rng: Rng): boolean {
  if (state.era !== 'chiefdom' || !state.settlement) return false;
  if (state.settlement.vetoedAbandonTurn === state.turn) return false;
  if (eldersVetoRoll(state, rng, 'abandon')) {
    state.settlement.vetoedAbandonTurn = state.turn;
    log(state, 'court', 'The Council of Elders vetoes abandoning the settlement.');
    return true;
  }
  const blow = -SETTLEMENT_ECONOMY_CONFIG.abandonCohesionLoss;
  applyResources(state.resources, { cohesion: blow });
  applyResources(state.believed, { cohesion: blow });

  const split = rollSplitOutcome(state, rng, { forced: true });
  const splinter = applySplit(state, rng, split, {
    summary: 'Broke away when the band abandoned the settlement.',
  });

  state.settlement = undefined;
  state.era = 'tribal';
  state.polity = undefined;
  state.hereditary = undefined;
  demoteTribalOffices(state);
  state.settlingCooldownUntil = state.turn + SETTLING_CONFIG.dropCooldown;

  const splinterNote = splinter ? ` ${splinter} refused the road and stayed behind.` : '';
  log(
    state,
    'era',
    `${state.tribeName} tear down their packs and leave the huts, fields, and walls behind. The road reclaims the band at a steep price.${splinterNote}`,
  );
  return true;
}
