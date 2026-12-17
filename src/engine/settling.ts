import {
  addMemory,
  createMemory,
  getMotivator,
  MEMORY_KINDS,
  SETTLING_CONFIG,
  SETTLING_CONTENT,
} from '../content/index.ts';
import { byId, hasOffice, living } from './characters.ts';
import { addSplinterClan, clanName } from './clans.ts';
import { courtDefense } from './court.ts';
import { crisisPending, startCrisis } from './crisis.ts';
import { departCharacter } from './lifecycle.ts';
import { log } from './log.ts';
import { defaultPolityForSeed, eldersVetoRoll, initPolity } from './polity.ts';
import { applyResources } from './resolve.ts';
import { clamp, Rng } from './rng.ts';
import { createSettlement } from './settlement.ts';
import type {
  Character,
  GameState,
  Motivator,
  Pending,
  Polity,
  SettlingChoice,
  SettlingMatter,
  SettlingSplitOutcome,
  SettlingStance,
} from './types.ts';

export const SETTLING_BRIEFING_ID = 'settling-decision';

const MOTIVATOR_LEAN: Record<Motivator, number> = {
  kin: 25,
  wealth: 20,
  craft: 15,
  duty: 10,
  faith: 10,
  tradition: 5,
  power: -5,
  recognition: -15,
  glory: -20,
};

/** Dedicated RNG stream for season-start settling checks so other streams stay untouched. */
export function settlingRng(seed: number, turn: number): Rng {
  return Rng.fromSeed((seed ^ 0x73657474 ^ Math.imul(turn + 1, 0x9e3779b1)) | 0);
}

export function settlingPending(state: GameState): Pending | undefined {
  return state.pending.find((p) => p.briefingId === SETTLING_BRIEFING_ID && p.settling);
}

/** True when the band is in camp on good water and land, large enough, and past the road years. */
export function settlingConditions(state: GameState): boolean {
  if (state.era !== 'tribal') return false;
  if (state.world.travel) return false;
  if (settlingPending(state)) return false;
  if (state.settlingCooldownUntil !== undefined && state.turn < state.settlingCooldownUntil) {
    return false;
  }
  if (state.resources.population < SETTLING_CONFIG.minPopulation) return false;
  if (state.turn < SETTLING_CONFIG.minTurn) return false;
  const place = state.world.places[state.world.here];
  if (!place) return false;
  return (
    place.traits.water >= SETTLING_CONFIG.minWater &&
    place.traits.game >= SETTLING_CONFIG.minGame &&
    place.traits.shelter >= SETTLING_CONFIG.minShelter &&
    place.traits.danger <= SETTLING_CONFIG.maxDanger
  );
}

function chiefMemoryBalance(c: Character): { debt: number; grudge: number } {
  let debt = 0;
  let grudge = 0;
  for (const m of c.memories) {
    if (m.targetId) continue;
    if (MEMORY_KINDS[m.kind].polarity === 'debt') debt += m.weight;
    else grudge += m.weight;
  }
  return { debt, grudge };
}

function placeLabel(state: GameState): string {
  return state.world.places[state.world.here]?.name ?? state.world.here;
}

/** Computes one advisor's stance, weight, and spoken line for the settling fight. */
export function advisorSettlingStance(state: GameState, c: Character): SettlingStance {
  const { debt, grudge } = chiefMemoryBalance(c);
  let score = MOTIVATOR_LEAN[c.motivator];
  if (c.quirks.includes('cautious')) score += 10;
  if (c.quirks.includes('greedy')) score += 5;
  if (c.quirks.includes('proud')) score -= 10;
  score += Math.floor((c.traits.loyalty - 50) / 3);
  score += Math.floor(c.favor / 5);
  score += Math.floor(c.fear / 10);
  score += (debt - grudge) * 2;

  const vote: 'for' | 'against' = score >= 0 ? 'for' : 'against';
  const weight = clamp(Math.abs(score) + 10, 10, 60);
  const place = placeLabel(state);
  let reason: string;
  if (vote === 'for') {
    reason =
      c.traits.loyalty >= 75 && MOTIVATOR_LEAN[c.motivator] < 0
        ? SETTLING_CONTENT.stances.loyaltyFor
        : SETTLING_CONTENT.stances.forByMotivator[c.motivator];
  } else {
    reason =
      grudge >= 5
        ? SETTLING_CONTENT.stances.grudgeAgainst
        : SETTLING_CONTENT.stances.againstByMotivator[c.motivator];
  }
  return {
    characterId: c.id,
    vote,
    weight,
    reason: reason.replace(/\{place\}/g, place),
  };
}

function pickPresenter(council: Character[]): Character {
  return (
    council.find((c) => c.office === 'elder') ??
    council.find((c) => c.office === 'speaker') ??
    council[0]!
  );
}

