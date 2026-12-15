import { describe, expect, it } from 'vitest';
import { BRIEFINGS, getBriefing } from '../../src/content/index.ts';
import {
  CLAN_FEELING_MAX,
  clanName,
  drawBriefings,
  eligible,
  fill,
  gatheringGrudges,
  gatheringGuests,
  newGame,
  reduce,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
} from '../../src/engine/index.ts';
import { odds, resolveOrder } from '../../src/engine/resolve.ts';
import { Rng } from '../../src/engine/rng.ts';
import { exposureText, reportText } from '../../src/engine/text.ts';
import type { Outcome, Resolution } from '../../src/engine/types.ts';
import { sensibleBot } from '../../src/sim/bots.ts';

function setupBaseGatheringState(seed = 42, clanCount: 1 | 2 | 3 | 4 = 4) {
  const state = newGame(seed, { clanCount });
  state.techs.push('oral-law');
  state.resources.population = 105;
  state.believed.population = 105;
  state.resources.food = 200;
  state.believed.food = 200;
  // Ensure speaker is alive so clan-gathering has its presenter.
  if (!state.characters.some((c) => c.alive && c.office === 'speaker')) {
    const elder = state.characters.find((c) => c.alive)!;
    elder.office = 'speaker';
  }
  return state;
}

