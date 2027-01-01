import { ARRIVALS, getBriefing, getSetPiece, SET_PIECES } from '../content/index.ts';
import type { OptionDef } from '../content/schema.ts';
import { applyArcs } from './arcs.ts';
import { drawBriefings, matchesCondition, presenterOf } from './briefings.ts';
import { byId, hasOffice, living, officeForEra, sameSeat } from './characters.ts';
import {
  acceptJoin,
  applyClanEffect,
  clanContactStep,
  clanName,
  clanReportRng,
  clanSeasonRng,
  formatClanList,
  gatheringGuests,
  gatheringMinGuests,
  hasRaider,
  joinRequestReady,
  moveClans,
  raiderRecovered,
  raiderRng,
  raiderStep,
  refusedClanRng,
  refusedClansDrift,
  refuseJoin,
  rivalName,
} from './clans.ts';
import { court } from './court.ts';
import { crisisPending } from './crisis.ts';
import { applyCustomsUpkeep } from './customs.ts';
import { resolveEnvironment } from './environment.ts';
import { accruePractice, organicDiscoveries } from './growth.ts';
import { decayHabits, recordOrderHabit } from './habits.ts';
import { planInterruption } from './interruption.ts';
import { applyRegentSowing, resolveJourneyBeat } from './journey.ts';
import { createAppointmentPending } from './lifecycle.ts';
import {
  ATTENTION_PER_SEASON,
  beatName,
  isHarvestBeat,
  log,
  seasonOf,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
  yearOfState,
} from './log.ts';
import { handleMigrationOrder, processTravel, updatePlaceDepletion } from './migration.ts';
import { observeDirect } from './observation.ts';
import { attachOpinions } from './opinions.ts';
import { askToMeetStep, parleyRng, settleParley } from './parley.ts';
import { stepPolity } from './polity.ts';
import { applyResources, resolveOrder } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import { handleScoutOrder } from './scouting.ts';
import { canTriggerSetPiece, resolveSetPiece, triggerSetPiece } from './setpiece.ts';
import {
  advanceSettlement,
  resolveSettlementDangers,
  settledProduction,
  settlementDefenseBonus,
  settlementRaidChanceBonus,
  settlementRaidLossDivisor,
  settleStores,
  storageCapacity,
  syncSettlementCensus,
} from './settlement.ts';
import { settlingRng, settlingStep } from './settling.ts';
import { resolveStanding } from './standing.ts';
import { ageChief, deathRoll, recoverChief } from './succession.ts';
import { captureTemperBefore, updateTemper } from './temper.ts';
import { capitalize, exposureText, fill, reportText } from './text.ts';
import { fireThreads, ignoreFiredThreads, tickThreads } from './threads.ts';
import { clanMeetRng } from './trading.ts';
import type { GameState, Office, Pending, Resolution, Resources } from './types.ts';
import { tendVentures } from './ventures.ts';
import {
  claimsStep,
  syncBelievedMoods,
  voiceClaimRng,
  voiceSeasonRng,
  voicesStep,
} from './voices.ts';

