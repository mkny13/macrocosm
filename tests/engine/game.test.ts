import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  BACKSTORY_FLAGS,
  generateScoutOptions,
  hashState,
  newGame,
  reduce,
  resolveOrder,
  TRIUMPH_GATHERING,
  WIN_POPULATION,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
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
    const pendingVacancies = s.pending
      .filter((p) => p.candidates && p.office)
      .map((p) => p.office!);
    const minAlive = 2 - pendingVacancies.filter((o) => o === 'elder' || o === 'huntmaster').length;
    const joinedClans = Object.values(s.clans.truth).filter((t) => t.status === 'joined').length;
    const heirSlot = s.polity === 'hereditary' && s.hereditary ? 1 : 0;
    expect(alive.length).toBeGreaterThanOrEqual(minAlive);
    expect(alive.length).toBeLessThanOrEqual(4 + joinedClans + heirSlot);
    const offices = alive.filter((c) => c.office !== undefined).map((c) => c.office);
    expect(new Set(offices).size).toBe(offices.length);
    const loreOffice = s.era === 'chiefdom' ? 'priest' : 'elder';
    const foodOffice = s.era === 'chiefdom' ? 'steward' : 'huntmaster';
    if (!pendingVacancies.includes('elder') && !pendingVacancies.includes('priest')) {
      expect(offices).toContain(loreOffice);
    }
    if (!pendingVacancies.includes('huntmaster') && !pendingVacancies.includes('steward')) {
      expect(offices).toContain(foodOffice);
    }
  }
  for (const c of s.characters) {
    const numericValues = [
      c.traits.competence,
      c.traits.loyalty,
      c.traits.ambition,
      c.traits.honesty,
      c.perceived.competence,
      c.perceived.loyalty,
      c.perceived.ambition,
      c.perceived.honesty,
      c.fear,
      c.power,
    ];
    for (const v of numericValues) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
    expect(c.favor).toBeGreaterThanOrEqual(-100);
    expect(c.favor).toBeLessThanOrEqual(100);
    expect(typeof c.motivator).toBe('string');
    expect(Array.isArray(c.talents)).toBe(true);
    expect(Array.isArray(c.perceived.talents)).toBe(true);
    expect(Array.isArray(c.quirks)).toBe(true);
    expect(c.quirks.length).toBeGreaterThanOrEqual(1);
    expect(c.quirks.length).toBeLessThanOrEqual(2);
    expect(Array.isArray(c.perceived.quirks)).toBe(true);
    expect(Array.isArray(c.memories)).toBe(true);
    expect(c.memories.length).toBeLessThanOrEqual(6);
  }
  expect(s.attention).toBeGreaterThanOrEqual(0);
  expect(Array.isArray(s.triumphs)).toBe(true);
  expect(s.version).toBe(3);
  expect(s.world).toBeDefined();
  expect(typeof s.world.here).toBe('string');
  expect(s.world.places[s.world.here]).toBeDefined();
  expect(s.world.believed[s.world.here]).toBeDefined();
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
    expect(s.triumphs).toEqual([]);
    expect(s.activeTriumph).toBeNull();
    expect(s.log.some((l) => l.kind === 'season' && l.text.includes('predecessor'))).toBe(true);
    expect(s.log.some((l) => l.kind === 'season' && l.text.includes('predecessor'))).toBe(true);
    checkInvariants(s);
  });

  it('is deterministic per seed and differs across seeds', () => {
    expect(hashState(newGame(5))).toBe(hashState(newGame(5)));
    expect(hashState(newGame(5))).not.toBe(hashState(newGame(6)));
  });

  it('enforces starting offices even when a non-starting office appointment is pending', () => {
    const s = newGame(10);
    // Artificially add a pending appointment for speaker
    s.pending.push({
      briefingId: 'appoint-speaker',
      instanceId: 'b999',
      turn: s.turn,
      office: 'speaker',
      candidates: [
        {
          id: 'cand-s1',
          name: 'SpeakerCand',
          office: 'speaker',
          traits: { competence: 50, loyalty: 50, ambition: 50, honesty: 50 },
          motivator: 'wealth',
          talents: ['elder'],
          backer: { kind: 'faction', id: 'elders', name: 'Clan Elders' },
          impressions: ['steady'],
        },
      ],
    });
    // With speaker pending, checkInvariants must succeed because elder and huntmaster are alive
    expect(() => checkInvariants(s)).not.toThrow();

    // Now artificially remove elder without an elder appointment pending
    s.characters = s.characters.filter((c) => c.office !== 'elder');
    // checkInvariants must catch that elder is missing!
    expect(() => checkInvariants(s)).toThrow();
  });
});

