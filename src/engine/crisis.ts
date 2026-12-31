import { CRISIS_LINES, getMotivator } from '../content/index.ts';
import { byId, hasOffice, living } from './characters.ts';
import { addMemory, createMemory } from './debts.ts';
import { removeCharacter } from './lifecycle.ts';
import { log } from './log.ts';
import { applyResources } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import type { Character, CoupCrisis, CrisisChoice, GameState, Pending } from './types.ts';

export const CRISIS_BRIEFING_ID = 'coup-crisis';
/** Plain markers every coup loss reason carries, so `classifyLoss` finds them. Never "seized power". */
export const COUP_LOSS_MARKER = 'The coup';

const fillLine = (t: string, vars: Record<string, string>) =>
  t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

export function crisisPending(state: GameState): Pending | undefined {
  return state.pending.find((p) => p.briefingId === CRISIS_BRIEFING_ID && p.crisis);
}

/** True for a loss that came of a coup crisis (a lost fight or a flight). */
export function isCoupLoss(reason: string): boolean {
  return reason.includes(COUP_LOSS_MARKER);
}

/**
 * The coup breaks: freeze the sides from true state and open the crisis. The chief answers it
 * with `answerCrisis`; nothing here ends the game.
 */
export function startCrisis(
  state: GameState,
  rng: Rng,
  plotter: Character,
  council: Character[],
): void {
  const others = council.filter((c) => c.id !== plotter.id && c.alive);
  const plotIds = others.filter((c) => c.plotting > 0).map((c) => c.id);
  let loyal = others.filter((c) => c.plotting === 0 && c.traits.loyalty >= 50);
  // The reveal: a trusted advisor who is truly not on the chief's side.
  const trusted = others.filter((c) => c.perceived.loyalty >= 50 || c.favor >= 20);
  const pool = trusted.filter((c) => c.plotting > 0 || c.traits.loyalty < 50);
  const turned = rng.weighted(
    pool.map((c) => ({ item: c, weight: c.plotting * 8 + (100 - c.traits.loyalty) })),
  );
  const crisis: CoupCrisis = {
    plotterId: plotter.id,
    plotIds: [...plotIds],
    loyalIds: [],
  };
  if (turned) {
    crisis.turnedId = turned.id;
    if (!crisis.plotIds.includes(turned.id)) crisis.plotIds.push(turned.id);
    loyal = loyal.filter((c) => c.id !== turned.id);
  }
  crisis.loyalIds = loyal.map((c) => c.id);
  state.pending.push({
    briefingId: CRISIS_BRIEFING_ID,
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    crisis,
  });
  log(state, 'coup', fillLine(CRISIS_LINES.breaks, { plotter: plotter.name }), plotter.id);
}

export interface CrisisOdds {
  ours: number;
  theirs: number;
}

/** The fight's fixed part, before the two d20 rolls. Integers only. `worse` adds to the plotter's side. */
export function fightOdds(state: GameState, crisis: CoupCrisis, worse = 0): CrisisOdds | null {
  const plotter = byId(state, crisis.plotterId);
  if (!plotter) return null;
  const alive = (ids: string[]) =>
    ids.map((id) => byId(state, id)).filter((c): c is Character => Boolean(c?.alive));
  const loyal = alive(crisis.loyalIds);
  const backers = alive(crisis.plotIds).filter((c) => c.id !== plotter.id);
  const ours =
    20 +
    Math.floor(state.resources.cohesion / 4) +
    Math.floor(state.resources.warriors / 5) +
    loyal.reduce((s, c) => s + Math.floor(c.power / 2) + Math.floor(c.traits.loyalty / 10), 0);
  const theirs =
    plotter.power +
    backers.reduce((s, c) => s + Math.floor(c.power / 2), 0) +
    (hasOffice(plotter, 'warleader') || (state.polity === 'shrine' && plotter.office === 'priest')
      ? 10
      : 0) +
    worse;
  return { ours, theirs };
}

/** Chance (percent) the plotter refuses a bargain: rises with ambition, pride and greed. */
export function bargainRefusal(plotter: Character): number {
  const m = plotter.motivator;
  return clamp(
    Math.floor(plotter.traits.ambition / 2) +
      (plotter.quirks.includes('proud') ? 20 : 0) +
      (plotter.quirks.includes('greedy') ? 15 : 0) +
      (m === 'power' || m === 'glory' ? 10 : 0),
    5,
    85,
  );
}

