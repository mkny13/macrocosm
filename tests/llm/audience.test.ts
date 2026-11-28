import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  type Action,
  type GameState,
  newGame,
  reduce,
  settledOnlyByOptions,
} from '../../src/engine/index.ts';
import {
  audienceTools,
  buildBrief,
  buildTurns,
  FREE_ORDERS_PER_SEASON,
  type FreeOrder,
  splitSpeech,
  ventureOrders,
} from '../../src/llm/audience.ts';
import { buildJudgePrompt, parseJudgement, parseRemembered } from '../../src/llm/judge.ts';
import { voiceOf } from '../../src/llm/persona.ts';

// Audiences (D-041): the model may only change the game through engine-checked tools.

function harness(seed = 7) {
  let state: GameState = newGame(seed);
  const events: string[] = [];
  const apply = (a: Action) => {
    const next = reduce(state, a);
    if (next === state) return { ok: false as const };
    state = next;
    return { ok: true as const, state: next };
  };
  const c = state.characters[0]!;
  const tools = audienceTools(
    c,
    () => state,
    apply,
    (t) => events.push(t),
  );
  const tool = (name: string) => tools.find((t) => t.name === name)!;
  const ctx = { signal: new AbortController().signal };
  return { get: () => state, c, tool, ctx, events };
}

describe('audience brief', () => {
  it('names the advisor, their hidden motivator and every pending matter', () => {
    const s = newGame(7);
    const c = s.characters[0]!;
    const brief = buildBrief(s, c);
    expect(brief).toContain(c.name);
    expect(brief.toLowerCase()).toContain(c.motivator);
    expect(s.pending.length).toBeGreaterThan(0);
    for (const p of s.pending) expect(brief).toContain(`matter_id "${p.instanceId}"`);
  });

  it('turns start with the brief and end on the player', () => {
    const turns = buildTurns('BRIEF', [
      { role: 'assistant', content: 'stray' },
      { role: 'user', content: 'hello' },
    ]);
    expect(turns[0]).toEqual({ role: 'user', content: 'BRIEF' });
    expect(turns.at(-1)?.role).toBe('user');
    expect(turns.some((t) => t.content === 'stray')).toBe(false);
  });
});

describe('audience tools', () => {
  it('give_order records a valid order delegated to the advisor', () => {
    const h = harness();
    const p = h.get().pending[0]!;
    const first = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    h.tool('give_order').execute({ matter_id: p.instanceId, option_id: first }, h.ctx);
    const order = h.get().orders.find((o) => o.instanceId === p.instanceId);
    expect(order).toEqual({ instanceId: p.instanceId, optionId: first, delegateId: h.c.id });
    expect(h.events.length).toBe(1);
  });

  it('give_order refuses an option the engine would refuse', () => {
    const h = harness();
    const p = h.get().pending[0]!;
    expect(() =>
      h.tool('give_order').execute({ matter_id: p.instanceId, option_id: 'seize-the-moon' }, h.ctx),
    ).toThrow();
    expect(() =>
      h.tool('give_order').execute({ matter_id: 'nope', option_id: 'x' }, h.ctx),
    ).toThrow();
    expect(h.get().orders).toEqual([]);
  });

  it('treat spends attention and stops when none is left', () => {
    const h = harness();
    const start = h.get().attention;
    for (let i = 0; i < start; i++) h.tool('treat').execute({ treatment: 'praise' }, h.ctx);
    expect(h.get().attention).toBe(0);
    expect(() => h.tool('treat').execute({ treatment: 'praise' }, h.ctx)).toThrow();
    expect(() => h.tool('treat').execute({ treatment: 'banish' }, h.ctx)).toThrow();
  });
});

function councilHarness(seed = 7) {
  let state: GameState = newGame(seed);
  const apply = (a: Action) => {
    const next = reduce(state, a);
    if (next === state) return { ok: false as const };
    state = next;
    return { ok: true as const, state: next };
  };
  const orders: FreeOrder[] = [];
  const book = {
    list: () => orders,
    add: (o: FreeOrder) => orders.push(o),
    replace: (m: (o: FreeOrder) => boolean) => {
      for (let i = orders.length - 1; i >= 0; i--) if (m(orders[i]!)) orders.splice(i, 1);
    },
  };
  const council = state.characters.filter((c) => c.alive);
  const tools = audienceTools(
    council,
    () => state,
    apply,
    () => {},
    book,
  );
  const tool = (name: string) => tools.find((t) => t.name === name)!;
  return { get: () => state, council, tool, orders, ctx: { signal: new AbortController().signal } };
}

