import { describe, expect, it } from 'vitest';
import { type GameState, newGame, reduce } from '../../src/engine/index.ts';
import { parleyBriefingId } from '../../src/engine/parley.ts';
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

describe('nearest option on a clan matter (#236)', () => {
  function clanGame() {
    const s = newGame(7, { clanCount: 4 });
    const id = Object.keys(s.clans.truth).find((c) => c !== 'ash')!;
    s.pending = [{ briefingId: 'clan-marriage-offer', instanceId: 'bm', turn: s.turn, clanId: id }];
    const o: FreeOrder = {
      id: 'fo1',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: 'bm',
      ownCourse: true,
      instructions: 'Tell them no, but offer a hunting pact.',
    };
    return { s, o };
  }
  const v = (extra: Record<string, unknown>) => [
    { order_id: 'fo1', outcome: 'success', report: 'X: done.', ...extra },
  ];

  it('keeps a valid option id, drops an unknown one', () => {
    const { s, o } = clanGame();
    expect(parseJudgement(v({ nearest_option: 'refuse' }), [o], s)[0]!.nearestOptionId).toBe(
      'refuse',
    );
    expect(
      parseJudgement(v({ nearest_option: 'nope' }), [o], s)[0]!.nearestOptionId,
    ).toBeUndefined();
  });

  it('drops it on an order that is not an own-way clan matter', () => {
    const { s, o } = clanGame();
    const plain = { ...o, ownCourse: undefined, matterId: undefined };
    expect(
      parseJudgement(v({ nearest_option: 'refuse' }), [plain], s)[0]!.nearestOptionId,
    ).toBeUndefined();
    s.pending = [{ briefingId: s.pending[0]!.briefingId, instanceId: 'bm', turn: s.turn }];
    expect(
      parseJudgement(v({ nearest_option: 'refuse' }), [o], s)[0]!.nearestOptionId,
    ).toBeUndefined();
  });

  it('asks for it in the prompt, listing option ids', () => {
    const { s, o } = clanGame();
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 50 }]);
    expect(prompt).toContain('nearest_option');
    expect(prompt).toContain('refuse');
  });
});

describe('left on a parley own-way order (#262)', () => {
  function parleyGame() {
    const s = newGame(7, { clanCount: 4 });
    const id = Object.keys(s.clans.truth).find((c) => c !== 'ash')!;
    s.pending = [
      {
        briefingId: parleyBriefingId(id),
        instanceId: 'pm',
        turn: s.turn,
        clanId: id,
        parley: { clanId: id, cause: 'ordered' },
      } as unknown as GameState['pending'][number],
    ];
    const o: FreeOrder = {
      id: 'fo1',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: 'pm',
      ownCourse: true,
      instructions: 'Stand and walk out without a word.',
    };
    return { s, o };
  }
  const v = (extra: Record<string, unknown>) => [
    { order_id: 'fo1', outcome: 'success', report: 'X: done.', ...extra },
  ];

  it('carries left: true for a parley order and not otherwise', () => {
    const { s, o } = parleyGame();
    expect(parseJudgement(v({ left: true }), [o], s)[0]!.left).toBe(true);
    expect(parseJudgement(v({ left: 'yes' }), [o], s)[0]!.left).toBeUndefined();
    expect(parseJudgement(v({}), [o], s)[0]!.left).toBeUndefined();
  });

  it('drops it on an order that is not a parley', () => {
    const { s, o } = parleyGame();
    const plain = { ...o, ownCourse: undefined, matterId: undefined };
    expect(parseJudgement(v({ left: true }), [plain], s)[0]!.left).toBeUndefined();
  });

  it('asks for it in the prompt', () => {
    const { s, o } = parleyGame();
    expect(buildJudgePrompt(s, [{ order: o, fortune: 50 }])).toContain('"left"');
  });
});

describe('judge prompt with intent (#417)', () => {
  it('includes the chief why when given and omits it when absent', () => {
    const s = withThread();
    const withoutIntent = buildJudgePrompt(s, [{ order: order(s), fortune: 50 }]);
    expect(withoutIntent).not.toContain("The chief's why:");

    const withIntent = buildJudgePrompt(s, [
      { order: { ...order(s), intent: 'learn-more' }, fortune: 50 },
    ]);
    expect(withIntent).toContain("The chief's why: to learn more.");
    expect(withIntent).toContain('serve that why');
  });
});
