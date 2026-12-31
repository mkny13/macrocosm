import { describe, expect, it } from 'vitest';
import { hashState, newGame, reduce } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Action, GameState } from '../../src/engine/types.ts';
import { type Bot, favouriteBot, randomBot, sensibleBot } from '../../src/sim/bots.ts';

// reduce() shares the log and resolution entries of `prev` with the state it returns instead of
// deep-copying them (docs/decisions/2026-11-30-reduce-sharing.md). These tests prove that no
// action writes through to `prev`: every `prev` is deep-frozen (ES modules are strict, so a write
// to a frozen object throws). Seed 1 of each bot also compares hashState(prev) before and after
// every action as a sampled cross-check on the freeze.

function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const child of Object.values(v)) deepFreeze(child);
  }
  return v;
}

/** Actions the bots never take, so the playthrough covers every reducer branch. */
function extras(s: GameState, rng: Rng): Action[] {
  const c = s.characters.find((x) => x.alive);
  const out: Action[] = [];
  if (c && rng.chance(30)) {
    out.push({
      type: 'judged',
      characterId: c.id,
      order: 'Dig a pit trap by the ford',
      outcome: rng.pick(['success', 'partial', 'failure'] as const),
      trueEffects: { resources: { food: 6 } },
      reportedEffects: { resources: { food: 9 } },
      report: 'The pit took a boar.',
    });
  }
  if (rng.chance(30)) out.push({ type: 'record', text: `Season ${s.turn} remembered` });
  if (c && rng.chance(20)) {
    out.push({
      type: 'startVenture',
      title: 'A stone wall',
      goal: 'Wall the camp',
      holderId: c.id,
    });
  }
  const v = s.ventures?.[0];
  if (v && rng.chance(10)) out.push({ type: 'dropVenture', id: v.id });
  if (rng.chance(20)) {
    out.push({
      type: 'openThread',
      title: 'Smoke to the north',
      stakes: 'Strangers may come',
      size: 4,
      about: c ? [c.id] : [],
    });
  }
  const t = s.threads?.find((x) => x.status === 'open');
  if (t) {
    if (rng.chance(40)) out.push({ type: 'tickThread', id: t.id, by: 1 });
    else if (rng.chance(20)) out.push({ type: 'endThread', id: t.id, outcome: 'resolved' });
  }
  const p = s.pending[0];
  if (p && rng.chance(30)) {
    out.push({
      type: 'setMatterText',
      instanceId: p.instanceId,
      title: 'A matter',
      opening: 'Listen.',
      situation: 'Something stirs.',
    });
  }
  return out;
}

function playFrozen(seed: number, bot: Bot, seasons: number, checkHash = false) {
  const rng = Rng.fromSeed(seed * 17);
  let s = newGame(seed);
  let actions = 0;
  const step = (a: Action) => {
    const prev = deepFreeze(s);
    const before = checkHash ? hashState(prev) : undefined;
    const next = reduce(prev, a);
    if (before !== undefined) {
      expect(hashState(prev), `${a.type} changed prev`).toBe(before);
    }
    if (next !== prev) {
      // The returned state is a fresh object with its own mutable spine.
      expect(Object.isFrozen(next)).toBe(false);
      expect(Object.isFrozen(next.characters)).toBe(false);
      expect(Object.isFrozen(next.log)).toBe(false);
    }
    s = next;
    actions++;
  };
  for (let i = 0; i < seasons && s.status.kind === 'playing'; i++) {
    if (s.activeTriumph) step({ type: 'acknowledgeTriumph' });
    const planned = [...bot(s, rng), ...extras(s, rng)];
    // Cancel one order now and then; then end the season.
    const o = s.orders[0];
    if (o && rng.chance(20)) planned.push({ type: 'cancelOrder', instanceId: o.instanceId });
    for (const a of [...planned, { type: 'endSeason' } as const]) {
      step(a);
      if (s.activeTriumph) step({ type: 'acknowledgeTriumph' });
    }
  }
  return { state: s, actions };
}

describe('reduce shares history with prev without changing it', () => {
  const bots: [string, Bot][] = [
    ['sensible', sensibleBot],
    ['random', randomBot],
    ['favourite', favouriteBot],
  ];
  for (const [name, bot] of bots) {
    it(`never writes to a frozen prev across seeded ${name}-bot games`, () => {
      for (let seed = 1; seed <= 8; seed++) {
        const { actions } = playFrozen(seed, bot, 80, seed === 1);
        expect(actions).toBeGreaterThan(0);
      }
    });
  }

  it('shares log and resolution entries, copies the rest', () => {
    let s = newGame(3);
    for (let i = 0; i < 6; i++) s = reduce(s, { type: 'endSeason' });
    expect(s.log.length).toBeGreaterThan(0);
    const c = s.characters.find((x) => x.alive)!;
    const next = reduce(s, { type: 'treat', characterId: c.id, treatment: 'praise' });
    expect(next).not.toBe(s);
    expect(next.log).not.toBe(s.log);
    expect(next.log.length).toBe(s.log.length + 1);
    expect(next.log[0]).toBe(s.log[0]);
    expect(next.characters).not.toBe(s.characters);
    expect(next.characters[0]).not.toBe(s.characters[0]);
    if (s.resolutions.length) expect(next.resolutions[0]).not.toBe(s.resolutions[0]);
  });

  it('returns the very same prev for an invalid action', () => {
    const s = newGame(5);
    expect(reduce(s, { type: 'cancelOrder', instanceId: 'nope' })).toBe(s);
    expect(reduce(s, { type: 'treat', characterId: 'nobody', treatment: 'praise' })).toBe(s);
  });
});
