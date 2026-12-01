import { describe, expect, it } from 'vitest';
import {
  fireThreads,
  type GameState,
  newGame,
  PARLEY_CLAN_CAP,
  reduce,
} from '../../src/engine/index.ts';
import type { FreeOrder } from '../../src/llm/audience.ts';
import { buildJudgePrompt, parseJudgement, parseThreadActions } from '../../src/llm/judge.ts';

// The judge opens and moves threads (#179); reduce limits and clamps them.

const order = (s: GameState): FreeOrder => ({
  id: 'fo1',
  turn: s.turn,
  advisorId: s.characters[0]!.id,
  instructions: 'Send a spy to the Ash camp.',
});

function withThread(): GameState {
  return reduce(newGame(7), {
    type: 'openThread',
    title: 'The feast promised',
    stakes: 'The clans expect meat by midwinter.',
    size: 5,
    about: [],
  });
}

describe('judge and threads', () => {
  it('open_thread and thread_ticks parse to engine actions; unknown ids are dropped', () => {
    const s = withThread();
    const id = s.threads![0]!.id;
    const o = order(s);
    const acts = parseThreadActions(
      [
        {
          order_id: 'fo1',
          outcome: 'success',
          report: 'X: done.',
          open_thread: { title: 'A spy among the Ash', stakes: 'If caught, war.', size: 9 },
          thread_ticks: [
            { id, by: 5 },
            { id, by: 1 },
            { id: 'nope', by: 1 },
          ],
        },
        { order_id: 'unknown', open_thread: { title: 'x', stakes: 'y' } },
        {
          order_id: 'fo1',
          open_thread: { title: 'Debt', stakes: 'Owed.', about: ['ghost'], penalty: { food: -9 } },
        },
      ],
      [o],
      s,
    );
    expect(acts).toEqual([
      {
        type: 'openThread',
        title: 'A spy among the Ash',
        stakes: 'If caught, war.',
        size: 9,
        about: [o.advisorId],
      },
      { type: 'tickThread', id, by: 5 },
      {
        type: 'openThread',
        title: 'Debt',
        stakes: 'Owed.',
        size: 4,
        about: [o.advisorId],
        penalty: expect.objectContaining({ resources: expect.objectContaining({ food: -9 }) }),
      },
    ]);
    let t = s;
    for (const a of acts) t = reduce(t, a);
    expect(t.threads!.find((x) => x.id === id)!.clock.filled).toBe(2);
    expect(t.threads!.find((x) => x.title === 'A spy among the Ash')!.clock.size).toBe(6);
  });

  it('the prompt lists open threads with a closeness word, not the clock', () => {
    const s = withThread();
    const prompt = buildJudgePrompt(s, [{ order: order(s), fortune: 50 }]);
    expect(prompt).toContain('The feast promised');
    expect(prompt).toContain('(quiet)');
    expect(prompt).toContain('open_thread');
    expect(prompt).not.toMatch(/\$\{/);
  });

  it('an own-way order on a thread matter gets a thread block, not a briefing lookup', () => {
    let s = withThread();
    s = { ...s, threads: [{ ...s.threads![0]!, clock: { filled: 5, size: 5 } }] };
    s = reduce(s, { type: 'endSeason' });
    const p = s.pending.find((x) => x.threadId)!;
    const own: FreeOrder = { ...order(s), matterId: p.instanceId, ownCourse: true };
    expect(buildJudgePrompt(s, [{ order: own, fortune: 50 }])).toContain(
      'a lead that has come back',
    );
  });
});

describe('judge and parley (#238)', () => {
  const CLAN = 'heron';
  const other = 'kite';

  function parleyGame() {
    let s = newGame(7, { clanCount: 4 });
    for (const id of [CLAN, other])
      s.clans.truth[id] = { placeId: s.world.here, size: 10, feeling: 0, memories: [] };
    s.clans.met = [CLAN, other];
    s = reduce(s, { type: 'meetClan', clanId: CLAN });
    const p = s.pending.find((x) => x.parley)!;
    const o: FreeOrder = {
      id: 'fo9',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: p.instanceId,
      ownCourse: true,
      instructions: 'Offer them the river meat and ask for marriage.',
    };
    return { s, p, o };
  }

  const verdict = (extra: Record<string, unknown>) => [
    { order_id: 'fo9', outcome: 'success', report: 'X: it went.', ...extra },
  ];

  it('parses a clan memory for the parley clan and clamps it to the cap', () => {
    const { s, o } = parleyGame();
    const [a] = parseJudgement(verdict({ clan: { id: CLAN, kind: 'gift', weight: 99 } }), [o], s);
    expect(a!.clan).toEqual({ kind: 'gift', weight: PARLEY_CLAN_CAP });
    const [b] = parseJudgement(verdict({ clan: { kind: 'insult', weight: -99 } }), [o], s);
    expect(b!.clan).toEqual({ kind: 'insult', weight: -PARLEY_CLAN_CAP });
  });

  it('drops effects on another or unknown clan, bad kinds, and effects off a parley', () => {
    const { s, o } = parleyGame();
    expect(
      parseJudgement(verdict({ clan: { id: other, kind: 'gift', weight: 5 } }), [o], s)[0]!.clan,
    ).toBeUndefined();
    expect(
      parseJudgement(verdict({ clan: { id: 'ghosts', kind: 'gift', weight: 5 } }), [o], s)[0]!.clan,
    ).toBeUndefined();
    expect(
      parseJudgement(verdict({ clan: { kind: 'war', weight: 5 } }), [o], s)[0]!.clan,
    ).toBeUndefined();
    const plain = { ...o, matterId: undefined, ownCourse: undefined };
    expect(
      parseJudgement(verdict({ clan: { kind: 'gift', weight: 5 } }), [plain], s)[0]!.clan,
    ).toBeUndefined();
  });

  it('applies the capped clan effect only to the parley clan, through reduce', () => {
    const { s, o } = parleyGame();
    const [a] = parseJudgement(verdict({ clan: { kind: 'gift', weight: 99 } }), [o], s);
    const next = reduce(s, a!);
    expect(next.pending.some((p) => p.parley)).toBe(false);
    const t = next.clans.truth[CLAN]!;
    expect(t.memories.at(-1)).toMatchObject({ kind: 'gift', weight: PARLEY_CLAN_CAP });
    expect(t.feeling).toBe(PARLEY_CLAN_CAP);
    expect(next.clans.truth[other]!.memories).toEqual([]);
  });

  it('ignores a clan effect that arrives on an ordinary judged action', () => {
    const { s } = parleyGame();
    const next = reduce(s, {
      type: 'judged',
      characterId: s.characters[0]!.id,
      order: 'x',
      outcome: 'success',
      trueEffects: {},
      reportedEffects: {},
      report: 'X: done.',
      clan: { kind: 'gift', weight: 9 },
    });
    expect(next.clans.truth[CLAN]!.memories).toEqual([]);
  });

  it("opens a thread tagged to the parley clan, and ends only that clan's threads", () => {
    const { s, o } = parleyGame();
    const acts = parseThreadActions(
      verdict({ open_thread: { title: 'Their hostages', stakes: 'They may leave.', size: 5 } }),
      [o],
      s,
    );
    expect(acts[0]).toMatchObject({ type: 'openThread', clanId: CLAN });
    let t = reduce(s, acts[0]!);
    const tid = t.threads![0]!.id;
    expect(t.threads![0]!.clanId).toBe(CLAN);
    t.threads![0]!.clanId = other;
    const [end] = parseJudgement(verdict({ end_thread: tid }), [o], t);
    expect(end!.endThreadId).toBeUndefined();
    t.threads![0]!.clanId = CLAN;
    const [ok] = parseJudgement(verdict({ end_thread: tid }), [o], t);
    expect(ok!.endThreadId).toBe(tid);
    t = reduce(t, ok!);
    expect(t.threads![0]!.status).toBe('resolved');
  });

  it('the judge prompt shows the persona and the cap for a parley matter', () => {
    const { s, o } = parleyGame();
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 50 }]);
    expect(prompt).toContain('PARLEY');
    expect(prompt).toContain(`-${PARLEY_CLAN_CAP} to ${PARLEY_CLAN_CAP}`);
  });
});

