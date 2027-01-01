import { describe, expect, it } from 'vitest';
import { newGame, rivalName, TRIUMPH_GATHERING } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import {
  classifyLoss,
  favouriteBot,
  playGame,
  randomBot,
  sensibleBot,
} from '../../src/sim/bots.ts';

// Balance guardrails evaluated over an 80-season horizon (see docs/DECISIONS.md D-025).
// If a content or rules change pushes these outside the bands,
// either the change is wrong or the bands need a deliberate update.
function evaluateHorizon(bot: typeof sensibleBot, games: number) {
  let gathered = 0;
  let coups = 0;
  const perSeed: { hadWar: boolean; issued: number; revoked: number }[] = [];
  for (let seed = 1; seed <= games; seed++) {
    const { state, actions } = playGame(newGame(seed), bot, seed * 31, 80);
    if (state.triumphs.some((t) => t.id === TRIUMPH_GATHERING)) gathered++;
    if (state.status.kind === 'lost' && classifyLoss(state) === 'coup') coups++;
    let hadWar = false;
    let issued = 0;
    let revoked = 0;
    for (const a of actions) {
      if (a.type === 'wageWar') hadWar = true;
      else if (a.type === 'issueStanding') issued++;
      else if (a.type === 'revokeStanding') revoked++;
    }
    perSeed.push({ hadWar, issued, revoked });
  }
  return { gathered: gathered / games, coups: coups / games, perSeed };
}

describe('raider-free starts (#273)', () => {
  it('about a third of starts have no raider, and never more than one', () => {
    let free = 0;
    const games = 300;
    for (let seed = 1; seed <= games; seed++) {
      const g = newGame(seed);
      if (!g.clans.rivalId) {
        free++;
        expect(g.rivalStrength).toBe(0);
      }
    }
    expect(free / games).toBeGreaterThanOrEqual(0.25);
    expect(free / games).toBeLessThanOrEqual(0.5);
  });
});

describe('balance bands (bots, 80-season horizon)', () => {
  const sensible = evaluateHorizon(sensibleBot, 150);
  const favourite = evaluateHorizon(favouriteBot, 150);
  const random = evaluateHorizon(randomBot, 150);

  it('a sensible ruler reaches the Gathering triumph sometimes, but not always', () => {
    expect(sensible.gathered).toBeGreaterThan(0.2);
    expect(sensible.gathered).toBeLessThan(0.7);
  });

  it('ruling carelessly is clearly worse', () => {
    expect(random.gathered).toBeLessThan(sensible.gathered - 0.1);
  });

  it('over-relying on a favourite is worse than distributing load sensibly', () => {
    expect(favourite.gathered).toBeLessThan(sensible.gathered);
  });

  it('coups are a real threat, but not the only way to lose', () => {
    for (const r of [sensible, random]) {
      expect(r.coups).toBeGreaterThan(0.02);
      expect(r.coups).toBeLessThan(0.4);
    }
  });

  it("the sensible crisis answer does not depend on an advisor's hidden plotting", () => {
    const state = newGame(1);
    const [plotter, advisor] = state.characters.filter((c) => c.alive);
    expect(plotter).toBeDefined();
    expect(advisor).toBeDefined();

    state.believed.cohesion = 0;
    state.believed.warriors = 0;
    plotter!.power = 26;
    plotter!.perceived.loyalty = 60;
    advisor!.perceived.loyalty = 60;
    plotter!.plotting = 1;
    advisor!.plotting = 0;
    state.pending.push({
      briefingId: 'coup-crisis',
      instanceId: 'b-crisis',
      turn: state.turn,
      crisis: { plotterId: plotter!.id, plotIds: [], loyalIds: [advisor!.id] },
    });

    const whenNotPlotting = sensibleBot(state, Rng.fromSeed(1))[0];
    advisor!.plotting = 1;
    state.pending[state.pending.length - 1]!.crisis!.plotIds.push(advisor!.id);
    state.pending[state.pending.length - 1]!.crisis!.loyalIds = [];
    const whenPlotting = sensibleBot(state, Rng.fromSeed(1))[0];

    expect(whenNotPlotting).toMatchObject({ type: 'answerCrisis', choice: 'fight' });
    expect(whenPlotting).toEqual(whenNotPlotting);
  });

  it('sensible bot issues and revokes standing orders in seeded runs', () => {
    const first50 = sensible.perSeed.slice(0, 50);
    const issued = first50.reduce((sum, s) => sum + s.issued, 0);
    const revoked = first50.reduce((sum, s) => sum + s.revoked, 0);
    expect(issued).toBeGreaterThan(0);
    expect(revoked).toBeGreaterThan(0);
  });

  it('the sensible bot wages war in at least one in ten games', () => {
    const warGames = sensible.perSeed.filter((s) => s.hadWar).length;
    expect(warGames / sensible.perSeed.length).toBeGreaterThanOrEqual(0.1);
  });

  it('correctly classifies fatal unrepelled raids as raid losses even when dishonestly reported', () => {
    const state = newGame(1);
    state.status = { kind: 'lost', reason: 'Too few of your people remain. The tribe is no more.' };
    state.turn = 5;
    state.log.push({
      turn: 5,
      kind: 'threat',
      text: `The ${rivalName(state)} raided at dawn. Tagega reports: "They took little. We held."`,
    });
    expect(classifyLoss(state)).toBe('raid');

    // Truthful failed raid is also classified as raid
    state.log[state.log.length - 1] = {
      turn: 5,
      kind: 'threat',
      text: `The ${rivalName(state)} raided at dawn. Tagega reports: "They took much. We could not hold them."`,
    };
    expect(classifyLoss(state)).toBe('raid');

    // Repelled raid where people starve is classified as starvation, not raid
    state.log[state.log.length - 1] = {
      turn: 5,
      kind: 'threat',
      text: `The ${rivalName(state)} raided at dawn. Tagega reports: "We drove them off."`,
    };
    expect(classifyLoss(state)).toBe('starvation');
  });
});

function evaluateSettledHorizon(bot: typeof sensibleBot, games: number) {
  let survived = 0;
  let survivorPopSum = 0;
  let heldOrGrew = 0;
  for (let seed = 1; seed <= games; seed++) {
    const start = newGame(seed, { start: 'settling' });
    const startPop = start.resources.population;
    const { state } = playGame(start, bot, seed * 31, 40);
    if (state.status.kind !== 'lost') {
      survived++;
      survivorPopSum += state.resources.population;
      if (state.resources.population >= startPop) heldOrGrew++;
    }
  }
  return {
    survival: survived / games,
    avgSurvivorPop: survived > 0 ? survivorPopSum / survived : 0,
    heldOrGrewRate: heldOrGrew / games,
  };
}

describe('settled balance bands (bots, 40-beat horizon)', () => {
  const sensible = evaluateSettledHorizon(sensibleBot, 100);
  const random = evaluateSettledHorizon(randomBot, 100);

  it('a sensible ruler usually survives and holds or grows population', () => {
    expect(sensible.survival).toBeGreaterThanOrEqual(0.75);
    expect(sensible.avgSurvivorPop).toBeGreaterThanOrEqual(75);
    expect(sensible.avgSurvivorPop).toBeLessThanOrEqual(120);
    expect(sensible.heldOrGrewRate).toBeGreaterThan(0.5);
  });

  it('ruling carelessly is clearly worse in a settled start', () => {
    expect(random.survival).toBeLessThan(sensible.survival - 0.1);
  });
});