export function endSeason(state: GameState, rng: Rng): void {
  const temperBefore = captureTemperBefore(state);
  const preBeatDirect = state.journey ? observeDirect(state) : undefined;
  const preBeatTurn = state.turn;
  if (state.setPiece && !state.setPiece.resolution) {
    const def = getSetPiece(state.setPiece.defId);
    if (def) {
      resolveSetPiece(state, rng, def, state.setPiece);
    }
  }
  state.setPiece = undefined;
  tendVentures(state, rng);
  // A thread matter left unanswered bites now, before orders (it has no options to resolve).
  if (state.threads?.length) ignoreFiredThreads(state);
  resolveOrders(state, rng);
  resolveStanding(state, rng);
  accruePractice(state);
  organicDiscoveries(state);
  advanceSettlement(state, rng);
  if (preBeatDirect) {
    applyRegentSowing(state);
  }
  upkeep(state, rng);
  applyCustomsUpkeep(state);

  updatePlaceDepletion(state);
  processTravel(state, rng);
  threats(state, rng);
  raiderStep(state, raiderRng(state.seed, state.turn));
  refusedClansDrift(state, refusedClanRng(state.seed, state.turn));
  resolveEnvironment(state, rng);
  resolveSettlementDangers(state, rng);
  arrivals(state, rng);
  if (isHarvestBeat(state)) {
    census(state, rng);
    ageChief(state);
  }
  recoverChief(state);
  court(state, rng);
  if (preBeatDirect) {
    resolveJourneyBeat(state, rng, preBeatDirect, preBeatTurn);
  }
  stepPolity(state, rng);
  deathRoll(state);
  // After every rival change this season (raiderStep included), so the rival clan's size mirrors rivalStrength.
  voicesStep(state, voiceSeasonRng(state.seed, state.turn));
  claimsStep(state, voiceClaimRng(state.seed, state.turn));
  moveClans(state, clanSeasonRng(state.seed, state.turn));
  clanContactStep(state, clanReportRng(state.seed, state.turn));
  state.temper = updateTemper(state, temperBefore).temper;
  checkEnd(state);
  if (state.status.kind !== 'playing') return;
  if (state.threads?.length) tickThreads(state, rng);
  state.turn++;
  for (const p of state.pending) p.turn = state.turn;
  state.attention = ATTENTION_PER_SEASON;
  log(state, 'season', `${beatName(state)} of year ${yearOfState(state)} begins.`);
  joinRequestStep(state, clanSeasonRng(state.seed, state.turn));
  askToMeetStep(state, parleyRng(state.seed, state.turn));
  checkSetPieces(state, rng);
  drawBriefings(state, rng);
  settlingStep(state, settlingRng(state.seed, state.turn));
  if (state.threads?.length) {
    fireThreads(state);
    planInterruption(state, rng);
  }
}

function joinRequestStep(state: GameState, rng: Rng): void {
  const ready = joinRequestReady(state, rng);
  if (!ready) return;
  const { clanId } = ready;
  const item: Pending = {
    briefingId: 'clan-join-request',
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    clanId,
    joinRequest: { clanId },
  };
  attachOpinions(state, item, presenterOf(state, getBriefing('clan-join-request')));
  state.pending.push(item);
  log(
    state,
    'season',
    `${capitalize(clanName(state, clanId))} have sent their chief to ask if they may join our fires.`,
  );
}

function handleJoinRequest(state: GameState, rng: Rng, p: Pending): void {
  if (!p.joinRequest) return;
  const order = state.orders.find((o) => o.instanceId === p.instanceId);
  if (order?.optionId === 'accept') {
    acceptJoin(state, rng, p.joinRequest.clanId);
  } else {
    refuseJoin(state, p.joinRequest.clanId);
  }
}

function checkSetPieces(state: GameState, rng: Rng): void {
  for (const sp of SET_PIECES) {
    if (canTriggerSetPiece(state, sp)) {
      triggerSetPiece(state, sp.clanMeet ? clanMeetRng(state.seed, state.turn) : rng, sp.id);
      break;
    }
  }
}

function arrivals(state: GameState, rng: Rng): void {
  const unarrived: readonly ('warleader' | 'speaker')[] = ['warleader', 'speaker'];
  for (const office of unarrived) {
    if (state.characters.some((c) => hasOffice(c, office))) continue;
    const eraOffice = officeForEra(office, state.era);
    if (
      state.pending.some(
        (p) =>
          sameSeat(p.office, office) ||
          p.briefingId === `appoint-${office}` ||
          p.briefingId === `appoint-${eraOffice}`,
      )
    )
      continue;
    const def = ARRIVALS.find(
      (a) => a.office === office && a.era === state.era && matchesCondition(state, a.when),
    );
    if (!def) continue;
    log(state, 'court', fill(def.logText, state));
    createAppointmentPending(state, rng, eraOffice);
  }
}

/** A clan seed's outcome lands on its clan, and the resolution remembers which clan. */
function landClanEffect(
  state: GameState,
  r: Resolution,
  clanId: string | undefined,
  options: OptionDef[],
): void {
  if (!clanId) return;
  r.clanId = clanId;
  const told = r.lied
    ? (options.find((o) => o.id === r.executedOptionId)?.[r.reportedOutcome].clan ?? null)
    : undefined;
  applyClanEffect(state, clanId, r.trueEffects.clan, true, told);
}