describe('council growth and office arrivals', () => {
  it('adds War Leader upon hostile threat/rival strength trigger with dramatic arrival log', () => {
    let s = newGame(1);
    expect(s.characters.some((c) => c.office === 'warleader')).toBe(false);
    // Artificially trigger threat threshold
    s.rivalStrength = 16;
    s = reduce(s, { type: 'endSeason' });
    const appoint = s.pending.find(
      (p) => p.office === 'warleader' || p.briefingId === 'appoint-warleader',
    );
    expect(appoint).toBeDefined();
    expect(appoint?.candidates?.length).toBeGreaterThanOrEqual(2);
    expect(s.characters.some((c) => c.office === 'warleader' && c.alive)).toBe(false);

    // Before appointment: arrival log announces office opening and required appointment
    const arrivalLog = s.log.find(
      (l) => l.kind === 'court' && l.text.includes('War Leader') && !l.characterId,
    );
    expect(arrivalLog).toBeDefined();
    expect(arrivalLog?.text).toContain('The council must appoint a War Leader');
    expect(arrivalLog?.text).not.toContain('joins your council');
    expect(arrivalLog?.text).not.toContain('steps forward');
    expect(arrivalLog?.text).not.toContain('Your advisor');

    s = reduce(s, {
      type: 'appoint',
      instanceId: appoint!.instanceId,
      candidateId: appoint!.candidates![0]!.id,
    });
    const wl = s.characters.find((c) => c.office === 'warleader' && c.alive);
    expect(wl).toBeDefined();
    const appointLog = s.log.find((l) => l.kind === 'court' && l.characterId === wl?.id);
    expect(appointLog).toBeDefined();
    expect(appointLog?.text).toContain(`${wl?.name} joins your council as War Leader, backed by`);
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
    const appoint = s.pending.find(
      (p) => p.office === 'speaker' || p.briefingId === 'appoint-speaker',
    );
    expect(appoint).toBeDefined();
    expect(appoint?.candidates?.length).toBeGreaterThanOrEqual(2);
    expect(s.characters.some((c) => c.office === 'speaker' && c.alive)).toBe(false);

    // Before appointment: arrival log announces office opening and required appointment
    const arrivalLog = s.log.find(
      (l) => l.kind === 'court' && l.text.includes('Speaker') && !l.characterId,
    );
    expect(arrivalLog).toBeDefined();
    expect(arrivalLog?.text).toContain('The council must appoint a Speaker to Strangers');
    expect(arrivalLog?.text).not.toContain('joins your council');
    expect(arrivalLog?.text).not.toContain('steps forward');
    expect(arrivalLog?.text).not.toContain('Your advisor');

    s = reduce(s, {
      type: 'appoint',
      instanceId: appoint!.instanceId,
      candidateId: appoint!.candidates![0]!.id,
    });
    const speaker = s.characters.find((c) => c.office === 'speaker' && c.alive);
    expect(speaker).toBeDefined();
    const appointLog = s.log.find((l) => l.kind === 'court' && l.characterId === speaker?.id);
    expect(appointLog).toBeDefined();
    expect(appointLog?.text).toContain(
      `${speaker?.name} joins your council as Speaker to Strangers, backed by`,
    );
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
    expect(alive.filter((c) => c.office === target.office)).toHaveLength(0);
    const appoint = s.pending.find(
      (p) => p.office === target.office || p.briefingId === `appoint-${target.office}`,
    );
    expect(appoint).toBeDefined();
    s = reduce(s, {
      type: 'appoint',
      instanceId: appoint!.instanceId,
      candidateId: appoint!.candidates![0]!.id,
    });
    expect(s.characters.filter((c) => c.alive && c.office === target.office)).toHaveLength(1);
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
  it('a misunderstood dynamic scout order executes an alternate scout option', () => {
    const state = newGame(1);
    const briefing = getBriefing('scouts');
    const options = generateScoutOptions(state);
    const scoutOptions = options.filter((option) => option.id.startsWith('scout:'));
    expect(briefing.scoutOptions).toBe(true);
    expect(scoutOptions.length).toBeGreaterThan(1);

    const orderedOption = scoutOptions[0]!;
    const pending = {
      briefingId: briefing.id,
      instanceId: 'test-scout',
      turn: state.turn,
      options,
    };
    const delegate = state.characters.find((character) => character.office === 'huntmaster')!;
    delegate.traits.competence = 0;
    delegate.motivator = 'duty';

    const resolution = resolveOrder(
      state,
      Rng.fromSeed(48),
      pending,
      orderedOption.id,
      delegate,
      options,
    );

    expect(resolution.misunderstood).toBe(true);
    expect(resolution.orderedOptionId).toBe(orderedOption.id);
    expect(resolution.executedOptionId).not.toBe(resolution.orderedOptionId);
    expect(resolution.executedOptionId).toMatch(/^scout:/);
    expect(scoutOptions.map((option) => option.id)).toContain(resolution.executedOptionId);
  });

  it('a misunderstood hold order executes an available scout option', () => {
    const state = newGame(1);
    const briefing = getBriefing('scouts');
    const options = generateScoutOptions(state);
    const scoutOptions = options.filter((option) => option.id.startsWith('scout:'));
    expect(briefing.scoutOptions).toBe(true);
    expect(scoutOptions.length).toBeGreaterThan(0);
    expect(options.map((option) => option.id)).toContain('hold');

    const pending = {
      briefingId: briefing.id,
      instanceId: 'test-hold',
      turn: state.turn,
      options,
    };
    const delegate = state.characters.find((character) => character.office === 'huntmaster')!;
    delegate.traits.competence = 0;
    delegate.motivator = 'duty';

    const resolution = resolveOrder(state, Rng.fromSeed(48), pending, 'hold', delegate, options);

    expect(resolution.misunderstood).toBe(true);
    expect(resolution.orderedOptionId).toBe('hold');
    expect(resolution.executedOptionId).not.toBe(resolution.orderedOptionId);
    expect(resolution.executedOptionId).toMatch(/^scout:/);
    expect(scoutOptions.map((option) => option.id)).toContain(resolution.executedOptionId);
  });

  let cachedRandomResolutions: readonly (readonly GameState['resolutions'][number][])[] | null =
    null;
  function randomBotResolutions() {
    if (!cachedRandomResolutions) {
      cachedRandomResolutions = Array.from({ length: 40 }, (_, i) => {
        const seed = i + 1;
        return playGame(newGame(seed), randomBot, seed).state.resolutions;
      });
    }
    return cachedRandomResolutions;
  }

  it('lies only about bad outcomes, and always claim success', () => {
    let liedSeen = 0;
    for (const resolutions of randomBotResolutions()) {
      for (const r of resolutions.filter((x) => x.lied && !x.instanceId.startsWith('raid'))) {
        liedSeen++;
        expect(r.outcome).not.toBe('success');
        expect(r.reportedOutcome).toBe('success');
      }
    }
    expect(liedSeen).toBeGreaterThan(0);
  });

  it('a misunderstood order executes a different option than ordered', () => {
    let seen = 0;
    for (const resolutions of randomBotResolutions()) {
      for (const r of resolutions.filter((x) => x.misunderstood)) {
        seen++;
        expect(r.executedOptionId).not.toBe(r.orderedOptionId);
        const b = getBriefing(r.briefingId);
        // Route and scout briefings build their options when drawn (`move:<placeId>`, `scout:<placeId>`).
        if (b.routeOptions) expect(r.executedOptionId).toMatch(/^(stay|move:)/);
        else if (b.scoutOptions) expect(r.executedOptionId).toMatch(/^(hold|scout:)/);
        else expect(b.options.map((o) => o.id)).toContain(r.executedOptionId);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('the winter census reconciles belief with truth', () => {
    let s = newGame(11);
    for (let i = 0; i < 4 && s.status.kind === 'playing'; i++) s = reduce(s, { type: 'endSeason' });
    expect(s.status.kind).toBe('playing');
    // Census ran at the end of turn 3; nothing has happened since except new briefings.
    expect(s.believed).toEqual(s.resources);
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

describe('endless play and triumphs', () => {
  it('does not end the game when reaching 80 seasons', () => {
    const turnLimit = 80;
    const s = newGame(10);
    s.turn = turnLimit;
    for (const c of s.characters) {
      c.traits.loyalty = 100;
      c.plotting = 0;
    }
    s.resources.food = 1000;
    s.believed.food = 1000;
    s.resources.cohesion = 80;
    s.believed.cohesion = 80;
    const next = reduce(s, { type: 'endSeason' });
    expect(next.turn).toBe(turnLimit + 1);
    expect(next.status.kind).toBe('playing');
  });

  it('reaching the Gathering records triumph and sets activeTriumph, leaving status as playing', () => {
    let s = newGame(1, { clanCount: 2 });
    const ids = Object.keys(s.clans.truth).sort();
    s.clans.met = [...ids];
    for (const id of ids) s.clans.truth[id]!.feeling = 40;
    s.flags.push('clans-joined');
    s.resources.population = WIN_POPULATION;
    s.believed.population = WIN_POPULATION;
    s = reduce(s, { type: 'endSeason' });
    expect(s.status.kind).toBe('playing');
    expect(s.activeTriumph).toBe(TRIUMPH_GATHERING);
    expect(s.triumphs).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: TRIUMPH_GATHERING })]),
    );
  });

  it('acknowledgeTriumph clears activeTriumph and allows play to continue', () => {
    let s = newGame(1, { clanCount: 2 });
    const ids = Object.keys(s.clans.truth).sort();
    s.clans.met = [...ids];
    for (const id of ids) s.clans.truth[id]!.feeling = 40;
    s.flags.push('clans-joined');
    s.resources.population = WIN_POPULATION;
    s = reduce(s, { type: 'endSeason' });
    expect(s.activeTriumph).toBe(TRIUMPH_GATHERING);
    const afterAck = reduce(s, { type: 'acknowledgeTriumph' });
    expect(afterAck.activeTriumph).toBeNull();
    expect(afterAck.triumphs).toHaveLength(1);
    expect(afterAck.status.kind).toBe('playing');
  });

  it('acknowledgeTriumph returns unchanged state when no triumph is active', () => {
    const s = newGame(1);
    const same = reduce(s, { type: 'acknowledgeTriumph' });
    expect(same).toBe(s);
  });
});

describe('property: any seed, any bot', () => {
  it('keeps invariants every season across arbitrary seeds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 - 1 }), fc.boolean(), (seed, random) => {
        const bot = random ? randomBot : sensibleBot;
        let s = newGame(seed);
        checkInvariants(s);
        const { state } = playGame(s, bot, seed ^ 0x5bd1e995, 40);
        s = state;
        checkInvariants(s);
      }),
      { numRuns: 60 },
    );
  });
});

describe('second opinions', () => {
  const drawn = (seed: number) => {
    const s = newGame(seed);
    return s.pending.filter((p) => !p.candidates);
  };
  const all = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => {
    const s = newGame(seed);
    return s.pending.map((p) => ({ s, p }));
  });

  it('attaches 0-2 opinions to every drawn briefing', () => {
    for (const p of drawn(1)) {
      expect(Array.isArray(p.opinions)).toBe(true);
      expect(p.opinions?.length).toBeLessThanOrEqual(2);
    }
    expect(all.some(({ p }) => (p.opinions?.length ?? 0) > 0)).toBe(true);
  });

  it('is deterministic per seed, across replays and saves', () => {
    expect(JSON.stringify(newGame(7).pending)).toBe(JSON.stringify(newGame(7).pending));
    expect(hashState(newGame(7))).toBe(hashState(newGame(7)));
    const s = newGame(7);
    expect(JSON.parse(JSON.stringify(s)).pending).toEqual(s.pending);
  });

  it('never lets the presenter comment, and only living, known advisors speak', () => {
    for (const { s, p } of all) {
      const b = getBriefing(p.briefingId);
      const presenterId = s.characters.find((c) => c.alive && c.office === b.presenter)?.id;
      for (const op of p.opinions ?? []) {
        expect(op.advisorId).not.toBe(presenterId);
        expect(s.characters.find((c) => c.id === op.advisorId)?.alive).toBe(true);
        expect((p.options ?? b.options).some((o) => o.id === op.optionId)).toBe(true);
        expect(op.text.length).toBeGreaterThan(0);
      }
    }
  });

  it('agenda-driven advisors back options that tempt their motivator', () => {
    let seen = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = newGame(seed);
      for (const p of s.pending) {
        const b = getBriefing(p.briefingId);
        for (const op of p.opinions ?? []) {
          const c = s.characters.find((x) => x.id === op.advisorId);
          const opt = (p.options ?? b.options).find((o) => o.id === op.optionId);
          if (c && c.traits.ambition >= 60 && c.rivalId !== null) continue;
          if (c && opt?.tempts.includes(c.motivator) && c.traits.ambition >= 60) seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('rivals of the presenter argue against the presenter-natural best option', () => {
    let seen = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const s = newGame(seed);
      for (const p of s.pending) {
        const b = getBriefing(p.briefingId);
        const presenter = s.characters.find((c) => c.alive && c.office === b.presenter);
        for (const op of p.opinions ?? []) {
          const c = s.characters.find((x) => x.id === op.advisorId);
          if (c && presenter && c.rivalId === presenter.id) {
            seen++;
            expect(op.text).toContain(presenter.name);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
