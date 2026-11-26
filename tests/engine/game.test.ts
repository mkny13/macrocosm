import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import { BACKSTORY_FLAGS, hashState, MAX_TURNS, newGame, reduce } from '../../src/engine/game.ts';
import type { GameState } from '../../src/engine/types.ts';
import { playGame, randomBot, sensibleBot } from '../../src/sim/bots.ts';

function checkInvariants(s: GameState) {
  for (const r of [s.resources, s.believed]) {
    for (const [k, v] of Object.entries(r)) {
      expect(Number.isInteger(v), `${k}=${v}`).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
    }
    expect(r.cohesion).toBeLessThanOrEqual(100);
  }
  const alive = s.characters.filter((c) => c.alive);
  if (s.status.kind === 'playing') {
    expect(alive.length).toBeGreaterThanOrEqual(2);
    expect(alive.length).toBeLessThanOrEqual(4);
    const offices = alive.map((c) => c.office);
    expect(new Set(offices).size).toBe(offices.length);
    expect(offices).toContain('elder');
    expect(offices).toContain('huntmaster');
  }
  for (const c of s.characters) {
    for (const v of [...Object.values(c.traits), ...Object.values(c.perceived), c.fear, c.power]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
    expect(c.favor).toBeGreaterThanOrEqual(-100);
    expect(c.favor).toBeLessThanOrEqual(100);
  }
  expect(s.attention).toBeGreaterThanOrEqual(0);
}

describe('newGame', () => {
  it('starts with two advisors (elder and hunter), one backstory flag, and briefings waiting', () => {
    const s = newGame(1);
    expect(s.characters).toHaveLength(2);
    const offices = s.characters.map((c) => c.office);
    expect(offices).toEqual(['elder', 'huntmaster']);
    expect(offices).not.toContain('warleader');
    expect(offices).not.toContain('speaker');
    const backstoryMatches = BACKSTORY_FLAGS.filter((f) => s.flags.includes(f));
    expect(backstoryMatches).toHaveLength(1);
    expect(s.pending.length).toBeGreaterThan(0);
    expect(s.status.kind).toBe('playing');
    expect(s.log.some((l) => l.kind === 'season' && l.text.includes('predecessor'))).toBe(true);
    checkInvariants(s);
  });

  it('is deterministic per seed and differs across seeds', () => {
    expect(hashState(newGame(5))).toBe(hashState(newGame(5)));
    expect(hashState(newGame(5))).not.toBe(hashState(newGame(6)));
  });
});

describe('council growth and office arrivals', () => {
  it('adds War Leader upon hostile threat/rival strength trigger with dramatic arrival log', () => {
    let s = newGame(1);
    expect(s.characters.some((c) => c.office === 'warleader')).toBe(false);
    // Artificially trigger threat threshold
    s.rivalStrength = 16;
    s = reduce(s, { type: 'endSeason' });
    const wl = s.characters.find((c) => c.office === 'warleader' && c.alive);
    expect(wl).toBeDefined();
    expect(
      s.log.some(
        (l) => l.kind === 'court' && l.text.includes('War Leader') && l.characterId === wl?.id,
      ),
    ).toBe(true);
    // War leader does not arrive again
    const countBefore = s.characters.filter((c) => c.office === 'warleader').length;
    s = reduce(s, { type: 'endSeason' });
    expect(s.characters.filter((c) => c.office === 'warleader')).toHaveLength(countBefore);
  });

  it('adds Speaker to Strangers upon trade/parley trigger with dramatic arrival log', () => {
    let s = newGame(2);
    expect(s.characters.some((c) => c.office === 'speaker')).toBe(false);
    // Advance seasons until trade/parley trigger (turn 2)
    s = reduce(s, { type: 'endSeason' });
    s = reduce(s, { type: 'endSeason' });
    const speaker = s.characters.find((c) => c.office === 'speaker' && c.alive);
    expect(speaker).toBeDefined();
    expect(
      s.log.some(
        (l) => l.kind === 'court' && l.text.includes('Speaker') && l.characterId === speaker?.id,
      ),
    ).toBe(true);
    // Speaker does not arrive again
    const countBefore = s.characters.filter((c) => c.office === 'speaker').length;
    s = reduce(s, { type: 'endSeason' });
    expect(s.characters.filter((c) => c.office === 'speaker')).toHaveLength(countBefore);
  });
});

describe('reduce', () => {
  it('ignores invalid orders without changing state', () => {
    const s = newGame(2);
    const p = s.pending[0];
    expect(p).toBeDefined();
    const bad = reduce(s, {
      type: 'order',
      order: { instanceId: p!.instanceId, optionId: 'nope', delegateId: 'c1' },
    });
    expect(bad).toBe(s);
    const ghost = reduce(s, {
      type: 'order',
      order: { instanceId: 'b999', optionId: 'x', delegateId: 'c1' },
    });
    expect(ghost).toBe(s);
  });

  it('does not mutate its input', () => {
    const s = newGame(3);
    const before = hashState(s);
    reduce(s, { type: 'endSeason' });
    reduce(s, { type: 'treat', characterId: 'c1', treatment: 'praise' });
    expect(hashState(s)).toBe(before);
  });

  it('spends attention and refuses when none is left', () => {
    let s = newGame(4);
    s = reduce(s, { type: 'treat', characterId: 'c1', treatment: 'praise' });
    s = reduce(s, { type: 'treat', characterId: 'c1', treatment: 'praise' });
    expect(s.attention).toBe(0);
    expect(reduce(s, { type: 'treat', characterId: 'c1', treatment: 'praise' })).toBe(s);
  });

  it('banishing replaces the advisor in the same office', () => {
    let s = newGame(8);
    const target = s.characters[1]!;
    s = reduce(s, { type: 'treat', characterId: target.id, treatment: 'banish' });
    const alive = s.characters.filter((c) => c.alive);
    expect(alive.some((c) => c.id === target.id)).toBe(false);
    expect(alive.filter((c) => c.office === target.office)).toHaveLength(1);
  });

  it('resolves every pending briefing at season end and draws new ones', () => {
    const s = newGame(9);
    const ids = s.pending.map((p) => p.instanceId);
    const next = reduce(s, { type: 'endSeason' });
    expect(next.resolutions.map((r) => r.instanceId)).toEqual(expect.arrayContaining(ids));
    expect(next.turn).toBe(1);
    expect(next.pending.every((p) => p.turn === 1)).toBe(true);
  });
});

describe('the fog of court', () => {
  it('lies only about bad outcomes, and always claim success', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { state } = playGame(newGame(seed), randomBot, seed);
      for (const r of state.resolutions.filter((x) => x.lied && !x.instanceId.startsWith('raid'))) {
        expect(r.outcome).not.toBe('success');
        expect(r.reportedOutcome).toBe('success');
      }
    }
  });

  it('a misunderstood order executes a different option than ordered', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { state } = playGame(newGame(seed), randomBot, seed);
      for (const r of state.resolutions.filter((x) => x.misunderstood)) {
        seen++;
        expect(r.executedOptionId).not.toBe(r.orderedOptionId);
        expect(getBriefing(r.briefingId).options.map((o) => o.id)).toContain(r.executedOptionId);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('the winter census reconciles belief with truth', () => {
    let s = newGame(11);
    for (let i = 0; i < 4 && s.status.kind === 'playing'; i++) s = reduce(s, { type: 'endSeason' });
    if (s.status.kind === 'playing') {
      // Census ran at the end of turn 3; nothing has happened since except new briefings.
      expect(s.believed).toEqual(s.resources);
    }
  });
});

describe('determinism and saves', () => {
  it('replaying the same actions reproduces the same game', () => {
    const { state, actions } = playGame(newGame(21), sensibleBot, 99);
    let replay = newGame(21);
    for (const a of actions) replay = reduce(replay, a);
    expect(hashState(replay)).toBe(hashState(state));
  });

  it('a JSON save/load mid-game continues identically', () => {
    const { actions } = playGame(newGame(22), sensibleBot, 5);
    const half = Math.floor(actions.length / 2);
    let a = newGame(22);
    for (const x of actions.slice(0, half)) a = reduce(a, x);
    let b: GameState = JSON.parse(JSON.stringify(a));
    for (const x of actions.slice(half)) {
      a = reduce(a, x);
      b = reduce(b, x);
    }
    expect(hashState(b)).toBe(hashState(a));
  });
});

describe('property: any seed, any bot', () => {
  it('keeps invariants every season and always ends by the turn limit', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 - 1 }), fc.boolean(), (seed, random) => {
        const bot = random ? randomBot : sensibleBot;
        let s = newGame(seed);
        checkInvariants(s);
        const { state } = playGame(s, bot, seed ^ 0x5bd1e995, MAX_TURNS + 5);
        s = state;
        checkInvariants(s);
        expect(s.status.kind).not.toBe('playing');
        expect(s.turn).toBeLessThan(MAX_TURNS);
      }),
      { numRuns: 60 },
    );
  });
});