/** Opens the settling matter and rolls the council vote from advisor and voice weights. */
export function openSettlingMatter(state: GameState, rng: Rng): boolean {
  const council = living(state);
  if (council.length === 0) return false;
  const presenter = pickPresenter(council);
  const stances = council.map((c) => advisorSettlingStance(state, c));
  let forWeight = 0;
  let againstWeight = 0;
  for (const s of stances) {
    if (s.vote === 'for') forWeight += s.weight;
    else againstWeight += s.weight;
  }
  for (const v of Object.values(state.voices)) {
    if (v.trueMood > 0) forWeight += v.trueMood * 4;
    else if (v.trueMood < 0) againstWeight += Math.abs(v.trueMood) * 4;
  }
  forWeight = Math.max(1, forWeight);
  againstWeight = Math.max(1, againstWeight);
  const passed = rng.int(1, forWeight + againstWeight) <= forWeight;

  const matter: SettlingMatter = {
    presenterId: presenter.id,
    stances,
    forWeight,
    againstWeight,
    passed,
  };
  state.pending.push({
    briefingId: SETTLING_BRIEFING_ID,
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    settling: matter,
  });
  log(
    state,
    'season',
    SETTLING_CONTENT.pitch.replace(/\{presenter\}/g, presenter.name),
    presenter.id,
  );
  return true;
}

/** Season-start hook: raises the settling matter if conditions hold and nothing blocks it. */
export function settlingStep(state: GameState, rng: Rng): void {
  if (state.pending.some((p) => p.crisis || p.succession)) return;
  if (!settlingConditions(state)) return;
  openSettlingMatter(state, rng);
}

function applyForcedConsequences(state: GameState, rng: Rng, matter: SettlingMatter): void {
  applyResources(state.resources, { cohesion: -8 });
  applyResources(state.believed, { cohesion: -8 });
  for (const st of matter.stances) {
    if (st.vote !== 'against') continue;
    const c = byId(state, st.characterId);
    if (!c?.alive) continue;
    c.favor = clamp(c.favor - 15, -100, 100);
    c.traits.loyalty = clamp(c.traits.loyalty - 10, 0, 100);
    addMemory(
      c,
      createMemory(state, 'betrayed', {
        weight: 6,
        summary: 'Forced the band to settle against the council.',
      }),
    );
    if (getMotivator(c.motivator).canPlot) {
      c.plotting = clamp(c.plotting + 2, 0, 10);
    }
  }
  if (crisisPending(state)) return;
  const council = living(state);
  const plotters = matter.stances
    .filter((s) => s.vote === 'against')
    .map((s) => byId(state, s.characterId))
    .filter((c): c is Character => Boolean(c?.alive && c.plotting > 0))
    .sort((a, b) => b.power - a.power);
  const plotter = plotters[0];
  if (!plotter) return;
  const defense = courtDefense(state, council, plotter.id);
  const attack = plotter.power + (hasOffice(plotter, 'warleader') ? 10 : 0);
  // Capped at 65% so a coup is always a risk, never a certainty on settling.
  const riskPct = clamp(25 + Math.floor((attack - defense) / 2), 10, 65);
  if (rng.chance(riskPct)) {
    startCrisis(state, rng, plotter, council);
  }
}

export interface SplitRollOpts {
  forced: boolean;
  voteShift?: number;
  summary: string;
  opposedIds?: string[];
}

/** Rolls a split outcome from whether it was forced, vote shift, voices, and cohesion. */
export function rollSplitOutcome(
  state: GameState,
  rng: Rng,
  opts: { forced: boolean; voteShift?: number },
): SettlingSplitOutcome {
  let voiceSum = 0;
  for (const v of Object.values(state.voices)) voiceSum += v.trueMood;
  const raw =
    (opts.forced ? 45 : 15) +
    (opts.voteShift ?? 0) -
    voiceSum * 2 +
    Math.floor((55 - state.resources.cohesion) / 2);
  const splitScore = clamp(raw, 0, 100);
  const wNone = Math.max(10, 90 - splitScore);
  const wFew = 15 + Math.floor(splitScore / 2);
  const wFaction = 3 + Math.floor((splitScore * 2) / 5);
  const wBitter = 1 + Math.floor(splitScore / 4);
  return (
    rng.weighted<SettlingSplitOutcome>([
      { item: 'none', weight: wNone },
      { item: 'few', weight: wFew },
      { item: 'faction', weight: wFaction },
      { item: 'bitter', weight: wBitter },
    ]) ?? 'none'
  );
}

/** Rolls the split outcome from whether settling was forced, the vote, voices, and cohesion. */
export function rollSettlingSplit(
  state: GameState,
  rng: Rng,
  matter: SettlingMatter,
  forced: boolean,
): SettlingSplitOutcome {
  const voteShift =
    matter.againstWeight > matter.forWeight
      ? 15
      : matter.forWeight > matter.againstWeight * 2
        ? -10
        : 0;
  return rollSplitOutcome(state, rng, { forced, voteShift });
}