describe('The Gathering of Clans (#240)', () => {
  it('clan-gathering is ineligible with fewer than two warm/kin/joined met clans and eligible with two', () => {
    const state = setupBaseGatheringState(101);
    const b = getBriefing('clan-gathering');
    const ids = Object.keys(state.clans.truth).sort();

    // Zero met clans -> ineligible
    expect(gatheringGuests(state)).toHaveLength(0);
    expect(eligible(state, b)).toBe(false);

    // Two warm clans, but unmet -> still ineligible
    state.clans.truth[ids[0]!]!.feeling = 40;
    state.clans.truth[ids[1]!]!.feeling = 40;
    expect(gatheringGuests(state)).toHaveLength(0);
    expect(eligible(state, b)).toBe(false);

    // One met warm clan, one met cold clan -> ineligible
    state.clans.met = [ids[0]!, ids[2]!];
    state.clans.truth[ids[2]!]!.feeling = -10;
    expect(gatheringGuests(state)).toEqual([ids[0]!]);
    expect(eligible(state, b)).toBe(false);

    // Second met clan becomes warm -> eligible
    state.clans.met.push(ids[1]!);
    expect(gatheringGuests(state)).toEqual([ids[0]!, ids[1]!]);
    expect(eligible(state, b)).toBe(true);

    // Also counts kin (marriage memory even if feeling is neutral) and joined clans
    state.clans.truth[ids[1]!]!.feeling = 0;
    expect(eligible(state, b)).toBe(false);
    state.clans.truth[ids[1]!]!.memories.push({
      id: 'm-kin',
      kind: 'marriage',
      summary: 'A marriage tied our fires.',
      turn: 1,
      weight: 5,
    });
    expect(eligible(state, b)).toBe(true);

    state.clans.truth[ids[1]!]!.memories = [];
    state.clans.truth[ids[1]!]!.status = 'joined';
    expect(eligible(state, b)).toBe(true);
  });

  it('body text names the real guest clans instead of three small clans', () => {
    const state = setupBaseGatheringState(102);
    const b = getBriefing('clan-gathering');
    const ids = Object.keys(state.clans.truth).sort().slice(0, 2);
    state.clans.met = [...ids];
    for (const id of ids) state.clans.truth[id]!.feeling = 40;

    const text = fill(b.body, state);
    expect(text).not.toContain('Three small clans');
    expect(text).toContain(clanName(state, ids[0]!));
    expect(text).toContain(clanName(state, ids[1]!));
  });

  it('more goodwill lowers hosting difficulty and more guests yield more people', () => {
    const low = setupBaseGatheringState(103);
    const high = setupBaseGatheringState(103);
    const b = getBriefing('clan-gathering');
    const hostOpt = b.options.find((o) => o.id === 'host')!;
    const ids = Object.keys(low.clans.truth).sort();

    // Low goodwill: 2 barely warm clans (feeling 20 each)
    low.clans.met = ids.slice(0, 2);
    for (const id of low.clans.met) low.clans.truth[id]!.feeling = 20;

    // High goodwill: 3 devoted clans (feeling max)
    high.clans.met = ids.slice(0, 3);
    for (const id of high.clans.met) high.clans.truth[id]!.feeling = CLAN_FEELING_MAX;

    const delegateLow = low.characters.find((c) => c.alive && c.office === 'speaker')!;
    const delegateHigh = high.characters.find((c) => c.alive && c.office === 'speaker')!;

    const oddsLow = odds(delegateLow, hostOpt, b, false, 0, low);
    const oddsHigh = odds(delegateHigh, hostOpt, b, false, 0, high);
    expect(oddsHigh.success).toBeGreaterThan(oddsLow.success);

    // Force a clean success on both and compare population gained
    delegateLow.traits.competence = 95;
    delegateLow.traits.loyalty = 100;
    delegateLow.traits.ambition = 0;
    delegateHigh.traits.competence = 95;
    delegateHigh.traits.loyalty = 100;
    delegateHigh.traits.ambition = 0;

    const popBeforeLow = low.resources.population;
    const popBeforeHigh = high.resources.population;
    const resLow = resolveOrder(
      low,
      Rng.fromSeed(7),
      { briefingId: b.id, instanceId: 'g1', turn: low.turn },
      'host',
      delegateLow,
    );
    const resHigh = resolveOrder(
      high,
      Rng.fromSeed(7),
      { briefingId: b.id, instanceId: 'g1', turn: high.turn },
      'host',
      delegateHigh,
    );
    expect(resLow.outcome).toBe('success');
    expect(resHigh.outcome).toBe('success');
    expect(high.resources.population - popBeforeHigh).toBeGreaterThan(
      low.resources.population - popBeforeLow,
    );
  });

  it('a grudge-holding met clan adds trouble (cohesion loss / rival strength bump)', () => {
    const clean = setupBaseGatheringState(104);
    const grudged = setupBaseGatheringState(104);
    const b = getBriefing('clan-gathering');
    const ids = Object.keys(clean.clans.truth).sort();

    for (const s of [clean, grudged]) {
      s.clans.met = ids.slice(0, 2);
      for (const id of s.clans.met) s.clans.truth[id]!.feeling = 45;
      s.resources.cohesion = 70;
      s.believed.cohesion = 70;
    }

    // Add a 3rd met clan holding a grudge and an active raider so rivalStrength can move
    const enemyId = ids[2]!;
    grudged.clans.met.push(enemyId);
    grudged.clans.truth[enemyId]!.feeling = -50;
    grudged.clans.truth[enemyId]!.memories.push({
      id: 'm-insult',
      kind: 'insult',
      summary: 'Harsh words',
      turn: 1,
      weight: -6,
    });
    grudged.clans.rivalId = enemyId;
    grudged.rivalStrength = 15;

    expect(gatheringGrudges(clean)).toEqual([]);
    expect(gatheringGrudges(grudged)).toEqual([enemyId]);

    const dClean = clean.characters.find((c) => c.alive && c.office === 'speaker')!;
    const dGrudge = grudged.characters.find((c) => c.alive && c.office === 'speaker')!;
    for (const d of [dClean, dGrudge]) {
      d.traits.competence = 95;
      d.traits.loyalty = 100;
      d.traits.ambition = 0;
    }

    resolveOrder(
      clean,
      Rng.fromSeed(11),
      { briefingId: b.id, instanceId: 'g1', turn: clean.turn },
      'host',
      dClean,
    );
    resolveOrder(
      grudged,
      Rng.fromSeed(11),
      { briefingId: b.id, instanceId: 'g1', turn: grudged.turn },
      'host',
      dGrudge,
    );

    expect(grudged.resources.cohesion).toBeLessThan(clean.resources.cohesion);
    expect(grudged.rivalStrength).toBeGreaterThan(15);
  });

  it('triumph fires only once guest requirements hold and its log names the clans', () => {
    let s = setupBaseGatheringState(105);
    const ids = Object.keys(s.clans.truth).sort().slice(0, 2);
    s.flags.push('clans-joined');
    s.resources.population = WIN_POPULATION;
    s.believed.population = WIN_POPULATION;

    // Without 2+ gathering guests, clans-joined + population is NOT enough
    s = reduce(s, { type: 'endSeason' });
    expect(s.triumphs.some((t) => t.id === TRIUMPH_GATHERING)).toBe(false);

    // With 2+ gathering guests, the triumph fires and names the clans
    s.clans.met = [...ids];
    for (const id of ids) s.clans.truth[id]!.feeling = 40;
    s = reduce(s, { type: 'endSeason' });
    expect(s.activeTriumph).toBe(TRIUMPH_GATHERING);
    expect(s.triumphs.some((t) => t.id === TRIUMPH_GATHERING)).toBe(true);
    const eraLog = s.log.find((l) => l.kind === 'era' && l.text.includes('chiefdom is born'));
    expect(eraLog).toBeDefined();
    expect(eraLog!.text).toContain(clanName(s, ids[0]!).replace(/^the /i, ''));
    expect(eraLog!.text).toContain(clanName(s, ids[1]!).replace(/^the /i, ''));
  });

  it('one-clan game makes clan-gathering eligible with 1 guest and can trigger TRIUMPH_GATHERING (#387)', () => {
    let s = setupBaseGatheringState(106, 1);
    const b = getBriefing('clan-gathering');
    const ids = Object.keys(s.clans.truth);
    expect(ids).toHaveLength(1);
    const loneId = ids[0]!;

    // Ineligible with 0 guests
    expect(gatheringGuests(s)).toHaveLength(0);
    expect(eligible(s, b)).toBe(false);

    // Eligible once the lone clan is met and warm (or kin/joined)
    s.clans.met = [loneId];
    s.clans.truth[loneId]!.feeling = 40;
    expect(gatheringGuests(s)).toEqual([loneId]);
    expect(eligible(s, b)).toBe(true);

    // Triggers TRIUMPH_GATHERING when clans-joined and WIN_POPULATION are met
    s.flags.push('clans-joined');
    s.resources.population = WIN_POPULATION;
    s.believed.population = WIN_POPULATION;
    s = reduce(s, { type: 'endSeason' });
    expect(s.activeTriumph).toBe(TRIUMPH_GATHERING);
    expect(s.triumphs.some((t) => t.id === TRIUMPH_GATHERING)).toBe(true);
    const eraLog = s.log.find((l) => l.kind === 'era' && l.text.includes('chiefdom is born'));
    expect(eraLog).toBeDefined();
    expect(eraLog!.text).toContain(clanName(s, loneId).replace(/^the /i, ''));
  });
});

