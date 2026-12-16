import { describe, expect, it } from 'vitest';
import {
  type GameState,
  judgedRoll,
  newGame,
  PLAUSIBILITY,
  reduce,
  tierFor,
} from '../../src/engine/index.ts';
import { parleyBriefingId } from '../../src/engine/parley.ts';
import type { FreeOrder } from '../../src/llm/audience.ts';
import {
  buildJudgePrompt,
  parseJudgement,
  parseRemembered,
  parseThreadActions,
} from '../../src/llm/judge.ts';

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

describe('two-step rating + branches judgement (#415)', () => {
  function findOrderIdForTier(s: GameState, rating: (typeof PLAUSIBILITY)[number], want: string) {
    for (let i = 0; i < 500; i++) {
      const id = `ord-${i}`;
      if (tierFor(rating, judgedRoll(s, id)) === want) return id;
    }
    throw new Error(`No order id found for ${rating} -> ${want}`);
  }

  const branches = () => ({
    success: {
      true_effects: { food: 6 },
      reported_effects: { food: 6 },
      report: 'A: Clean triumph.',
      remember: 'Found the rich valley.',
    },
    partial: {
      true_effects: { food: 3, cohesion: -1 },
      reported_effects: { food: 3, cohesion: -1 },
      report: 'A: It worked, at a cost.',
      remember: 'Paid dearly for the valley.',
    },
    failure: {
      true_effects: { food: -2 },
      reported_effects: { food: -2 },
      report: 'A: We came back empty.',
      remember: 'Lost a pack on the ridge.',
    },
  });

  it('prompt asks for plausibility rating and three branches without a fortune roll', () => {
    const s = newGame(7);
    const o = order(s);
    const prompt = buildJudgePrompt(s, [o]);
    for (const r of PLAUSIBILITY) expect(prompt).toContain(r);
    expect(prompt).toContain('"success"');
    expect(prompt).toContain('"partial"');
    expect(prompt).toContain('"failure"');
    expect(prompt).toContain('"fated"');
    expect(prompt).not.toContain('Fortune roll:');
  });

  it('picks the branch matching tierFor(rating, judgedRoll(state, order.id))', () => {
    const s = newGame(7);
    const failId = findOrderIdForTier(s, 'normal', 'failure');
    const partId = findOrderIdForTier(s, 'normal', 'partial');
    const succId = findOrderIdForTier(s, 'normal', 'success');
    const orders: FreeOrder[] = [
      { ...order(s), id: failId },
      { ...order(s), id: partId },
      { ...order(s), id: succId },
    ];
    const raw = orders.map((o) => ({
      order_id: o.id,
      rating: 'normal',
      why: 'fair odds',
      ...branches(),
    }));
    const acts = parseJudgement(raw, orders, s);
    expect(acts.map((a) => a.outcome)).toEqual(['failure', 'partial', 'success']);
    expect(acts.map((a) => a.report)).toEqual([
      'A: We came back empty.',
      'A: It worked, at a cost.',
      'A: Clean triumph.',
    ]);
    const remembered = parseRemembered(raw, orders, s);
    expect(remembered.map((a) => (a as { text: string }).text)).toEqual([
      'Lost a pack on the ridge.',
      'Paid dearly for the valley.',
      'Found the rich valley.',
    ]);
  });

  it('treats missing or unknown rating as normal', () => {
    const s = newGame(7);
    const id = findOrderIdForTier(s, 'normal', 'partial');
    const o: FreeOrder = { ...order(s), id };
    const [missing] = parseJudgement([{ order_id: id, ...branches() }], [o], s);
    const [unknown] = parseJudgement([{ order_id: id, rating: 'bogus', ...branches() }], [o], s);
    expect(missing!.outcome).toBe('partial');
    expect(unknown!.outcome).toBe('partial');
  });

  it('falls back to nearest written branch (failure -> partial -> success) and drops if none parse', () => {
    const s = newGame(7);
    const failId = findOrderIdForTier(s, 'normal', 'failure');
    const partId = findOrderIdForTier(s, 'normal', 'partial');
    const succId = findOrderIdForTier(s, 'normal', 'success');

    // Missing failure falls back to partial over success.
    const [f1] = parseJudgement(
      [
        {
          order_id: failId,
          rating: 'normal',
          partial: branches().partial,
          success: branches().success,
        },
      ],
      [{ ...order(s), id: failId }],
      s,
    );
    expect(f1!.report).toBe('A: It worked, at a cost.');

    // Missing partial falls back to failure before success.
    const [p1] = parseJudgement(
      [
        {
          order_id: partId,
          rating: 'normal',
          failure: branches().failure,
          success: branches().success,
        },
      ],
      [{ ...order(s), id: partId }],
      s,
    );
    expect(p1!.report).toBe('A: We came back empty.');

    // Missing success falls back to partial before failure.
    const [s1] = parseJudgement(
      [
        {
          order_id: succId,
          rating: 'normal',
          partial: branches().partial,
          failure: branches().failure,
        },
      ],
      [{ ...order(s), id: succId }],
      s,
    );
    expect(s1!.report).toBe('A: It worked, at a cost.');

    // If no branch has a valid report, the order is dropped.
    expect(
      parseJudgement(
        [{ order_id: succId, rating: 'normal', success: { report: '' }, partial: {} }],
        [{ ...order(s), id: succId }],
        s,
      ),
    ).toEqual([]);
  });

  it('fated moves the tier by at most one step and logs why in bent', () => {
    const s = newGame(7);
    const failId = findOrderIdForTier(s, 'normal', 'failure');
    const succId = findOrderIdForTier(s, 'normal', 'success');

    const [up] = parseJudgement(
      [
        {
          order_id: failId,
          rating: 'normal',
          fated: { shift: 2, why: 'a long-laid plan paid off' },
          ...branches(),
        },
      ],
      [{ ...order(s), id: failId }],
      s,
    );
    expect(up!.outcome).toBe('partial');
    expect(up!.bent).toBe('a long-laid plan paid off');

    const [down] = parseJudgement(
      [
        {
          order_id: succId,
          rating: 'normal',
          fated: { shift: -3, why: 'an ambush in the pass' },
          ...branches(),
        },
      ],
      [{ ...order(s), id: succId }],
      s,
    );
    expect(down!.outcome).toBe('partial');
    expect(down!.bent).toBe('an ambush in the pass');
  });

  it('parseThreadActions reads open_thread and thread_ticks only from the chosen branch', () => {
    const s = withThread();
    const tid = s.threads![0]!.id;
    const succId = findOrderIdForTier(s, 'normal', 'success');
    const o: FreeOrder = { ...order(s), id: succId };
    const acts = parseThreadActions(
      [
        {
          order_id: succId,
          rating: 'normal',
          success: {
            report: 'A: Done.',
            open_thread: { title: 'Success tail', stakes: 'Good.' },
          },
          failure: {
            report: 'A: Failed.',
            open_thread: { title: 'Failure tail', stakes: 'Bad.' },
            thread_ticks: [{ id: tid, by: 2 }],
          },
        },
      ],
      [o],
      s,
    );
    expect(acts).toEqual([expect.objectContaining({ type: 'openThread', title: 'Success tail' })]);
  });
});