function threadParleyState(cause: 'thread' | 'ordered' = 'thread') {
  let s = newGame(7, { clanCount: 4 });
  s.clans.truth.heron = { placeId: s.world.here, size: 10, feeling: 0, memories: [] };
  s.clans.met = ['heron'];
  s.pending = [];
  if (cause === 'ordered') {
    s = reduce(s, { type: 'meetClan', clanId: 'heron' });
    return { s, p: s.pending.find((x) => x.parley)! };
  }
  s = reduce(s, {
    type: 'openThread',
    title: 'Hostages at their fire',
    stakes: 'They will harm the hostage',
    size: 4,
    about: [s.characters[0]!.id],
    clanId: 'heron',
  });
  s.threads![0]!.clock.filled = s.threads![0]!.clock.size;
  fireThreads(s);
  return { s, p: s.pending.find((x) => x.parley)! };
}

describe('judge prompt for a thread-caused parley', () => {
  it('carries the thread title and stakes', () => {
    const { s, p } = threadParleyState();
    const o: FreeOrder = {
      id: 'fo7',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: p.instanceId,
      ownCourse: true,
      instructions: 'Free the hostage and give meat.',
    };
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 40 }]);
    expect(prompt).toContain('Hostages at their fire');
    expect(prompt).toContain('They will harm the hostage');
  });
});