describe('Oral law availability and option-level when (#388)', () => {
  it('hides known-tech options on elders-teaching and marks it ineligible once all 3 are known', () => {
    const b = getBriefing('elders-teaching');
    const state = newGame(201);
    state.resources.knowledge = 50;
    state.believed.knowledge = 50;
    if (!state.characters.some((c) => c.alive && c.office === 'elder')) {
      state.characters.find((c) => c.alive)!.office = 'elder';
    }

    // With pottery and foraging-lore known, only 'law' remains eligible.
    state.techs.push('pottery', 'foraging-lore');
    expect(eligible(state, b)).toBe(true);

    let drawnPending: (typeof state.pending)[number] | undefined;
    for (let seed = 1; seed <= 200 && !drawnPending; seed++) {
      const s = structuredClone(state);
      s.pending = [];
      drawBriefings(s, Rng.fromSeed(seed));
      drawnPending = s.pending.find((p) => p.briefingId === 'elders-teaching');
    }
    expect(drawnPending).toBeDefined();
    expect(drawnPending!.options?.map((o) => o.id)).toEqual(['law']);

    // When narrowed to 1 option, odds() has 100% understanding (cannot misunderstand into a hidden option).
    const elder = state.characters.find((c) => c.alive && c.office === 'elder')!;
    const lawOpt = b.options.find((o) => o.id === 'law')!;
    const o = odds(elder, lawOpt, b, false, 0, state, drawnPending!.options!.length);
    expect(o.understand).toBe(100);

    // Once oral-law is also known, elders-teaching has zero eligible options -> ineligible.
    state.techs.push('oral-law');
    expect(eligible(state, b)).toBe(false);
  });

  it('provides a second non-pitch tribal briefing route to oral-law', () => {
    const state = newGame(202);
    state.turn = 10;
    state.resources.population = 80;
    state.believed.population = 80;
    for (const office of ['elder', 'speaker'] as const) {
      if (!state.characters.some((c) => c.alive && c.office === office)) {
        const c = state.characters.find((x) => x.alive && x.office !== 'elder')!;
        c.office = office;
      }
    }

    const secondRoutes = BRIEFINGS.filter(
      (b) =>
        b.era === 'tribal' &&
        b.id !== 'elders-teaching' &&
        !b.pitch &&
        b.options.some((o) => o.success.techs?.includes('oral-law')),
    );
    expect(secondRoutes.length).toBeGreaterThanOrEqual(1);
    expect(secondRoutes.some((b) => eligible(state, b))).toBe(true);

    // Once oral-law is known, the second route should no longer be eligible.
    state.techs.push('oral-law');
    expect(secondRoutes.every((b) => !eligible(state, b))).toBe(true);
  });

  it('sensibleBot avoids options that only teach already-known techs', () => {
    const state = newGame(203);
    state.techs.push('pottery', 'foraging-lore');
    state.pending = [
      {
        briefingId: 'elders-teaching',
        instanceId: 'b-test',
        turn: state.turn,
      },
    ];
    for (let seed = 1; seed <= 20; seed++) {
      const actions = sensibleBot(state, Rng.fromSeed(seed));
      const order = actions.find((a) => a.type === 'order');
      expect(order).toBeDefined();
      if (order?.type === 'order') {
        expect(order.order.optionId).toBe('law');
      }
    }
  });
});