function splitPopLost(pop: number, outcome: SettlingSplitOutcome): number {
  if (outcome === 'few') return clamp(Math.round(pop * 0.08), 3, 10);
  if (outcome === 'faction') return clamp(Math.round(pop * 0.2), 8, 20);
  if (outcome === 'bitter') return clamp(Math.round(pop * 0.33), 12, 30);
  return 0;
}

function pickLeavingAdvisor(
  state: GameState,
  rng: Rng,
  opposedIds: string[],
  outcome: SettlingSplitOutcome,
): Character | undefined {
  if (outcome !== 'faction' && outcome !== 'bitter') return undefined;
  if (outcome === 'faction' && !rng.chance(50)) return undefined;
  const crisis = crisisPending(state)?.crisis;
  const opposed = opposedIds
    .map((id) => byId(state, id))
    .filter((c): c is Character =>
      Boolean(c?.alive && c.id !== crisis?.plotterId && !crisis?.plotIds.includes(c.id)),
    )
    .sort((a, b) => b.power - a.power);
  return opposed[0];
}

export function applySplit(
  state: GameState,
  rng: Rng,
  outcome: SettlingSplitOutcome,
  opts: { opposedIds?: string[]; summary: string },
): string | undefined {
  if (outcome === 'none') return undefined;
  const popLost = Math.min(
    splitPopLost(state.resources.population, outcome),
    Math.max(1, state.resources.population - 10),
  );
  applyResources(state.resources, { population: -popLost });
  applyResources(state.believed, { population: -popLost });

  if (outcome === 'faction') {
    applyResources(state.resources, { cohesion: -6 });
    applyResources(state.believed, { cohesion: -6 });
  } else if (outcome === 'bitter') {
    const warLost = Math.min(
      Math.max(1, Math.floor(popLost / 6)),
      Math.max(0, state.resources.warriors - 1),
    );
    applyResources(state.resources, { warriors: -warLost, cohesion: -12 });
    applyResources(state.believed, { warriors: -warLost, cohesion: -12 });
  }

  const leaver = pickLeavingAdvisor(state, rng, opts.opposedIds ?? [], outcome);
  if (leaver) {
    departCharacter(state, rng, leaver);
  }

  const clanId = addSplinterClan(state, rng, {
    size: popLost,
    chiefName: leaver?.name,
    chiefMotivator: leaver?.motivator,
    temperament: outcome === 'bitter' ? 'hot-headed' : 'proud',
    feeling: outcome === 'bitter' ? -55 : outcome === 'faction' ? -35 : -20,
    weight: outcome === 'bitter' ? 10 : 6,
    summary: opts.summary,
  });
  return clanName(state, clanId);
}

function applySplitOutcome(
  state: GameState,
  rng: Rng,
  matter: SettlingMatter,
  outcome: SettlingSplitOutcome,
): string | undefined {
  const opposedIds = matter.stances.filter((s) => s.vote === 'against').map((s) => s.characterId);
  return applySplit(state, rng, outcome, {
    opposedIds,
    summary: 'Split from the band when they chose to settle.',
  });
}

/** Resolves the chief's answer to the settling matter (`settle`, `force`, or `drop`). */
export function answerSettling(
  state: GameState,
  rng: Rng,
  instanceId: string,
  choice: SettlingChoice,
  polity?: Polity,
): boolean {
  const idx = state.pending.findIndex((p) => p.instanceId === instanceId && p.settling);
  if (idx === -1) return false;
  const matter = state.pending[idx]!.settling!;
  if (choice === 'settle' && !matter.passed) return false;
  if (choice === 'force' && matter.passed) return false;

  state.pending.splice(idx, 1);

  if (choice === 'drop') {
    state.settlingCooldownUntil = state.turn + SETTLING_CONFIG.dropCooldown;
    log(state, 'season', SETTLING_CONTENT.dropped.replace(/\{tribe\}/g, state.tribeName));
    return true;
  }

  const chosenPolity = polity ?? defaultPolityForSeed(state.seed);
  if (choice === 'force' && eldersVetoRoll(state, rng, 'force', chosenPolity)) {
    state.settlingCooldownUntil = state.turn + SETTLING_CONFIG.dropCooldown;
    log(
      state,
      'court',
      'The elders veto your attempt to force a settlement. The band keeps to the road.',
    );
    return true;
  }

  const forced = choice === 'force';
  state.era = 'chiefdom';
  state.settlement = createSettlement(state.world.here, state.turn);
  initPolity(state, rng, chosenPolity);
  if (forced) applyForcedConsequences(state, rng, matter);

  const split = rollSettlingSplit(state, rng, matter, forced);
  const splinter = applySplitOutcome(state, rng, matter, split);
  const body = SETTLING_CONTENT.outcomes[split]
    .replace(/\{tribe\}/g, state.tribeName)
    .replace(/\{place\}/g, placeLabel(state))
    .replace(/\{clan\}/g, splinter ?? 'the departing families');
  const text = forced ? `${SETTLING_CONTENT.forcedPrefix} ${body}` : body;
  log(state, 'era', text);
  return true;
}