function resolveOrders(state: GameState, rng: Rng): void {
  const pending: Pending[] = [...state.pending];
  for (const p of pending) {
    if (p.joinRequest) {
      handleJoinRequest(state, rng, p);
      continue;
    }
    if (p.candidates && p.office) {
      // Pending appointment remains vacant until an appointment order/action is made
      continue;
    }
    if (p.threadId || p.settling) continue;
    const b = getBriefing(p.briefingId);
    const availableOptions = p.options ?? b.options;
    let order = state.orders.find((o) => o.instanceId === p.instanceId);
    let delegate = order ? byId(state, order.delegateId) : undefined;
    const byRuler = Boolean(order && delegate?.alive);
    if (!order || !delegate?.alive) {
      // The leader said nothing: the presenter acts on their own judgment, and gains standing.
      // On the road, the march leader handles the hazard unless the presenter is someone else's call.
      const leader =
        b.when.hazard !== undefined ? byId(state, state.world.travel?.leaderId ?? '') : undefined;
      const regent = state.journey ? byId(state, state.journey.regentId) : undefined;
      const presenter = leader?.alive ? leader : regent?.alive ? regent : presenterOf(state, b);
      if (!presenter) continue;
      const opt =
        availableOptions.find((o) => o.tempts.includes(presenter.motivator)) ?? availableOptions[0];
      if (!opt) continue;
      order = { instanceId: p.instanceId, optionId: opt.id, delegateId: presenter.id };
      delegate = presenter;
      presenter.power = clamp(presenter.power + 5, 0, 100);
      log(
        state,
        'court',
        `With no word from you, ${presenter.name} acted on "${fill(b.title, state)}" alone.`,
        presenter.id,
      );
    }
    const r = resolveOrder(
      state,
      rng,
      p,
      order.optionId,
      delegate,
      availableOptions,
      byRuler,
      order.intent,
    );
    if (byRuler) recordOrderHabit(state, p, order.optionId);
    state.resolutions.push(r);
    if (!p.parley?.emptyMeet) landClanEffect(state, r, p.clanId ?? b.clanId, availableOptions);
    if (p.parley) settleParley(state, p.parley, r.executedOptionId !== 'leave');
    handleMigrationOrder(state, r, delegate, rng);
    handleScoutOrder(state, rng, r, delegate, p, availableOptions);
    log(state, 'report', reportText(state, r, delegate, availableOptions), delegate.id);
    for (const t of r.trueEffects.techs ?? [])
      log(state, 'tech', `Your people have learned something new: ${t}.`);
  }
  state.pending = state.pending.filter((p) => p.candidates && p.candidates.length > 0);
  state.orders = [];
}

const PRODUCE = [6, 7, 8, 2];

function huntingGroundsBonus(state: GameState): number {
  let bonus = 0;
  for (const groundId of state.world?.huntingGrounds ?? []) {
    const ground = state.world.places[groundId];
    if (ground) bonus += Math.floor(ground.traits.game / 10);
  }
  return bonus;
}

/** One turn's food: what is gathered, whether unstored food rots, whether the band can grow. */
interface Harvest {
  produce: number;
  rots: boolean;
  grows: boolean;
}

function tribalHarvest(state: GameState): Harvest {
  const r = state.resources;
  const season = seasonOf(state.turn);
  let produce = Math.floor((r.population * PRODUCE[season]!) / 10);
  // A season on the road produces nothing; the departure season was spent in camp (D-041).
  const travel = state.world?.travel;
  if (travel && travel.startedTurn !== state.turn) {
    produce = 0;
  } else {
    const currentPlace = state.world ? state.world.places[state.world.here] : undefined;
    if (currentPlace) {
      produce = Math.floor((produce * currentPlace.traits.game) / 50);
    }
    produce += huntingGroundsBonus(state);
  }
  if (season === 3 && state.techs.includes('foraging-lore'))
    produce += Math.floor(r.population / 5);
  if (season !== 3 && state.techs.includes('agriculture')) produce += Math.floor(r.population / 4);
  return { produce, rots: season === 3, grows: season < 3 };
}