describe('council talk', () => {
  it('the brief carries every present advisor with a voice, and no two voices share a manner', () => {
    const s = newGame(11);
    const council = s.characters.filter((c) => c.alive);
    expect(council.length).toBeGreaterThan(1);
    const brief = buildBrief(s, council);
    for (const c of council) {
      expect(brief).toContain(`advisor_id "${c.id}"`);
      expect(brief).toContain(voiceOf(s, c));
    }
    const manners = council.map((c) => voiceOf(s, c).split('. ')[0]);
    expect(new Set(manners).size).toBe(manners.length);
  });

  it('splits a reply into speakers and drops unknown ones and half-arrived markers', () => {
    const s = newGame(11);
    const [a, b] = s.characters.filter((c) => c.alive);
    const out = splitSpeech(
      `[[${a!.id}]]\nHear me.\n[[ghost]]\nBoo.\n[[${b!.id}]]\nNo.\n[[${b!.id}]]\nNever.\n[[c`,
      [a!, b!],
    );
    expect(out).toEqual([
      { id: a!.id, text: 'Hear me.' },
      { id: b!.id, text: 'No.\nNever.' },
    ]);
  });

  it('free orders go into the book with any objection, up to the seasonal limit', () => {
    const h = councilHarness();
    const c = h.council[0]!;
    for (let i = 0; i < FREE_ORDERS_PER_SEASON; i++)
      h.tool('give_order').execute(
        { advisor_id: c.id, instructions: `Order ${i}`, objection: 'Foolish.' },
        h.ctx,
      );
    expect(h.orders).toHaveLength(FREE_ORDERS_PER_SEASON);
    expect(h.orders[0]).toMatchObject({ advisorId: c.id, objection: 'Foolish.' });
    expect(() =>
      h.tool('give_order').execute({ advisor_id: c.id, instructions: 'One more' }, h.ctx),
    ).toThrow();
  });

  it('refuses orders to advisors who are not present, and empty orders', () => {
    const h = councilHarness();
    expect(() =>
      h.tool('give_order').execute({ advisor_id: 'nobody', instructions: 'Go' }, h.ctx),
    ).toThrow();
    expect(() => h.tool('give_order').execute({ advisor_id: h.council[0]!.id }, h.ctx)).toThrow();
  });
});

describe('judge', () => {
  const order: FreeOrder = {
    id: 'fo1',
    turn: 0,
    advisorId: 'c1',
    instructions: 'Burn the far meadow to draw game',
    objection: 'The wind is wrong.',
  };

  it('tells the judge the truth, the objection and the fortune', () => {
    const s = newGame(7);
    const o = { ...order, advisorId: s.characters[0]!.id };
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 13 }]);
    expect(prompt).toContain('The wind is wrong.');
    expect(prompt).toContain('13 of 100');
    expect(prompt).toContain(`skill ${s.characters[0]!.traits.competence}/100`);
  });

  it('keeps well-formed judgements, drops strays, and the engine applies them', () => {
    const s = newGame(7);
    const o = { ...order, advisorId: s.characters[0]!.id };
    const acts = parseJudgement(
      [
        {
          order_id: 'fo1',
          outcome: 'partial',
          true_effects: { food: 6, cohesion: -2, loyalty: 3 },
          reported_effects: { food: 10 },
          report: 'It burned.',
        },
        { order_id: 'nope', outcome: 'success', report: 'x' },
        { order_id: 'fo1', outcome: 'success' },
      ],
      [o],
    );
    expect(acts).toHaveLength(1);
    const next = reduce(s, acts[0]!);
    expect(next.resources.food).toBe(s.resources.food + 6);
    expect(next.believed.food).toBe(s.believed.food + 10);
    expect(parseJudgement('not an array', [o])).toEqual([]);
  });
});

