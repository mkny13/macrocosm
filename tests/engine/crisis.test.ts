import { describe, expect, it } from 'vitest';
import {
  bargainRefusal,
  court,
  crisisPending,
  fightOdds,
  type GameState,
  hashState,
  isCoupLoss,
  newGame,
  reduce,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';

/** A state where the first advisor's coup has just broken. */
function coupState(seed: number, opts: { loyalAdvisors?: boolean } = {}): GameState {
  const state = newGame(seed);
  const [plotter, ...rest] = state.characters.filter((c) => c.alive);
  plotter!.motivator = 'power';
  plotter!.plotting = 4;
  plotter!.power = 70;
  plotter!.traits.ambition = 100;
  plotter!.traits.loyalty = 0;
  for (const c of rest) {
    c.plotting = 0;
    c.motivator = 'duty';
    c.power = 0;
    c.traits.loyalty = opts.loyalAdvisors ? 90 : 10;
  }
  state.resources.cohesion = 40;
  court(state, Rng.fromSeed(seed));
  // The loyal grow strong only once the night is upon them, so the coup itself still breaks.
  if (opts.loyalAdvisors) for (const c of rest) c.power = 100;
  return state;
}

const answer = (s: GameState, choice: 'fight' | 'bargain' | 'flee') =>
  reduce(s, { type: 'answerCrisis', instanceId: crisisPending(s)!.instanceId, choice });

describe('coup crisis', () => {
  it('a strong plotter at plotting 4 opens a crisis instead of ending the reign', () => {
    const s = coupState(1);
    expect(s.status.kind).toBe('playing');
    const p = crisisPending(s);
    expect(p?.briefingId).toBe('coup-crisis');
    expect(p?.crisis?.plotterId).toBeTruthy();
    expect(s.log.some((l) => l.kind === 'coup' && /armed men/.test(l.text))).toBe(true);
    expect(s.log.some((l) => /overthrown/.test(l.text))).toBe(false);
  });

  it('fighting with strong loyal advisors wins more often than with none', () => {
    const rate = (loyalAdvisors: boolean) => {
      let wins = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const s = coupState(seed, { loyalAdvisors });
        if (!crisisPending(s)) continue;
        if (answer(s, 'fight').status.kind === 'playing') wins++;
      }
      return wins;
    };
    expect(rate(true)).toBeGreaterThan(rate(false));
  });

  it('fight odds count the loyal side', () => {
    const strong = coupState(2, { loyalAdvisors: true });
    const weak = coupState(2, { loyalAdvisors: false });
    const a = fightOdds(strong, crisisPending(strong)!.crisis!)!;
    const b = fightOdds(weak, crisisPending(weak)!.crisis!)!;
    expect(a.ours).toBeGreaterThan(b.ours);
  });

  it('a won fight removes the plotter and clears the crisis', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const s = coupState(seed, { loyalAdvisors: true });
      const id = crisisPending(s)!.crisis!.plotterId;
      const after = answer(s, 'fight');
      if (after.status.kind !== 'playing') continue;
      expect(crisisPending(after)).toBeUndefined();
      expect(after.characters.find((c) => c.id === id)!.alive).toBe(false);
      return;
    }
    throw new Error('no fight was won in 50 seeds');
  });

  it('bargain keeps the chief, raises the plotter, resets plotting and records a debt', () => {
    let kept = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = coupState(seed);
      const id = crisisPending(s)!.crisis!.plotterId;
      const before = s.characters.find((c) => c.id === id)!;
      const after = answer(s, 'bargain');
      const plotter = after.characters.find((c) => c.id === id)!;
      if (after.status.kind !== 'playing' || !plotter.alive) continue;
      kept++;
      expect(crisisPending(after)).toBeUndefined();
      expect(plotter.power).toBeGreaterThanOrEqual(before.power);
      expect(plotter.plotting).toBe(0);
      expect(plotter.memories.some((m) => m.kind === 'promised')).toBe(true);
    }
    expect(kept).toBeGreaterThan(0);
  });

  it('bargain raises the plotter power when there is room', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = coupState(seed);
      const id = crisisPending(s)!.crisis!.plotterId;
      s.characters.find((c) => c.id === id)!.power = 40;
      s.characters.find((c) => c.id === id)!.traits.ambition = 0;
      s.characters.find((c) => c.id === id)!.quirks = [];
      s.characters.find((c) => c.id === id)!.motivator = 'wealth';
      const after = answer(s, 'bargain');
      const plotter = after.characters.find((c) => c.id === id)!;
      if (after.status.kind === 'playing' && plotter.alive) {
        expect(plotter.power).toBeGreaterThan(40);
        return;
      }
    }
    throw new Error('no bargain accepted');
  });

  it('flee and a lost fight end the game with distinct reasons, never "seized power"', () => {
    const fled = answer(coupState(3), 'flee');
    expect(fled.status.kind).toBe('lost');
    let lostFight: GameState | undefined;
    for (let seed = 1; seed <= 60 && !lostFight; seed++) {
      const r = answer(coupState(seed), 'fight');
      if (r.status.kind === 'lost') lostFight = r;
    }
    expect(lostFight).toBeDefined();
    const a = (fled.status as { reason: string }).reason;
    const b = (lostFight!.status as { reason: string }).reason;
    expect(a).not.toBe(b);
    expect(a).not.toMatch(/seized power/);
    expect(b).not.toMatch(/seized power/);
    expect(isCoupLoss(a)).toBe(true);
    expect(isCoupLoss(b)).toBe(true);
    expect(a).toMatch(/fled|slipped/);
    expect(b).toMatch(/fought/);
  });

  it('refuses time passing and invalid answers while the crisis stands', () => {
    const s = coupState(4);
    expect(reduce(s, { type: 'endSeason' })).toBe(s);
    expect(reduce(s, { type: 'answerCrisis', instanceId: 'nope', choice: 'fight' })).toBe(s);
    const id = crisisPending(s)!.instanceId;
    expect(
      reduce(s, { type: 'answerCrisis', instanceId: id, choice: 'surrender' as 'fight' }),
    ).toBe(s);
    const someone = s.characters.find((c) => c.alive)!;
    expect(reduce(s, { type: 'treat', characterId: someone.id, treatment: 'praise' })).toBe(s);
    // No crisis pending: answering is invalid too.
    const calm = newGame(4);
    expect(reduce(calm, { type: 'answerCrisis', instanceId: 'b1', choice: 'fight' })).toBe(calm);
  });

  it('is deterministic for a fixed seed', () => {
    for (const choice of ['fight', 'bargain', 'flee'] as const) {
      expect(hashState(answer(coupState(5), choice))).toBe(hashState(answer(coupState(5), choice)));
    }
    expect(hashState(coupState(5))).toBe(hashState(coupState(5)));
  });

  it('a greedy, proud, ambitious plotter refuses more often', () => {
    const s = coupState(6);
    const c = s.characters[0]!;
    c.traits.ambition = 0;
    c.quirks = [];
    c.motivator = 'duty';
    const calm = bargainRefusal(c);
    c.traits.ambition = 90;
    c.quirks = ['proud', 'greedy'];
    expect(bargainRefusal(c)).toBeGreaterThan(calm);
  });

  it('the reveal names who turned, in the log, only after the choice', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const s = coupState(seed);
      const turnedId = crisisPending(s)!.crisis!.turnedId;
      if (!turnedId) continue;
      const turned = s.characters.find((c) => c.id === turnedId)!;
      expect(s.log.some((l) => l.text.includes(turned.name) && l.kind === 'coup')).toBe(false);
      const after = answer(s, 'flee');
      expect(after.log.some((l) => l.text.includes(turned.name) && l.kind === 'coup')).toBe(true);
      return;
    }
    throw new Error('no turned advisor in 100 seeds');
  });

  it('a lost reign carries the betrayal in its ending text, which the game-over screen shows', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const s = coupState(seed);
      const turnedId = crisisPending(s)!.crisis!.turnedId;
      if (!turnedId) continue;
      const turned = s.characters.find((c) => c.id === turnedId)!;
      const after = answer(s, 'flee');
      expect((after.status as { reason: string }).reason).toContain(turned.name);
      return;
    }
    throw new Error('no turned advisor in 100 seeds');
  });
});
