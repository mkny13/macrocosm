import { describe, expect, it } from 'vitest';
import {
  getBuildDef,
  SETTLEMENT_DANGERS,
  SETTLEMENT_ECONOMY_CONFIG,
} from '../../src/content/index.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import { getNeighbors } from '../../src/engine/index.ts';
import { beatName, isHarvestBeat } from '../../src/engine/log.ts';
import { observe } from '../../src/engine/observation.ts';
import { Rng } from '../../src/engine/rng.ts';
import {
  resolveSettlementDangers,
  settlementDefenseBonus,
  settlementRaidChanceBonus,
  settlementRaidLossDivisor,
  settleStores,
  storageCapacity,
} from '../../src/engine/settlement.ts';
import { settlementView } from '../../src/ui/components/SettlementPanel.tsx';

function settledState(seed = 42) {
  return newGame(seed, { start: 'settling' });
}

describe('settled economy (#403)', () => {
  it('sowing -> harvest cycle yields food deterministically for a seed', () => {
    const a0 = settledState(101);
    const b0 = settledState(101);
    expect(beatName(a0)).toBe('Sowing');
    expect(isHarvestBeat(a0)).toBe(false);

    // Sow 10 plots in Sowing beat
    const a1 = reduce(a0, { type: 'sowFields', amount: 10 });
    const b1 = reduce(b0, { type: 'sowFields', amount: 10 });
    expect(a1.settlement?.sown).toBe(10);
    expect(a1.resources.food).toBe(b1.resources.food);

    // End Sowing -> enters Harvest beat
    const a2 = reduce(a1, { type: 'endSeason' });
    const b2 = reduce(b1, { type: 'endSeason' });
    expect(isHarvestBeat(a2)).toBe(true);
    expect(a2.resources.food).toBe(b2.resources.food);

    // End Harvest -> harvest yield applied deterministically, sown cleared
    const a3 = reduce(a2, { type: 'endSeason' });
    const b3 = reduce(b2, { type: 'endSeason' });
    expect(a3.resources.food).toBe(b3.resources.food);
    expect(a3.settlement?.sown).toBeUndefined();
    expect(a3.settlement?.fields).toBeGreaterThanOrEqual(a0.settlement!.fields);

    // Sowing 0 plots yields less at harvest than sowing 10 plots
    const fallow1 = reduce(settledState(101), { type: 'sowFields', amount: 0 });
    const fallow2 = reduce(fallow1, { type: 'endSeason' });
    const fallow3 = reduce(fallow2, { type: 'endSeason' });
    expect(a3.resources.food).toBeGreaterThan(fallow3.resources.food);
  });

  it('granary, shrine, and wall take beats, have upkeep, and apply their named effects', () => {
    let s = settledState(77);
    const elder = s.characters.find((c) => c.alive && c.office === 'elder') ?? s.characters[0]!;
    const baseCap = storageCapacity(s);
    const baseRaidBonus = settlementRaidChanceBonus(s);
    expect(baseRaidBonus).toBe(SETTLEMENT_ECONOMY_CONFIG.settledRaidChanceBonus);

    // Order granary (2 beats), shrine (2 beats), wall (3 beats)
    const granaryDef = getBuildDef('granary');
    const foodBefore = s.resources.food;
    s = reduce(s, { type: 'orderBuild', kind: 'granary', delegateId: elder.id });
    expect(s.resources.food).toBe(foodBefore - granaryDef.foodCost);
    expect(
      s.settlement?.builds.some((b) => b.kind === 'granary' && b.beatsLeft === granaryDef.beats),
    ).toBe(true);

    // Cannot order duplicate granary while under construction
    const dup = reduce(s, { type: 'orderBuild', kind: 'granary', delegateId: elder.id });
    expect(dup).toBe(s);

    s = reduce(s, { type: 'orderBuild', kind: 'shrine', delegateId: elder.id });
    s = reduce(s, { type: 'orderBuild', kind: 'wall', delegateId: elder.id });

    // Beat 1: granary 1 left, shrine 1 left, wall 2 left
    s = reduce(s, { type: 'endSeason' });
    expect(s.settlement?.builds.find((b) => b.kind === 'granary')?.beatsLeft).toBe(1);
    expect(s.settlement?.completed).toEqual([]);

    // Beat 2: granary & shrine finish; wall 1 left
    s = reduce(s, { type: 'endSeason' });
    expect(s.settlement?.completed).toContain('granary');
    expect(s.settlement?.completed).toContain('shrine');
    expect(storageCapacity(s)).toBeGreaterThan(baseCap);
    expect(settlementRaidChanceBonus(s)).toBe(baseRaidBonus + granaryDef.raidChanceBonus);

    // Beat 3: wall finishes
    s = reduce(s, { type: 'endSeason' });
    expect(s.settlement?.completed).toContain('wall');
    expect(settlementDefenseBonus(s)).toBe(getBuildDef('wall').defenseBonus);
    expect(settlementRaidLossDivisor(s)).toBe(2);

    // Shrine feeds cohesion/knowledge on beat advance
    const cohBefore = s.resources.cohesion;
    const knowBefore = s.resources.knowledge;
    s = reduce(s, { type: 'endSeason' });
    expect(s.resources.knowledge).toBeGreaterThan(knowBefore);
    expect(s.resources.cohesion).not.toBe(cohBefore - 10);
  });

  it('each of the four staying-put dangers can fire in a seeded case', () => {
    // 1. Crowding sickness
    const s1 = settledState(11);
    s1.resources.population = 80;
    const crowding = SETTLEMENT_DANGERS.filter((d) => d.id === 'crowding-sickness');
    const popBefore = s1.resources.population;
    const picked1 = resolveSettlementDangers(s1, Rng.fromSeed(1), crowding);
    expect(picked1?.id).toBe('crowding-sickness');
    expect(s1.resources.population).toBeLessThan(popBefore);

    // 2. Quarrels over land and water
    const s2 = settledState(12);
    const quarrels = SETTLEMENT_DANGERS.filter((d) => d.id === 'land-water-quarrels');
    const cohBefore = s2.resources.cohesion;
    const picked2 = resolveSettlementDangers(s2, Rng.fromSeed(2), quarrels);
    expect(picked2?.id).toBe('land-water-quarrels');
    expect(s2.resources.cohesion).toBeLessThan(cohBefore);

    // 3. Bad harvest (requires harvest beat)
    const s3 = reduce(settledState(13), { type: 'endSeason' });
    expect(isHarvestBeat(s3)).toBe(true);
    const badHarvest = SETTLEMENT_DANGERS.filter((d) => d.id === 'bad-harvest');
    const picked3 = resolveSettlementDangers(s3, Rng.fromSeed(3), badHarvest);
    expect(picked3?.id).toBe('bad-harvest');
    expect(s3.settlement?.badHarvest).toBe(true);

    // 4. Raiders who know where you live
    const s4 = settledState(14);
    s4.rivalStrength = 10;
    const rivalBefore = s4.rivalStrength;
    const raiders = SETTLEMENT_DANGERS.filter((d) => d.id === 'raiders-know-home');
    const picked4 = resolveSettlementDangers(s4, Rng.fromSeed(4), raiders);
    expect(picked4?.id).toBe('raiders-know-home');
    expect(s4.rivalStrength).toBeGreaterThan(rivalBefore);
  });

  it('abandoning the settlement returns to tribal with cohesion/population loss and builds lost', () => {
    let s = settledState(55);
    const elder = s.characters.find((c) => c.alive)!;
    s = reduce(s, { type: 'orderBuild', kind: 'wall', delegateId: elder.id });
    const cohBefore = s.resources.cohesion;
    const popBefore = s.resources.population;

    const abandoned = reduce(s, { type: 'abandonSettlement' });
    expect(abandoned.era).toBe('tribal');
    expect(abandoned.settlement).toBeUndefined();
    expect(abandoned.resources.cohesion).toBeLessThanOrEqual(
      cohBefore - SETTLEMENT_ECONOMY_CONFIG.abandonCohesionLoss,
    );
    expect(abandoned.resources.population).toBeLessThanOrEqual(popBefore);
    expect(abandoned.settlingCooldownUntil).toBeGreaterThan(abandoned.turn);
    expect(abandoned.log.some((e) => e.kind === 'era' && e.text.includes('steep price'))).toBe(
      true,
    );
  });

  it('observe returns banded settlement values in chiefdom and omits them in tribal', () => {
    const tribal = newGame(99);
    expect(observe(tribal).settlement).toBeUndefined();

    const settled = settledState(99);
    const obs = observe(settled);
    expect(obs.settlement).toBeDefined();
    expect(obs.settlement!.fields.band).toBeGreaterThan(0);
    expect(obs.settlement!.herds.band).toBeGreaterThan(0);
    expect(obs.settlement!.stores.band).toBeGreaterThan(0);
    expect(typeof obs.settlement!.fields.words).toBe('string');
    expect(typeof obs.settlement!.herds.words).toBe('string');
    expect(typeof obs.settlement!.stores.words).toBe('string');
  });

  it('settlementView exposes only banded/observed settlement values and active builds', () => {
    const tribal = newGame(99);
    expect(settlementView(tribal)).toBeNull();

    let s = settledState(99);
    s.settlement!.fields = 17;
    s.settlement!.herds = 29;
    s.settlement!.stores = 43;
    const elder = s.characters.find((c) => c.alive)!;
    s = reduce(s, { type: 'orderBuild', kind: 'granary', delegateId: elder.id });

    const view = settlementView(s);
    const obs = observe(s).settlement!;
    expect(view).not.toBeNull();
    expect(view!.fieldsWords).toBe(obs.fields.words);
    expect(view!.herdsWords).toBe(obs.herds.words);
    expect(view!.storesWords).toBe(obs.stores.words);
    expect(view!.fieldsWords).not.toContain('17');
    expect(view!.herdsWords).not.toContain('29');
    expect(view!.storesWords).not.toContain('43');
    expect(view!.builds).toHaveLength(1);
    expect(view!.builds[0]).toMatchObject({ kind: 'granary', beatsLeft: 2 });
  });

  it('withholds exact home build and sowing state during an active journey and restores them on returnHome', () => {
    let s = settledState(21);
    const elder = s.characters.find((c) => c.alive && c.office === 'elder') ?? s.characters[0]!;

    // Complete a granary, leave a shrine under construction, and sow some fields.
    s = reduce(s, { type: 'orderBuild', kind: 'granary', delegateId: elder.id });
    s = reduce(s, { type: 'endSeason' }); // granary 1 beat left
    s = reduce(s, { type: 'endSeason' }); // granary completes
    expect(s.settlement?.completed).toContain('granary');
    s = reduce(s, { type: 'orderBuild', kind: 'shrine', delegateId: elder.id }); // active build
    expect(s.settlement?.builds.some((b) => b.kind === 'shrine')).toBe(true);
    s = reduce(s, { type: 'sowFields', amount: 4 });
    expect(s.settlement?.sown).toBe(4);

    // Before the journey, settlementView exposes exact build and sowing state.
    const before = settlementView(s)!;
    expect(before.builds).toHaveLength(1);
    expect(before.builds[0]).toMatchObject({ kind: 'shrine' });
    expect(before.completed).toContainEqual(expect.objectContaining({ kind: 'granary' }));
    expect(before.sownLabel).toBe('Sown');
    expect(before.sowingBeat).toBe(true);

    // Embark on a 2-beat journey (a place that is not a neighbour of home) so the
    // journey stays active after one endSeason.
    const homeId = s.settlement!.placeId;
    const farPlaceId = Object.keys(s.world.places).find(
      (id) => id !== homeId && !getNeighbors(homeId).includes(id),
    );
    expect(farPlaceId).toBeDefined();
    s = reduce(s, {
      type: 'startJourney',
      target: { kind: 'place', placeId: farPlaceId! },
      regentId: elder.id,
    });
    expect(s.journey).toBeDefined();
    expect(s.journey!.beatsLeft).toBe(2);

    // Advance one beat while away; the journey remains active (beatsLeft does not
    // decrement on the departure beat).
    s = reduce(s, { type: 'endSeason' });
    expect(s.journey).toBeDefined();
    expect(s.journey!.beatsLeft).toBe(2);

    const away = settlementView(s)!;
    const obs = observe(s).settlement!;
    // Scribe bands from the delayed, biased report are preserved.
    expect(away.fieldsWords).toBe(obs.fields.words);
    expect(away.herdsWords).toBe(obs.herds.words);
    expect(away.storesWords).toBe(obs.stores.words);
    expect(away.journey).not.toBeNull();
    expect(away.journey!.beatsLeft).toBe(2);
    // Exact home build and sowing state is withheld while away.
    expect(away.builds).toEqual([]);
    expect(away.completed).toEqual([]);
    expect(away.availableBuilds).toEqual([]);
    expect(away.sowingBeat).toBe(false);
    expect(away.sowPresets).toEqual([]);
    expect(away.sownLabel).toBe('Away');

    // Returning home restores exact build and sowing state.
    const returned = reduce(s, { type: 'returnHome' });
    expect(returned.journey).toBeUndefined();
    const back = settlementView(returned)!;
    expect(back.builds).toHaveLength(1);
    expect(back.builds[0]).toMatchObject({ kind: 'shrine' });
    expect(back.completed).toContainEqual(expect.objectContaining({ kind: 'granary' }));
    expect(back.availableBuilds.length).toBeGreaterThan(0);
    // sowingBeat is computed from the real beat after returning home, not withheld.
    expect(back.sowingBeat).toBe(!isHarvestBeat(returned));
    expect(back.sownLabel).toBe('Sown');
    expect(back.sowPresets.length).toBeGreaterThan(0);
    expect(back.fieldsWords).toBe(observe(returned).settlement!.fields.words);
  });

  it('food plus stores changes by produce minus eaten before spoilage across surplus, full store, and deficit', () => {
    // 1. Surplus into non-full stores
    const sSurplus = settledState(10);
    sSurplus.settlement!.stores = 0;
    const surplusStoresBefore = sSurplus.settlement!.stores;
    const surplusAdjust = settleStores(sSurplus, 100, 40);
    const surplusBank = sSurplus.settlement!.stores + Math.floor(30 / 8) - surplusStoresBefore;
    expect(surplusBank).toBe(30);
    expect(surplusAdjust).toBe(-30);
    expect(100 + surplusAdjust - 40 + (sSurplus.settlement!.stores + 3 - surplusStoresBefore)).toBe(
      100 - 40,
    );

    // 2. Surplus with full stores (stores >= cap)
    const sFull = settledState(11);
    const cap = storageCapacity(sFull);
    sFull.settlement!.stores = cap;
    const fullStoresBefore = sFull.settlement!.stores;
    const fullAdjust = settleStores(sFull, 100, 40);
    const fullSpoil = Math.floor(fullStoresBefore / 8);
    expect(fullAdjust).toBe(0);
    expect(100 + fullAdjust - 40 + (sFull.settlement!.stores + fullSpoil - fullStoresBefore)).toBe(
      100 - 40,
    );

    // 3. Food deficit drawing from stores
    const sDeficit = settledState(12);
    sDeficit.resources.food = 10;
    sDeficit.settlement!.stores = 50;
    const deficitStoresBefore = sDeficit.settlement!.stores;
    const deficitAdjust = settleStores(sDeficit, 10, 40);
    const deficitSpoil = Math.floor((50 - 20) / 8);
    expect(deficitAdjust).toBe(20);
    expect(
      10 + deficitAdjust - 40 + (sDeficit.settlement!.stores + deficitSpoil - deficitStoresBefore),
    ).toBe(10 - 40);
  });
});