function upkeep(state: GameState, rng: Rng): void {
  const r = state.resources;
  const settled = state.era === 'chiefdom' && state.settlement !== undefined;
  const settledProd = settled ? settledProduction(state, rng) : undefined;
  const { produce, rots, grows } = settledProd ?? tribalHarvest(state);
  const spoilDivisor = settledProd?.spoilDivisor ?? 2;
  const eat = Math.floor((r.population * 5) / 10 + (r.warriors * 3) / 10);
  // Food rots above carrying capacity (pottery and granary add storage); winter without pottery hits all stores.
  const capacity = settled
    ? storageCapacity(state)
    : state.techs.includes('pottery')
      ? Math.floor((r.population * 3) / 2)
      : r.population;
  const storeAdjust = settled ? settleStores(state, produce, eat) : 0;
  const surplus = Math.max(0, r.food - capacity);
  const spoil =
    Math.floor(surplus / spoilDivisor) +
    (rots && !state.techs.includes('pottery') ? Math.floor(r.food / 8) : 0);
  const delta = produce + storeAdjust - eat - spoil;
  const food = r.food + delta;
  const change: Partial<Resources> = { food: delta };
  if (food < 0) {
    change.population = -Math.ceil(-food / 3);
    change.cohesion = -6;
    log(state, 'season', 'The stores are empty. People are starving.');
  } else if (grows && food > r.population) {
    change.population = Math.max(1, Math.floor(r.population / 18));
  }
  change.cohesion = (change.cohesion ?? 0) + (r.cohesion < 50 ? 1 : r.cohesion > 60 ? -1 : 0);
  const knowledge =
    1 + Math.floor((living(state).find((c) => hasOffice(c, 'elder'))?.traits.competence ?? 0) / 30);
  change.knowledge = knowledge;
  applyResources(state.resources, change);
  // The leader sees the same seasonal change applied to what they believe.
  applyResources(state.believed, change);
  if (rng.chance(5)) {
    applyResources(state.resources, { food: 15 });
    applyResources(state.believed, { food: 15 });
    log(
      state,
      'season',
      settled
        ? 'The grain stood thicker than anyone hoped. The stores swell.'
        : 'A beached whale! The gods are generous this season.',
    );
  }
}

function threats(state: GameState, rng: Rng): void {
  // No raider, no growth and no raids (#273); one may turn up later in `raiderStep`.
  // A raider that has already recovered stands down in `raiderStep` this season and does not raid first.
  if (!hasRaider(state) || raiderRecovered(state)) return;
  state.rivalStrength = clamp(state.rivalStrength + rng.int(0, 3), 0, 999);
  const r = state.resources;
  const defense =
    Math.floor(r.warriors * (state.techs.includes('bronze') ? 1.5 : 1)) +
    (state.flags.includes('palisade') ? 10 : 0) +
    settlementDefenseBonus(state);
  const raidChance = Math.max(
    0,
    Math.floor((state.rivalStrength - defense) * 0.8) + 1 + settlementRaidChanceBonus(state),
  );
  if (!rng.chance(raidChance)) return;
  if (!state.flags.includes('rival-threat')) state.flags.push('rival-threat');
  const wl = living(state).find((c) => hasOffice(c, 'warleader'));
  const repelled = defense * 10 >= state.rivalStrength * 8;
  const lossDiv = settlementRaidLossDivisor(state);
  const losses: Partial<Resources> = repelled
    ? { warriors: -rng.int(0, 2) }
    : {
        food: -Math.min(r.food, Math.floor((state.rivalStrength * 0.5) / lossDiv)),
        population: -Math.floor(state.rivalStrength / (8 * lossDiv)),
        warriors: -rng.int(1, 2),
        cohesion: -Math.max(1, Math.floor(3 / lossDiv)),
      };
  applyResources(state.resources, losses);
  state.rivalStrength = clamp(state.rivalStrength - 4, 0, 999);
  const lie =
    !repelled && wl !== undefined && rng.chance(((100 - wl.traits.honesty) * 6) / 10 + wl.fear / 3);
  const told: Partial<Resources> = lie
    ? Object.fromEntries(Object.entries(losses).map(([k, v]) => [k, Math.trunc((v ?? 0) / 3)]))
    : losses;
  applyResources(state.believed, told);
  const teller = wl ? `${wl.name} reports` : 'Survivors report';
  const rival = rivalName(state);
  const raidLine = rival === 'raiders' ? 'Raiders struck at dawn.' : `The ${rival} raided at dawn.`;
  log(
    state,
    'threat',
    repelled
      ? `${raidLine} ${teller}: "We drove them off."`
      : `${raidLine} ${teller}: "${lie ? 'They took little. We held.' : 'They took much. We could not hold them.'}"`,
    wl?.id,
  );
  if (lie && wl) {
    state.resolutions.push({
      turn: state.turn,
      instanceId: `raid${state.turn}`,
      briefingId: 'rival-raid-plan',
      orderedOptionId: 'raid',
      executedOptionId: 'raid',
      delegateId: wl.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'partial',
      lied: true,
      trueEffects: { resources: losses },
      reportedEffects: { resources: told },
      exposed: false,
    });
  }
}