describe('A failed Gathering of Clans is final (#478)', () => {
  const FINALITY = 'will not gather';

  function failedGathering(optionId: 'host' | 'demand', outcome: Outcome, lied: boolean) {
    const state = newGame(7);
    const c = state.characters.find((x) => x.alive)!;
    const r: Resolution = {
      turn: state.turn,
      instanceId: 'g1',
      briefingId: 'clan-gathering',
      orderedOptionId: optionId,
      executedOptionId: optionId,
      delegateId: c.id,
      misunderstood: false,
      diverted: false,
      outcome,
      reportedOutcome: lied ? 'success' : outcome,
      lied,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
    };
    return { state, c, r };
  }

  it('tells the player the clans will not gather again on an honest host failure', () => {
    const { state, c, r } = failedGathering('host', 'failure', false);
    expect(reportText(state, r, c)).toContain(FINALITY);
  });

  it('tells the player the clans will not gather again on an honest demand failure', () => {
    const { state, c, r } = failedGathering('demand', 'failure', false);
    expect(reportText(state, r, c)).toContain(FINALITY);
  });

  it('omits the finality line on partial and success', () => {
    for (const outcome of ['partial', 'success'] as const) {
      const { state, c, r } = failedGathering('host', outcome, false);
      expect(reportText(state, r, c)).not.toContain(FINALITY);
    }
  });

  it('keeps the finality line out of the report when the delegate lied about a failure', () => {
    const { state, c, r } = failedGathering('host', 'failure', true);
    expect(reportText(state, r, c)).not.toContain(FINALITY);
  });

  it('reveals the finality line at census when a failure was lied about', () => {
    const { state, c, r } = failedGathering('host', 'failure', true);
    expect(exposureText(state, r, c)).toContain(FINALITY);
  });

  it('reveals the demand finality line at census when a lied failure is exposed', () => {
    const { state, c, r } = failedGathering('demand', 'failure', true);
    expect(exposureText(state, r, c)).toContain(FINALITY);
    expect(reportText(state, r, c)).not.toContain(FINALITY);
  });
});