/** The ending text carries the betrayal, since the game-over screen shows only the reason. */
function loseReign(state: GameState, crisis: CoupCrisis, reason: string): void {
  const turned = crisis.turnedId ? byId(state, crisis.turnedId) : undefined;
  const plotter = byId(state, crisis.plotterId);
  const reveal =
    turned && plotter
      ? ` ${fillLine(CRISIS_LINES.turned, { turned: turned.name, plotter: plotter.name })}`
      : '';
  state.status = { kind: 'lost', reason: `${reason}${reveal}` };
}

function fight(state: GameState, rng: Rng, p: Pending, crisis: CoupCrisis, worse: number): void {
  const plotter = byId(state, crisis.plotterId)!;
  const odds = fightOdds(state, crisis, worse)!;
  const win = odds.ours + rng.int(0, 20) > odds.theirs + rng.int(0, 20);
  const vars = { plotter: plotter.name };
  if (!win) {
    log(state, 'coup', fillLine(CRISIS_LINES.fightLost, vars), plotter.id);
    loseReign(state, crisis, fillLine(CRISIS_LINES.fightLost, vars));
    return;
  }
  const loyal = crisis.loyalIds.map((id) => byId(state, id)).filter((c) => c?.alive);
  removeCharacter(state, rng, plotter, 'coup', living(state));
  log(state, 'coup', fillLine(CRISIS_LINES.fightWon, vars), plotter.id);
  for (const c of loyal) {
    if (!c) continue;
    c.favor = clamp(c.favor + 10, -100, 100);
    c.traits.loyalty = clamp(c.traits.loyalty + 5, 0, 100);
    log(state, 'court', fillLine(CRISIS_LINES.loyalRise, { name: c.name }), c.id);
  }
  const turned = crisis.turnedId ? byId(state, crisis.turnedId) : undefined;
  if (turned?.alive) {
    turned.favor = clamp(turned.favor - 20, -100, 100);
    turned.fear = clamp(turned.fear + 20, 0, 100);
    turned.plotting = 0;
  }
  applyResources(state.resources, { cohesion: -8 });
  applyResources(state.believed, { cohesion: -8 });
  state.pending = state.pending.filter((x) => x !== p && x.instanceId !== p.instanceId);
}

function bargain(state: GameState, rng: Rng, p: Pending, crisis: CoupCrisis): void {
  const plotter = byId(state, crisis.plotterId)!;
  const vars = { plotter: plotter.name };
  if (rng.chance(bargainRefusal(plotter))) {
    log(state, 'coup', fillLine(CRISIS_LINES.bargainRefused, vars), plotter.id);
    fight(state, rng, p, crisis, 10);
    return;
  }
  const m = getMotivator(plotter.motivator).id;
  let price: string = CRISIS_LINES.prices.other;
  let extra = 0;
  if (m === 'power' || m === 'glory') {
    price = CRISIS_LINES.prices[m];
    extra = 10;
  } else if (m === 'wealth') {
    price = CRISIS_LINES.prices.wealth;
    const paid = Math.min(10, state.resources.food);
    applyResources(state.resources, { food: -paid });
    applyResources(state.believed, { food: -Math.min(10, state.believed.food) });
  }
  plotter.power = clamp(plotter.power + 10 + extra, 0, 100);
  plotter.plotting = 0;
  addMemory(
    plotter,
    createMemory(state, 'promised', { summary: `You bought your seat with ${price}` }),
  );
  log(state, 'coup', fillLine(CRISIS_LINES.bargainAccepted, { ...vars, price }), plotter.id);
  state.pending = state.pending.filter((x) => x.instanceId !== p.instanceId);
}

/** Resolve the standing coup crisis. Returns false for an unknown matter or choice. */
export function answerCrisis(
  state: GameState,
  rng: Rng,
  instanceId: string,
  choice: CrisisChoice,
): boolean {
  const p = state.pending.find((x) => x.instanceId === instanceId);
  const crisis = p?.crisis;
  if (!p || !crisis || p.briefingId !== CRISIS_BRIEFING_ID) return false;
  if (choice !== 'fight' && choice !== 'bargain' && choice !== 'flee') return false;
  const plotter = byId(state, crisis.plotterId);
  if (!plotter?.alive) return false;
  const turned = crisis.turnedId ? byId(state, crisis.turnedId) : undefined;
  if (turned) {
    log(
      state,
      'coup',
      fillLine(CRISIS_LINES.turned, { turned: turned.name, plotter: plotter.name }),
      turned.id,
      plotter.id,
    );
  }
  if (choice === 'flee') {
    log(state, 'coup', fillLine(CRISIS_LINES.fled, { plotter: plotter.name }), plotter.id);
    loseReign(state, crisis, fillLine(CRISIS_LINES.fled, { plotter: plotter.name }));
    return true;
  }
  if (choice === 'fight') fight(state, rng, p, crisis, 0);
  else bargain(state, rng, p, crisis);
  return true;
}