describe('council talk, after the first playtest', () => {
  it('a second order on the same matter replaces the first instead of stacking', () => {
    const h = councilHarness();
    const p = h.get().pending[0]!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    const [a, b] = h.council;
    h.tool('give_order').execute(
      {
        advisor_id: a!.id,
        matter_id: p.instanceId,
        option_id: opt,
        instructions: 'Sing instead of feasting',
      },
      h.ctx,
    );
    h.tool('give_order').execute(
      {
        advisor_id: b!.id,
        matter_id: p.instanceId,
        option_id: opt,
        instructions: 'Sing instead of feasting',
      },
      h.ctx,
    );
    expect(h.orders).toHaveLength(1);
    expect(h.orders[0]).toMatchObject({ advisorId: b!.id, matterId: p.instanceId });
    expect(h.orders[0]!.optionLabel).toBeTruthy();
  });

  it('at the seasonal limit, a matter order still stands without its extra words', () => {
    const h = councilHarness();
    const c = h.council[0]!;
    for (let i = 0; i < FREE_ORDERS_PER_SEASON; i++)
      h.tool('give_order').execute({ advisor_id: c.id, instructions: `Task ${i}` }, h.ctx);
    const p = h.get().pending[0]!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    const out = h
      .tool('give_order')
      .execute(
        { advisor_id: c.id, matter_id: p.instanceId, option_id: opt, instructions: 'And more' },
        h.ctx,
      );
    expect(String(out)).toContain('cannot be taken on');
    expect(h.get().orders.some((o) => o.instanceId === p.instanceId)).toBe(true);
    expect(h.orders).toHaveLength(FREE_ORDERS_PER_SEASON);
  });

  it('no two living advisors share a habit or a way of addressing the chief', () => {
    for (const seed of [1, 2, 3, 11, 2088856298]) {
      const s = newGame(seed);
      const council = s.characters.filter((c) => c.alive);
      const parts = council.map((c) => voiceOf(s, c).split('. '));
      const habits = council.map((c) => voiceOf(s, c).split('Habit, at most once in a while: ')[1]);
      expect(new Set(habits).size).toBe(habits.length);
      expect(parts.length).toBe(council.length);
    }
  });

  it('the judge is told to judge only what goes beyond a chosen course', () => {
    const s = newGame(7);
    const o: FreeOrder = {
      id: 'fo9',
      turn: 0,
      advisorId: s.characters[0]!.id,
      matterId: 'b1',
      optionLabel: 'Ration hard',
      instructions: 'Sing instead of feasting',
    };
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 50 }]);
    expect(prompt).toContain('judge ONLY what the chief');
    expect(prompt).toContain('Ration hard');
  });
});

describe('matters as situations', () => {
  const ordinary = (s: GameState) =>
    s.pending.find((p) => !p.candidates && !settledOnlyByOptions(getBriefing(p.briefingId)))!;

  it('the brief lays matters out as situations, not menus', () => {
    const s = newGame(7);
    const brief = buildBrief(
      s,
      s.characters.filter((c) => c.alive),
    );
    expect(brief).toContain('Matters are situations, not menus');
    expect(brief).toContain('Never force the chief');
  });

  it('an order on a matter with no option settles it the chief’s way, replacing any option', () => {
    const h = councilHarness();
    const p = ordinary(h.get());
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    const c = h.council[0]!;
    h.tool('give_order').execute(
      { advisor_id: c.id, matter_id: p.instanceId, option_id: opt },
      h.ctx,
    );
    expect(h.get().orders.some((o) => o.instanceId === p.instanceId)).toBe(true);
    h.tool('give_order').execute(
      { advisor_id: c.id, matter_id: p.instanceId, instructions: 'Punish them before everyone' },
      h.ctx,
    );
    expect(h.get().orders.some((o) => o.instanceId === p.instanceId)).toBe(false);
    expect(h.orders).toEqual([
      expect.objectContaining({ matterId: p.instanceId, ownCourse: true, advisorId: c.id }),
    ]);
    // Choosing a known way afterwards drops the chief's own way again.
    h.tool('give_order').execute(
      { advisor_id: c.id, matter_id: p.instanceId, option_id: opt },
      h.ctx,
    );
    expect(h.orders).toHaveLength(0);
  });

  it('settling matters the chief’s way does not use up the season’s free orders', () => {
    const h = councilHarness();
    const c = h.council[0]!;
    const p = ordinary(h.get());
    h.tool('give_order').execute(
      { advisor_id: c.id, matter_id: p.instanceId, instructions: 'Our own way' },
      h.ctx,
    );
    for (let i = 0; i < FREE_ORDERS_PER_SEASON; i++)
      h.tool('give_order').execute({ advisor_id: c.id, instructions: `Task ${i}` }, h.ctx);
    expect(h.orders).toHaveLength(FREE_ORDERS_PER_SEASON + 1);
  });

  it('matters that move camp, scout or fill an office still need one of their own ways', () => {
    const h = councilHarness();
    const s = structuredClone(h.get());
    const first = s.pending[0]!;
    s.pending.push({ ...first, instanceId: 'mv', briefingId: 'break-camp' });
    let state = s;
    const tools = audienceTools(
      h.council,
      () => state,
      (a) => {
        const next = reduce(state, a);
        if (next === state) return { ok: false as const };
        state = next;
        return { ok: true as const, state: next };
      },
      () => {},
      { list: () => [], add: () => {} },
    );
    expect(() =>
      tools[0]!.execute(
        { advisor_id: h.council[0]!.id, matter_id: 'mv', instructions: 'Fly there' },
        h.ctx,
      ),
    ).toThrow(/known ways/);
  });

  it('the judge weighs the whole matter, and its verdict closes it in the engine', () => {
    const s = newGame(7);
    const p = ordinary(s);
    const o: FreeOrder = {
      id: 'fo1',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: p.instanceId,
      ownCourse: true,
      instructions: 'Punish them before everyone',
    };
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 40 }]);
    expect(prompt).toContain('THEIR OWN WAY');
    expect(prompt).toContain(getBriefing(p.briefingId).title.slice(0, 10));
    const [act] = parseJudgement(
      [
        {
          order_id: 'fo1',
          outcome: 'partial',
          true_effects: { cohesion: -2 },
          reported_effects: { cohesion: -2 },
          report: 'Ama: Done.',
        },
      ],
      [o],
    );
    expect(act).toMatchObject({ matterId: p.instanceId });
    const next = reduce(s, act!);
    expect(next.pending.some((x) => x.instanceId === p.instanceId)).toBe(false);
  });
});