function census(state: GameState, rng: Rng): void {
  const diffs = (Object.keys(state.resources) as (keyof Resources)[])
    .map((k) => [k, state.resources[k] - state.believed[k]] as const)
    .filter(([, d]) => d !== 0);
  if (diffs.length) {
    const text = diffs.map(([k, d]) => `${k} ${d > 0 ? '+' : ''}${d}`).join(', ');
    log(
      state,
      'census',
      `The winter count differs from what you were told: ${text}.`,
      crisisPending(state)?.crisis?.plotterId,
    );
  } else {
    log(state, 'census', 'The winter count matches what you were told.');
  }
  state.believed = { ...state.resources };
  syncSettlementCensus(state);
  syncBelievedMoods(state);
  applyArcs(state);
  decayHabits(state);
  for (const r of state.resolutions) {
    if (r.exposed || !(r.lied || r.diverted)) continue;
    if (!rng.chance(55)) continue;
    r.exposed = true;
    const targetPlaceId = r.orderedOptionId.startsWith('scout:')
      ? r.orderedOptionId.slice(6)
      : r.executedOptionId.startsWith('scout:')
        ? r.executedOptionId.slice(6)
        : undefined;
    if (targetPlaceId && state.world?.believed[targetPlaceId]) {
      state.world.believed[targetPlaceId].exposed = true;
    }
    const c = byId(state, r.delegateId);
    if (c) {
      if (r.lied) c.perceived.honesty = clamp(c.perceived.honesty - 15, 0, 100);
      if (r.diverted) c.perceived.loyalty = clamp(c.perceived.loyalty - 12, 0, 100);
    }
    log(state, 'census', exposureText(state, r, c), c?.id);
  }
}

function checkEnd(state: GameState): void {
  if (state.status.kind !== 'playing') return;
  const r = state.resources;
  const guests = gatheringGuests(state);
  if (
    state.flags.includes('clans-joined') &&
    guests.length >= gatheringMinGuests(state) &&
    r.population >= WIN_POPULATION &&
    !state.triumphs.some((t) => t.id === TRIUMPH_GATHERING)
  ) {
    state.triumphs.push({ id: TRIUMPH_GATHERING, turn: state.turn });
    state.activeTriumph = TRIUMPH_GATHERING;
    const names = formatClanList(state, guests);
    const lead = names.charAt(0).toUpperCase() + names.slice(1);
    log(state, 'era', `${lead} unite under ${state.leaderName}. A chiefdom is born.`);
  }

  if (r.population < 15) {
    state.status = { kind: 'lost', reason: 'Too few of your people remain. The tribe is no more.' };
  } else if (r.cohesion <= 0) {
    state.status = {
      kind: 'lost',
      reason: 'The families drift apart to other fires. Your tribe has scattered.',
    };
  }
  if (state.status.kind === 'lost') log(state, 'era', state.status.reason);
}
