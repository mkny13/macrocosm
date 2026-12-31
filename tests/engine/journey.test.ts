import { describe, expect, it } from 'vitest';
import {
  bandOf,
  createCharacter,
  endSeason,
  newGame,
  observe,
  reduce,
  upgradeSave,
} from '../../src/engine/index.ts';
import { resolveJourneyBeat } from '../../src/engine/journey.ts';
import { isHarvestBeat } from '../../src/engine/log.ts';
import { observeDirect } from '../../src/engine/observation.ts';
import { getNeighbors } from '../../src/engine/places.ts';
import { Rng } from '../../src/engine/rng.ts';

function settledState(seed = 7) {
  return newGame(seed, { start: 'settling' });
}

describe('personal journeys with a regent and scribe channel (#551)', () => {
  it('refuses journeys in the tribal era', () => {
    const tribal = newGame(1);
    const advisor = tribal.characters.find((c) => c.alive)!;
    const neighbor = Object.keys(tribal.world.places).find((id) => id !== tribal.world.here)!;
    const next = reduce(tribal, {
      type: 'startJourney',
      target: { kind: 'place', placeId: neighbor },
      regentId: advisor.id,
    });
    expect(next).toBe(tribal);
    expect(next.journey).toBeUndefined();
  });

  it('embarks in chiefdom era with a chosen regent and reveals destination place truth', () => {
    const s0 = settledState(11);
    const regent = s0.characters.find((c) => c.alive)!;
    const targetPlaceId = Object.keys(s0.world.places).find(
      (id) => id !== s0.settlement!.placeId && !s0.world.believed[id]?.seenTurn,
    )!;
    // Plant a false belief at targetPlaceId to verify firsthand sight overrides it.
    s0.world.believed[targetPlaceId] = {
      id: targetPlaceId,
      name: s0.world.places[targetPlaceId]!.name,
      kind: s0.world.places[targetPlaceId]!.kind,
      traits: { game: 99, water: 99, shelter: 99, danger: 1 },
      reportedBy: regent.id,
      reportedTurn: s0.turn - 1,
      lied: true,
    };

    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: regent.id,
    });

    expect(s1).not.toBe(s0);
    expect(s1.journey).toBeDefined();
    expect(s1.journey!.regentId).toBe(regent.id);
    expect(s1.journey!.target).toEqual({ kind: 'place', placeId: targetPlaceId });
    expect(s1.believed.food).toBeLessThan(s0.believed.food);

    const belief = s1.world.believed[targetPlaceId]!;
    expect(belief.seenTurn).toBe(s0.turn);
    expect(belief.reportedBy).toBeUndefined();
    expect(belief.traits).toEqual(s0.world.places[targetPlaceId]!.traits);
  });

  it('reveals exact clan truth when visiting a neighbouring clan', () => {
    const s0 = settledState(12);
    const regent = s0.characters.find((c) => c.alive)!;
    const clanId = Object.keys(s0.clans.truth)[0]!;
    const truth = s0.clans.truth[clanId]!;
    // Corrupt believed clan info
    s0.clans.believed[clanId] = {
      placeId: s0.settlement!.placeId,
      sizeGuess: 999,
      mood: 'furious',
      lastHeard: s0.turn - 2,
      reporterId: regent.id,
    };

    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'clan', clanId },
      regentId: regent.id,
    });

    expect(s1.journey).toBeDefined();
    expect(s1.clans.met).toContain(clanId);
    const b = s1.clans.believed[clanId]!;
    expect(b.placeId).toBe(truth.placeId);
    expect(b.sizeGuess).toBe(truth.size);
    expect(b.reporterId).toBeUndefined();
    expect(s1.world.believed[truth.placeId]?.seenTurn).toBe(s0.turn);
  });

  it('sets beatsLeft to 2 when the target clan camp is not adjacent to home', () => {
    const s0 = settledState(13);
    const regent = s0.characters.find((c) => c.alive)!;
    const clanId = Object.keys(s0.clans.truth)[0]!;
    const truth = s0.clans.truth[clanId]!;
    const homeId = s0.settlement!.placeId;
    expect(truth.placeId).not.toBe(homeId);
    expect(getNeighbors(homeId)).not.toContain(truth.placeId);

    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'clan', clanId },
      regentId: regent.id,
    });

    expect(s1.journey).toBeDefined();
    expect(s1.journey!.target).toEqual({ kind: 'clan', clanId });
    expect(s1.journey!.beatsLeft).toBe(2);
  });

  it('sets beatsLeft to 1 when the target clan camp is adjacent to home', () => {
    const s0 = settledState(14);
    const regent = s0.characters.find((c) => c.alive)!;
    const clanId = Object.keys(s0.clans.truth)[0]!;
    const truth = s0.clans.truth[clanId]!;
    const homeId = s0.settlement!.placeId;
    expect(truth.placeId).not.toBe(homeId);
    expect(getNeighbors(homeId)).toContain(truth.placeId);

    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'clan', clanId },
      regentId: regent.id,
    });

    expect(s1.journey).toBeDefined();
    expect(s1.journey!.target).toEqual({ kind: 'clan', clanId });
    expect(s1.journey!.beatsLeft).toBe(1);
  });

  it('sets beatsLeft to 1 when the target clan camp is the home place', () => {
    const s0 = settledState(15);
    const regent = s0.characters.find((c) => c.alive)!;
    const clanId = Object.keys(s0.clans.truth)[0]!;
    const truth = s0.clans.truth[clanId]!;
    expect(truth.placeId).toBe(s0.settlement!.placeId);

    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'clan', clanId },
      regentId: regent.id,
    });

    expect(s1.journey).toBeDefined();
    expect(s1.journey!.target).toEqual({ kind: 'clan', clanId });
    expect(s1.journey!.beatsLeft).toBe(1);
  });

  it('delivers delayed and scribe-biased home reports while away instead of direct observe() sight', () => {
    const s0 = settledState(13);
    const regent = s0.characters.find((c) => c.alive)!;
    // Make regent dishonest so scribe writes flattering reports.
    regent.traits.honesty = 15;
    regent.traits.ambition = 70;
    const targetPlaceId = Object.keys(s0.world.places).find((id) => id !== s0.settlement!.placeId)!;

    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: regent.id,
    });

    // Advance one beat while away
    const s2 = reduce(s1, { type: 'endSeason' });
    expect(s2.journey).toBeDefined();
    expect(s2.journey!.scribeReport.bias).toBe('flattering');
    expect(s2.journey!.scribeReport.asOfTurn).toBe(s1.turn);

    // Drop ground-truth food sharply at home while chief is away
    s2.resources.food = 0;
    const awaySight = observe(s2);
    const trueFoodBand = bandOf(s2.seed, 'food', 0);
    // Scribe report is delayed (from s1.turn) AND flattering, so it does not match current ground truth 0
    expect(awaySight.food.band).toBeGreaterThan(trueFoodBand);
  });

  it('lets the regent act in the chief absence and escalates ambition/coup risk', () => {
    const s0 = settledState(14);
    const regent = s0.characters.find((c) => c.alive)!;
    regent.traits.ambition = 85;
    regent.traits.loyalty = 20;
    regent.traits.honesty = 20;
    regent.power = 40;
    regent.plotting = 1;
    const initialPower = regent.power;

    const targetPlaceId = Object.keys(s0.world.places).find((id) => id !== s0.settlement!.placeId)!;
    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: regent.id,
    });

    const s2 = reduce(s1, { type: 'endSeason' });
    const regentAfter = s2.characters.find((c) => c.id === regent.id)!;
    expect(regentAfter.power).toBeGreaterThan(initialPower);

    // Either regent actions were recorded while away or a coup crisis already broke out
    const actedOrCouped =
      (s2.journey?.regentActions.length ?? 0) > 0 || s2.pending.some((p) => p.crisis !== undefined);
    expect(actedOrCouped).toBe(true);

    // Run until coup triggers or journey ends
    let cur = s2;
    let sawCrisis = cur.pending.some((p) => p.crisis !== undefined);
    for (let i = 0; i < 3 && cur.journey && !sawCrisis; i++) {
      cur = reduce(cur, { type: 'endSeason' });
      sawCrisis = cur.pending.some((p) => p.crisis !== undefined);
    }
    expect(sawCrisis).toBe(true);
  });

  it('returns home automatically after journey beats or via returnHome, restoring direct observe()', () => {
    const s0 = settledState(15);
    const regent = s0.characters.find((c) => c.alive)!;
    regent.traits.honesty = 85;
    regent.traits.loyalty = 90;
    regent.traits.ambition = 15;
    const targetPlaceId = Object.keys(s0.world.places).find((id) => id !== s0.settlement!.placeId)!;

    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: regent.id,
    });
    expect(s1.journey).toBeDefined();

    // Explicit returnHome restores direct observation
    const returned = reduce(s1, { type: 'returnHome' });
    expect(returned.journey).toBeUndefined();
    expect(observe(returned).food.band).toBe(
      bandOf(returned.seed, 'food', returned.resources.food),
    );

    // Automatic return after beats elapse
    const cur = s1;
    for (let i = 0; i < 4 && cur.journey; i++) {
      endSeason(cur, Rng.fromState(cur.rng));
    }
    expect(cur.journey).toBeUndefined();
  });

  it('preserves active journey state across save/load round-trip', () => {
    const s0 = settledState(16);
    const regent = s0.characters.find((c) => c.alive)!;
    const targetPlaceId = Object.keys(s0.world.places).find((id) => id !== s0.settlement!.placeId)!;
    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: regent.id,
    });

    const raw = JSON.parse(JSON.stringify(s1));
    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(loaded!.journey).toBeDefined();
    expect(loaded!.journey).toEqual(s1.journey);
  });

  it('rejects dead, un-officed, and joined-clan-chief regents while accepting living council advisors', () => {
    const s0 = settledState(17);
    const targetPlaceId = Object.keys(s0.world.places).find((id) => id !== s0.settlement!.placeId)!;
    const rng = Rng.fromState(s0.rng);

    const deadAdvisor = { ...s0.characters[0]!, id: 'dead_adv', alive: false };
    const unofficedCouncillor = createCharacter(rng, s0, undefined, {
      name: 'Unofficed Councillor',
      traits: { competence: 60, loyalty: 70, honesty: 70, ambition: 30 },
      motivator: 'kin',
      talents: ['elder'],
      quirks: [],
      memories: [],
    });
    const clanChiefNoOffice = createCharacter(rng, s0, undefined, {
      name: 'Foreign Chief',
      traits: { competence: 65, loyalty: 50, honesty: 60, ambition: 55 },
      motivator: 'power',
      talents: ['warleader'],
      quirks: [],
      memories: [],
      clanId: 'clan_1',
    });
    const clanChiefWithOffice = createCharacter(rng, s0, 'elder', {
      name: 'Appointed Foreign Chief',
      traits: { competence: 65, loyalty: 50, honesty: 60, ambition: 55 },
      motivator: 'kin',
      talents: ['elder'],
      quirks: [],
      memories: [],
      clanId: 'clan_2',
    });

    s0.characters.push(deadAdvisor, unofficedCouncillor, clanChiefNoOffice, clanChiefWithOffice);

    for (const badId of [
      deadAdvisor.id,
      unofficedCouncillor.id,
      clanChiefNoOffice.id,
      clanChiefWithOffice.id,
    ]) {
      const rejected = reduce(s0, {
        type: 'startJourney',
        target: { kind: 'place', placeId: targetPlaceId },
        regentId: badId,
      });
      expect(rejected).toBe(s0);
      expect(rejected.journey).toBeUndefined();
    }

    const validAdvisor = s0.characters.find((c) => c.alive && c.office !== undefined && !c.clanId)!;
    const accepted = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: validAdvisor.id,
    });
    expect(accepted).not.toBe(s0);
    expect(accepted.journey?.regentId).toBe(validAdvisor.id);
  });

  it('sows fields on a Sowing beat when sown is unset and records the regent sow action', () => {
    let s0 = settledState(18);
    if (isHarvestBeat(s0)) {
      s0 = reduce(s0, { type: 'endSeason' });
    }
    expect(isHarvestBeat(s0)).toBe(false);
    const regent = s0.characters.find((c) => c.alive && c.office !== undefined && !c.clanId)!;
    regent.traits.honesty = 85;
    regent.traits.loyalty = 90;
    regent.traits.ambition = 15;
    regent.plotting = 0;

    s0.settlement!.fields = 8;
    s0.settlement!.sown = undefined;
    s0.resources.population = 50;

    const targetPlaceId = Object.keys(s0.world.places).find((id) => id !== s0.settlement!.placeId)!;
    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: regent.id,
    });

    const expectedPlots = Math.max(1, Math.floor(s1.settlement!.fields / 2));
    const s2 = reduce(s1, { type: 'endSeason' });

    expect(s2.settlement!.sown).toBe(expectedPlots);
    expect(s2.journey?.regentActions).toContain(
      `${regent.name} ordered ${expectedPlots} plots sown while you were on the road.`,
    );
  });

  it('never lowers a regent plotting score when checkRegentAmbition runs at high plotting', () => {
    const s0 = settledState(19);
    const regent = s0.characters.find((c) => c.alive && c.office !== undefined && !c.clanId)!;
    regent.plotting = 9;
    regent.traits.ambition = 80;
    regent.traits.loyalty = 30;

    const targetPlaceId = Object.keys(s0.world.places).find((id) => id !== s0.settlement!.placeId)!;
    const s1 = reduce(s0, {
      type: 'startJourney',
      target: { kind: 'place', placeId: targetPlaceId },
      regentId: regent.id,
    });

    resolveJourneyBeat(s1, Rng.fromState(s1.rng), observeDirect(s1), s1.turn);
    const regentAfter = s1.characters.find((c) => c.id === regent.id)!;
    expect(regentAfter.plotting).toBe(10);
  });
});