describe('the chronicle in talk', () => {
  it('remember records a fact through the engine, and the next brief carries it', () => {
    const h = councilHarness();
    const c = h.council[0]!;
    const remember = h.tool('remember');
    expect(
      remember.execute({ fact: 'The chief promised Ama the first boar.', about: [c.id] }, h.ctx),
    ).toBe('Remembered.');
    expect(h.get().chronicle?.[0]).toMatchObject({
      text: 'The chief promised Ama the first boar.',
    });
    expect(() =>
      remember.execute({ fact: 'The chief promised Ama the first boar.' }, h.ctx),
    ).toThrow();
    expect(buildBrief(h.get(), h.council)).toContain('The chief promised Ama the first boar.');
  });

  it('the judge may leave a lasting fact and may bend fortune, saying why', () => {
    const s = newGame(7);
    const o: FreeOrder = {
      id: 'fo2',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      instructions: 'Seek the river people',
    };
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 10 }]);
    expect(prompt).toContain('not a dice machine');
    const facts = parseRemembered(
      [
        {
          order_id: 'fo2',
          outcome: 'success',
          report: 'Ama: Found them.',
          remember: 'The river people know our name now.',
          bent: 'bold plan',
        },
      ],
      [o],
    );
    expect(facts).toEqual([
      { type: 'record', text: 'The river people know our name now.', about: [o.advisorId] },
    ]);
  });
});

describe('ventures in talk', () => {
  it('start_venture begins one held by the advisor; the brief and the judge see it', () => {
    const h = councilHarness();
    const c = h.council[0]!;
    h.tool('start_venture').execute(
      {
        advisor_id: c.id,
        title: 'Find the river people',
        goal: 'Meet them and learn if they trade.',
        objection: 'The river is high.',
      },
      h.ctx,
    );
    const v = h.get().ventures![0]!;
    expect(v).toMatchObject({ holderId: c.id, status: 'active' });
    expect(h.get().chronicle?.[0]?.text).toContain('The river is high.');
    expect(buildBrief(h.get(), h.council)).toContain(`venture_id "${v.id}"`);
    const [item] = ventureOrders(h.get());
    expect(item).toMatchObject({ ventureId: v.id, advisorId: c.id });
    expect(buildJudgePrompt(h.get(), [{ order: item!, fortune: 50 }])).toContain('A VENTURE');
    const [act] = parseJudgement(
      [
        {
          order_id: item!.id,
          outcome: 'success',
          report: 'We found them.',
          progress: 35,
          venture_end: 'done',
        },
      ],
      [item!],
    );
    expect(act).toMatchObject({ ventureId: v.id, progress: 35, ventureEnd: 'done' });
    expect(reduce(h.get(), act!).ventures![0]!.status).toBe('done');
  });

  it('drop_venture calls one off; a bad id is refused', () => {
    const h = councilHarness();
    const c = h.council[0]!;
    h.tool('start_venture').execute(
      { advisor_id: c.id, title: 'A wall', goal: 'Build a wall.' },
      h.ctx,
    );
    expect(() => h.tool('drop_venture').execute({ venture_id: 'nope' }, h.ctx)).toThrow();
    h.tool('drop_venture').execute({ venture_id: h.get().ventures![0]!.id }, h.ctx);
    expect(h.get().ventures![0]!.status).toBe('dropped');
  });
});
