import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  type Action,
  type GameState,
  generateScoutOptions,
  newGame,
  openSettlingMatter,
  reduce,
  SETTLING_BRIEFING_ID,
  settledOnlyByOptions,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import {
  audienceTools,
  avoidList,
  buildBrief,
  buildTurns,
  FREE_ORDERS_PER_SEASON,
  type FreeOrder,
  type FreeOrderBook,
  splitSpeech,
  talk,
  ventureOrders,
} from '../../src/llm/audience.ts';
import { buildComposePrompt } from '../../src/llm/composeMatter.ts';
import { buildJudgePrompt, parseJudgement, parseRemembered } from '../../src/llm/judge.ts';
import { habitAllowed, habitPhrases, MANNERS, mannerOf, voiceOf } from '../../src/llm/persona.ts';
import type { Sample, SampleOptions } from '../../src/llm/sample.ts';
import { buildThreadMatterPrompt } from '../../src/llm/threadMatter.ts';
import { sensibleBot } from '../../src/sim/bots.ts';

// Audiences (D-044): the model may only change the game through engine-checked tools.

function harness(seed = 7, who?: (s: GameState) => ReturnType<typeof newGame>['characters'][0]) {
  let state: GameState = newGame(seed);
  const events: string[] = [];
  const apply = (a: Action) => {
    const next = reduce(state, a);
    if (next === state) return { ok: false as const };
    state = next;
    return { ok: true as const, state: next };
  };
  const c = who ? who(state) : state.characters[0]!;
  const tools = audienceTools(
    c,
    () => state,
    apply,
    (t) => events.push(t),
  );
  const tool = (name: string) => tools.find((t) => t.name === name)!;
  const ctx = { signal: new AbortController().signal };
  return { get: () => state, c, tool, ctx, events, apply };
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

  it('carries true and believed stores, and a hidden plot', () => {
    const s = newGame(7);
    s.characters[0]!.plotting = 2;
    const brief = buildBrief(s, s.characters[0]!);
    expect(brief).toContain(`Food ${s.resources.food}`);
    expect(brief).toContain(`food ${s.believed.food}`);
    expect(brief).toContain('SECRET: quietly gathering support');
  });

  it('carries every present advisor with a distinct voice', () => {
    const s = newGame(11);
    const council = s.characters.filter((c) => c.alive);
    const brief = buildBrief(s, council);
    for (const c of council) {
      expect(brief).toContain(`advisor_id "${c.id}"`);
      expect(brief).toContain(voiceOf(s, c));
    }
    const manners = council.map((c) => voiceOf(s, c).split('. ')[0]);
    expect(new Set(manners).size).toBe(manners.length);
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

  it('buildTurns with keep = 0 returns only the brief, not the entire transcript', () => {
    const said = [
      { role: 'user' as const, content: 'hi' },
      { role: 'assistant' as const, content: 'hello' },
    ];
    expect(buildTurns('BRIEF', said, 0)).toEqual([{ role: 'user', content: 'BRIEF' }]);
    expect(buildTurns('BRIEF', said, -1)).toEqual([{ role: 'user', content: 'BRIEF' }]);
  });
});

describe('audience tools', () => {
  it('exposes exactly the engine-checked tools', () => {
    const h = harness();
    const s = h.get();
    const names = audienceTools(
      s.characters[0]!,
      () => s,
      () => ({ ok: false }),
      () => {},
    ).map((t) => t.name);
    expect(names.sort()).toEqual([
      'drop_venture',
      'give_order',
      'inspect',
      'open_thread',
      'recall',
      'remember',
      'start_venture',
      'treat',
    ]);
  });

  it('give_order records a valid order delegated to the advisor', () => {
    const h = harness();
    const p = h.get().pending.find((x) => !x.candidates)!;
    const first = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    h.tool('give_order').execute({ matter_id: p.instanceId, option_id: first }, h.ctx);
    const order = h.get().orders.find((o) => o.instanceId === p.instanceId);
    expect(order).toEqual({ instanceId: p.instanceId, optionId: first, delegateId: h.c.id });
    expect(h.events.length).toBe(1);
  });

  it('give_order refuses an invalid option or matter and leaves state unchanged', () => {
    const h = harness();
    const before = h.get();
    const p = before.pending[0]!;
    expect(() =>
      h.tool('give_order').execute({ matter_id: p.instanceId, option_id: 'seize-the-moon' }, h.ctx),
    ).toThrow();
    expect(() =>
      h.tool('give_order').execute({ matter_id: 'nope', option_id: 'x' }, h.ctx),
    ).toThrow();
    expect(h.get()).toBe(before);
  });

  it('give_order refuses a dead advisor', () => {
    const h = harness();
    const s = h.get();
    const p = s.pending.find((x) => !x.candidates)!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    let live: GameState = structuredClone(s);
    live.characters.find((c) => c.id === h.c.id)!.alive = false;
    const dead = audienceTools(
      h.c,
      () => live,
      (a) => {
        const n = reduce(live, a);
        if (n === live) return { ok: false as const };
        live = n;
        return { ok: true as const, state: n };
      },
      () => {},
    ).find((t) => t.name === 'give_order')!;
    expect(() => dead.execute({ matter_id: p.instanceId, option_id: opt }, h.ctx)).toThrow();
    expect(live.orders).toEqual([]);
  });

  it('treat spends attention and refuses at zero', () => {
    const h = harness();
    const start = h.get().attention;
    for (let i = 0; i < start; i++) h.tool('treat').execute({ treatment: 'praise' }, h.ctx);
    expect(h.get().attention).toBe(0);
    const spent = h.get();
    expect(() => h.tool('treat').execute({ treatment: 'praise' }, h.ctx)).toThrow();
    expect(() => h.tool('treat').execute({ treatment: 'banish' }, h.ctx)).toThrow();
    expect(h.get()).toBe(spent);
  });
});

describe('splitSpeech', () => {
  it('splits a council reply by [[id]] markers and drops unknown ids', () => {
    const s = newGame(11);
    const [a, b] = s.characters.filter((c) => c.alive);
    const text = `[[${a!.id}]]\nHear me.\n[[${b!.id}]]\nNo.\n[[ghost]]\nBoo.\n[[${a!.id}]]\nStill.`;
    expect(splitSpeech(text, [a!, b!])).toEqual([
      { id: a!.id, text: 'Hear me.' },
      { id: b!.id, text: 'No.' },
      { id: a!.id, text: 'Still.' },
    ]);
  });

  it('hides a marker still arriving mid-stream', () => {
    const s = newGame(11);
    const [a] = s.characters.filter((c) => c.alive);
    expect(splitSpeech(`[[${a!.id}]]\nHello [[c`, [a!])).toEqual([{ id: a!.id, text: 'Hello' }]);
  });
});

describe('talk round-trip', () => {
  it('a stub sample gives an order by talk; the transcript is not in GameState', async () => {
    const h = harness();
    const p = h.get().pending.find((x) => !x.candidates)!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    const seen: string[] = [];
    const stub = (async (input: unknown, opts?: SampleOptions) => {
      seen.push(JSON.stringify(input));
      const give = opts!.tools!.find((t) => t.name === 'give_order')!;
      await give.execute(
        { advisor_id: h.c.id, matter_id: p.instanceId, option_id: opt },
        { signal: new AbortController().signal },
      );
      return { text: `[[${h.c.id}]]\nIt will be done, Chief.`, truncated: false };
    }) as unknown as Sample;

    const res = await talk({
      sample: stub,
      present: [h.c],
      getState: h.get,
      apply: h.apply,
      said: [{ role: 'user', content: '(To everyone) Handle it.' }],
    });
    expect(res.speeches).toEqual([{ id: h.c.id, text: 'It will be done, Chief.' }]);
    expect(res.events.length).toBe(1);
    expect(h.get().orders).toHaveLength(1);
    expect(seen[0]).toContain('matter_id');
    expect(JSON.stringify(h.get())).not.toContain('It will be done');
  });
});

describe('talk style (#165)', () => {
  const lines = (id: string, texts: string[]) =>
    texts.map((t) => ({ role: 'assistant' as const, content: `[[${id}]]\n${t}` }));

  it('a one-advisor brief says only that advisor speaks and carries the style rules', () => {
    const s = newGame(7);
    const brief = buildBrief(s, s.characters[0]!);
    expect(brief).toContain('Only this advisor speaks.');
    expect(brief).toContain('direct answer first');
    expect(brief).toContain('Say only what the advisor would know');
    expect(brief).not.toContain('Two to five sentences');
  });

  it('a council brief limits cut-ins', () => {
    const s = newGame(11);
    const brief = buildBrief(
      s,
      s.characters.filter((c) => c.alive),
    );
    expect(brief).toContain('at most one may cut in');
    expect(brief).toContain('one or two voices');
  });

  it('shows the habit only when the ration allows, about one turn in five', () => {
    const s = newGame(7);
    const c = s.characters[0]!;
    let allowed = 0;
    let withHabit = 0;
    const N = 100;
    for (let n = 0; n < N; n++) {
      const said = lines(
        c.id,
        Array.from({ length: n }, (_, i) => `line ${i}`),
      );
      const brief = buildBrief(s, c, said);
      const on = brief.includes('You may use your habit this turn');
      if (habitAllowed(s, c, n)) allowed++;
      if (on) withHabit++;
      if (!habitAllowed(s, c, n)) expect(on).toBe(false);
      expect(brief).toContain(on ? 'You may use your habit' : 'No habit or catchphrase this turn');
    }
    expect(allowed).toBeGreaterThan(5);
    expect(allowed).toBeLessThan(40);
    expect(withHabit).toBeLessThanOrEqual(allowed);
  });

  it('gives each advisor a talkativeness, and two in one council can differ', () => {
    const s = newGame(11);
    const council = s.characters.filter((c) => c.alive);
    const tags = council.map((c) => /Talkativeness: (\w+)/.exec(voiceOf(s, c))?.[1]);
    expect(tags.every(Boolean)).toBe(true);
    expect(new Set(tags).size).toBeGreaterThan(1);
    const brief = buildBrief(s, council);
    expect(brief.match(/Talkativeness:/g)?.length).toBe(council.length);
  });

  it('every manner has at least one example exchange of one to three sentences', () => {
    expect(MANNERS.length).toBeGreaterThan(0);
    for (const m of MANNERS) {
      expect(m.inspiration.length).toBeGreaterThan(0);
      expect(m.examples.length).toBeGreaterThanOrEqual(1);
      expect(m.examples.length).toBeLessThanOrEqual(2);
      for (const e of m.examples) {
        const n = e.reply.split(/[.!?]+\s/).length;
        expect(n).toBeLessThanOrEqual(3);
      }
    }
    const s = newGame(7);
    const c = s.characters[0]!;
    expect(voiceOf(s, c)).toContain(mannerOf(s, c).examples[0]!.reply);
  });

  it('lists a phrase the advisor used in their last lines as one to avoid', () => {
    const s = newGame(7);
    const c = s.characters[0]!;
    const said = lines(c.id, [
      'The stores are low. The heron watches the pool tonight.',
      'The heron watches the pool, and so must we.',
    ]);
    const avoid = avoidList(s, c, said);
    expect(avoid).toContain('heron watches');
    expect(buildBrief(s, c, said)).toContain('Avoid these overused phrases');
    expect(buildBrief(s, c, said)).toContain('"heron watches"');
    expect(buildBrief(s, c)).not.toContain('Avoid these overused phrases');
  });

  it("lists the advisor's own habit phrase when used, and no one else's", () => {
    const s = newGame(7);
    const [a, b] = s.characters;
    const phrases = habitPhrases(s, a!);
    expect(phrases.length).toBeGreaterThan(0);
    const said = lines(a!.id, [`${phrases[0]}, Chief.`]);
    expect(avoidList(s, a!, said)).toContain(phrases[0]);
    expect(avoidList(s, b!, said)).toEqual([]);
  });
});

describe('free orders (#153)', () => {
  function bookHarness() {
    const h = harness();
    const orders: FreeOrder[] = [];
    const book: FreeOrderBook = {
      list: () => orders,
      add: (o) => {
        orders.push(o);
      },
      replace: (m) => {
        for (let i = orders.length - 1; i >= 0; i--) if (m(orders[i]!)) orders.splice(i, 1);
      },
    };
    const tools = audienceTools(h.c, h.get, h.apply, (t) => h.events.push(t), book);
    return { ...h, orders, give: tools.find((t) => t.name === 'give_order')! };
  }
  const ordinary = (s: GameState) =>
    s.pending.find((x) => !x.candidates && !settledOnlyByOptions(getBriefing(x.briefingId)))!;

  it('instructions with no option record an own-way order and cancel an earlier option order', () => {
    const h = bookHarness();
    const p = ordinary(h.get());
    const first = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    h.give.execute({ matter_id: p.instanceId, option_id: first }, h.ctx);
    expect(h.get().orders).toHaveLength(1);
    h.give.execute(
      { matter_id: p.instanceId, instructions: 'Shame the thief before all', objection: 'Unwise.' },
      h.ctx,
    );
    expect(h.get().orders).toHaveLength(0);
    expect(h.orders).toHaveLength(1);
    expect(h.orders[0]).toMatchObject({
      matterId: p.instanceId,
      ownCourse: true,
      objection: 'Unwise.',
    });
  });

  it('free instructions with no matter are stored, up to the seasonal limit', () => {
    const h = bookHarness();
    for (let i = 0; i < FREE_ORDERS_PER_SEASON; i++)
      h.give.execute({ advisor_id: h.c.id, instructions: `Order ${i}` }, h.ctx);
    expect(h.orders).toHaveLength(FREE_ORDERS_PER_SEASON);
    expect(() => h.give.execute({ advisor_id: h.c.id, instructions: 'One more' }, h.ctx)).toThrow();
  });

  it('refuses instructions with no book, and an own-way order on a route or appointment matter', () => {
    const h = harness();
    expect(() =>
      h.tool('give_order').execute({ advisor_id: h.c.id, instructions: 'Go' }, h.ctx),
    ).toThrow();
    const b = bookHarness();
    const fixed = b.get().pending.find((x) => x.candidates);
    if (fixed)
      expect(() =>
        b.give.execute({ matter_id: fixed.instanceId, instructions: 'My way' }, b.ctx),
      ).toThrow();
  });
});

describe('judge', () => {
  const order: FreeOrder = {
    id: 'fo1',
    turn: 0,
    advisorId: 'c1',
    instructions: 'Dig a pit',
    objection: 'Foolish.',
  };
  it('parses a verdict into a judged action and drops malformed items', () => {
    const acts = parseJudgement(
      [
        {
          order_id: 'fo1',
          outcome: 'success',
          true_effects: { food: 5.9, loyalty: 2 },
          reported_effects: { food: 8 },
          report: 'Name: done.',
        },
        { order_id: 'zzz', report: 'x' },
        { order_id: 'fo1', outcome: 'success' },
      ],
      [order],
    );
    expect(acts).toHaveLength(1);
    expect(acts[0]).toMatchObject({ type: 'judged', characterId: 'c1', outcome: 'success' });
    expect(acts[0]!.trueEffects.resources?.food).toBe(5);
    expect(parseJudgement('nope', [order])).toEqual([]);
  });
  it('keeps the bent reason when the judge set fortune aside', () => {
    const base = { order_id: 'fo1', outcome: 'success', report: 'Name: done.' };
    const [bent, plain, junk] = [
      parseJudgement([{ ...base, bent: ' a bold plan deserved to land ' }], [order]),
      parseJudgement([base], [order]),
      parseJudgement([{ ...base, bent: 7 }], [order]),
    ];
    expect(bent[0]!.bent).toBe('a bold plan deserved to land');
    expect(plain[0]).not.toHaveProperty('bent');
    expect(junk[0]).not.toHaveProperty('bent');
    expect(buildJudgePrompt(newGame(7), [])).toContain('"fated"');
  });
  it('the prompt carries true traits and the objection, without a fortune roll', () => {
    const s = newGame(7);
    const o = { ...order, advisorId: s.characters[0]!.id };
    const prompt = buildJudgePrompt(s, [o]);
    expect(prompt).toContain('honesty');
    expect(prompt).toContain('Foolish.');
    expect(prompt).not.toContain('Fortune roll:');
  });
});

describe('the chronicle in talk', () => {
  it('remember records a fact through the engine, and the next brief carries it', () => {
    const h = harness();
    const remember = h.tool('remember');
    expect(
      remember.execute({ fact: 'The chief promised Ama the first boar.', about: [h.c.id] }, h.ctx),
    ).toBe('Remembered.');
    expect(h.get().chronicle?.[0]).toMatchObject({
      text: 'The chief promised Ama the first boar.',
    });
    expect(() =>
      remember.execute({ fact: 'The chief promised Ama the first boar.' }, h.ctx),
    ).toThrow();
    expect(buildBrief(h.get(), h.c)).toContain('The chief promised Ama the first boar.');
  });

  it('the judge prompt carries the chronicle and the bend rule; verdicts may leave a fact', () => {
    let s = newGame(7);
    s = reduce(s, { type: 'record', text: 'A debt is owed to the river people.' });
    const o: FreeOrder = {
      id: 'fo2',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      instructions: 'Seek the river people',
    };
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 10 }]);
    expect(prompt).toContain('A debt is owed to the river people.');
    expect(prompt).toContain('not a dice machine');
    expect(prompt).toContain('"fated"');
    const facts = parseRemembered(
      [{ order_id: 'fo2', outcome: 'success', remember: 'They know our name.', bent: 'bold plan' }],
      [o],
    );
    expect(facts).toEqual([{ type: 'record', text: 'They know our name.', about: [o.advisorId] }]);
  });
});

describe('ventures in talk (#155)', () => {
  it('start_venture begins one held by the advisor; the brief and the judge see it', () => {
    const h = harness();
    h.tool('start_venture').execute(
      {
        advisor_id: h.c.id,
        title: 'Find the river people',
        goal: 'Meet them and learn if they trade.',
        objection: 'The river is high.',
      },
      h.ctx,
    );
    const v = h.get().ventures![0]!;
    expect(v).toMatchObject({ holderId: h.c.id, status: 'active' });
    expect(h.get().chronicle?.at(-1)?.text).toContain('The river is high.');
    const brief = buildBrief(h.get(), h.c);
    expect(brief).toContain(`venture_id "${v.id}"`);
    expect(brief).toContain('barely begun');
    const [item] = ventureOrders(h.get());
    expect(item).toMatchObject({ ventureId: v.id, advisorId: h.c.id });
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

  it('a venture step does not use up the free orders of the season', () => {
    const h = harness();
    h.tool('start_venture').execute(
      { advisor_id: h.c.id, title: 'A wall', goal: 'Build a wall.' },
      h.ctx,
    );
    const [item] = ventureOrders(h.get());
    const [act] = parseJudgement(
      [{ order_id: item!.id, outcome: 'partial', report: 'Stones gathered.', progress: 10 }],
      [item!],
    );
    let s = reduce(h.get(), act!);
    expect(s.ventures![0]!.progress).toBe(10);
    for (let i = 0; i < FREE_ORDERS_PER_SEASON; i++)
      s = reduce(s, { ...act!, ventureId: undefined, order: `free ${i}`, report: `done ${i}` });
    expect(s.log.filter((e) => e.judged && !e.venture).length).toBe(FREE_ORDERS_PER_SEASON);
  });

  it('drop_venture calls one off; a bad id is refused', () => {
    const h = harness();
    h.tool('start_venture').execute(
      { advisor_id: h.c.id, title: 'A wall', goal: 'Build a wall.' },
      h.ctx,
    );
    expect(() => h.tool('drop_venture').execute({ venture_id: 'nope' }, h.ctx)).toThrow();
    h.tool('drop_venture').execute({ venture_id: h.get().ventures![0]!.id }, h.ctx);
    expect(h.get().ventures![0]!.status).toBe('dropped');
  });
});

describe('threads in talk (#179)', () => {
  it('the brief lists open threads by title and closeness word, with no clock numbers or traits', () => {
    const h = harness();
    for (const title of ['The feast promised', 'A watch on the ridge'])
      h.tool('open_thread').execute(
        { title, stakes: `If ${title} is neglected, trouble.`, size: 5 },
        h.ctx,
      );
    const s = h.get();
    const brief = buildBrief(s, h.c);
    const block = brief.slice(brief.indexOf('OPEN THREADS'), brief.indexOf('WHAT HAS PASSED'));
    expect(block).toContain('The feast promised');
    expect(block).toContain('A watch on the ridge');
    expect(block).toContain('(quiet)');
    expect(block).not.toMatch(/\b[0-9]\b/);
    for (const w of ['competence', 'loyalty', 'honesty', 'ambition'])
      expect(block).not.toContain(w);
  });

  it('open_thread past the limit leaves the state unchanged', () => {
    const h = harness();
    for (let i = 0; i < 10; i++) {
      try {
        h.tool('open_thread').execute({ title: `Lead ${i}`, stakes: 'Trouble.' }, h.ctx);
      } catch {}
    }
    const before = h.get();
    expect(() =>
      h.tool('open_thread').execute({ title: 'One more', stakes: 'Trouble.' }, h.ctx),
    ).toThrow();
    expect(h.get()).toBe(before);
  });

  it('give_order settles a thread matter its own way and refuses an option id', () => {
    let s = reduce(newGame(7), {
      type: 'openThread',
      title: 'The bride',
      stakes: 'Insult.',
      size: 4,
      about: [],
    });
    s = { ...s, threads: [{ ...s.threads![0]!, clock: { filled: 4, size: 4 } }] };
    s = reduce(s, { type: 'endSeason' });
    const p = s.pending.find((x) => x.threadId)!;
    const orders: FreeOrder[] = [];
    const book: FreeOrderBook = {
      list: () => orders,
      add: (o) => orders.push(o),
      replace: () => {},
    };
    const tools = audienceTools(
      s.characters[0]!,
      () => s,
      () => ({ ok: false }),
      () => {},
      book,
    );
    const give = tools.find((t) => t.name === 'give_order')!;
    const ctx = { signal: new AbortController().signal };
    expect(() =>
      give.execute(
        { advisor_id: s.characters[0]!.id, matter_id: p.instanceId, option_id: 'x' },
        ctx,
      ),
    ).toThrow();
    give.execute(
      {
        advisor_id: s.characters[0]!.id,
        matter_id: p.instanceId,
        instructions: 'Fetch her with gifts.',
      },
      ctx,
    );
    expect(orders[0]).toMatchObject({ matterId: p.instanceId, ownCourse: true });
    expect(buildBrief(s, s.characters[0]!, [], orders)).toContain('an old lead has come back');
  });
});

describe('big spoken plans (#166)', () => {
  function council(seed = 7) {
    let state: GameState = newGame(seed);
    const apply = (a: Action) => {
      const next = reduce(state, a);
      if (next === state) return { ok: false as const };
      state = next;
      return { ok: true as const, state: next };
    };
    const orders: FreeOrder[] = [];
    const book: FreeOrderBook = {
      list: () => orders,
      add: (o) => orders.push(o),
      replace: () => {},
    };
    const here = state.characters.filter((c) => c.alive);
    const tools = audienceTools(
      here,
      () => state,
      apply,
      () => {},
      book,
    );
    const give = (input: Record<string, unknown>) =>
      tools
        .find((t) => t.name === 'give_order')!
        .execute(input, { signal: new AbortController().signal });
    return { get: () => state, here, orders, give };
  }
  const places = (s: GameState) =>
    generateScoutOptions(s)
      .filter((o) => o.id.startsWith('scout:'))
      .map((o) => o.id.slice(6));

  it('replays the 2026-11-28 plan: every order is taken, and nothing speaks of a full council', () => {
    const h = council();
    const s = h.get();
    const p = s.pending.find(
      (x) => !x.candidates && !settledOnlyByOptions(getBriefing(x.briefingId)),
    )!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    // Four orders spread over whoever sits at the fire (a new band may have only two or three).
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => h.here[i % h.here.length]!);
    const reach = places(s);
    const results = [
      h.give({
        advisor_id: a!.id,
        matter_id: p.instanceId,
        option_id: opt,
        instructions: 'Take the young ones too.',
      }),
      h.give({ advisor_id: b!.id, instructions: 'Stay at the fire and keep watch.' }),
      h.give({
        advisor_id: c!.id,
        instructions: 'Scout a site for winter.',
        scout_place_id: reach[0],
      }),
      h.give({
        advisor_id: (d ?? a)!.id,
        instructions: 'Scout another site.',
        scout_place_id: reach[1] ?? reach[0],
      }),
    ].map(String);
    expect(h.orders.length).toBe(4);
    for (const r of results) expect(r).not.toMatch(/council|carry|full/i);
  });

  it('an advisor already bound to a task is warned of the cost in the world, not refused by a count', () => {
    const h = council();
    const a = h.here[0]!;
    h.give({ advisor_id: a.id, instructions: 'Mend the nets.' });
    const second = String(h.give({ advisor_id: a.id, instructions: 'Then guard the ford.' }));
    expect(second).toContain('already bound to other work');
    expect(second).not.toMatch(/council|carry|full/i);
    expect(h.orders).toHaveLength(2);
  });

  it('a spoken scout order for a reachable place puts it on the map after season end', () => {
    const h = council();
    const s = h.get();
    const target = places(s)[0]!;
    expect(s.world.believed[target]).toBeUndefined();
    const scout = h.here.find((c) => c.traits.honesty >= 35) ?? h.here[0]!;
    h.give({ advisor_id: scout.id, instructions: 'Scout the far valley.', scout_place_id: target });
    const order = h.orders[0]!;
    expect(order.scoutPlaceId).toBe(target);
    expect(buildJudgePrompt(s, [{ order, fortune: 50 }])).toContain('scouting order');
    const [act] = parseJudgement(
      [{ order_id: order.id, outcome: 'success', report: 'Found it.' }],
      [order],
    );
    expect(act).toMatchObject({ scoutPlaceId: target });
    const after = reduce(reduce(s, act!), { type: 'endSeason' });
    expect(after.world.believed[target]).toBeDefined();
    const failed = reduce(s, { ...act!, outcome: 'failure' });
    expect(failed.world.believed[target]).toBeUndefined();
    expect(() =>
      h.give({ advisor_id: scout.id, instructions: 'x', scout_place_id: 'nowhere' }),
    ).toThrow(/reach/);
  });

  it('the brief lists places to scout and tells advisors never to voice a limit', () => {
    const s = newGame(7);
    const brief = buildBrief(s, s.characters[0]!);
    expect(brief).toContain('PLACES TO SCOUT');
    for (const id of places(s)) expect(brief).toContain(`place_id "${id}"`);
    expect(brief).toContain('Never speak of the council being full');
  });
});

describe('the people in the brief (#248)', () => {
  it('carries believed voice moods and each advisor claim, never the true mood', () => {
    const s = newGame(7);
    const c = s.characters[0]!;
    s.voices.mothers = { trueMood: -5, believedMood: 3 };
    s.claims.mothers = { advisorId: c.id, season: s.turn, claimedMood: 3 };
    const brief = buildBrief(s, c);
    expect(brief).toContain('THE PEOPLE');
    expect(brief).toContain('the mothers');
    expect(brief).toContain('in good heart');
    expect(brief).toContain(`${c.name} last spoke for the mothers`);
    expect(brief).not.toContain('close to open defiance');
  });
});

describe('orders carry intent in talk (#417)', () => {
  it('brief shows the chief why on ordered matters and free orders, and give_order validates intent', async () => {
    const h = harness(7);
    const s0 = h.get();
    const p = s0.pending[0]!;
    const opt = (p.options ?? getBriefing(p.briefingId).options)[0]!;
    const giveOrder = h.tool('give_order');

    // Unknown intent is refused with a plain error
    expect(() =>
      giveOrder.execute(
        {
          matter_id: p.instanceId,
          option_id: opt.id,
          advisor_id: h.c.id,
          intent: 'bogus-why',
        },
        h.ctx,
      ),
    ).toThrow(/intent/i);
    expect(h.get().orders).toHaveLength(0);

    // Valid intent on option order dispatches order with intent
    giveOrder.execute(
      {
        matter_id: p.instanceId,
        option_id: opt.id,
        advisor_id: h.c.id,
        intent: 'feed-band',
      },
      h.ctx,
    );
    expect(h.get().orders[0]?.intent).toBe('feed-band');

    // Brief shows "The chief's why: to feed the band."
    const brief = buildBrief(h.get(), h.c);
    expect(brief).toContain("The chief's why: to feed the band.");

    // Brief shows "(why: to keep the peace)" on free orders with intent
    const freeOrders: FreeOrder[] = [
      {
        id: 'fo-intent',
        turn: h.get().turn,
        advisorId: h.c.id,
        instructions: 'Watch the river crossing.',
        intent: 'keep-peace',
      },
    ];
    const briefWithFree = buildBrief(h.get(), h.c, [], freeOrders);
    expect(briefWithFree).toContain('(why: to keep the peace)');
  });
});

describe('chiefdom-era calendar formatting (#531)', () => {
  it('formats current turn, council since, ventures, and chronicle with Sowing/Harvest and 2-beat years', () => {
    const s = newGame(7, { start: 'settling' });
    const since = s.settlement!.sinceTurn; // turn 16 -> Sowing of year 5
    s.turn = since + 1; // turn 17 -> Harvest of year 5
    const c = s.characters[0]!;
    c.since = 0; // pre-settling -> year 1
    const c2 = s.characters[1]!;
    c2.since = since + 2; // turn 18 -> year 6 (whereas yearOf(18) === 5)
    s.ventures = [
      {
        id: 'v1',
        title: 'Terrace the slope',
        goal: 'Grow barley.',
        holderId: c.id,
        since,
        progress: 10,
        status: 'active',
      },
    ];
    s.chronicle = [{ turn: since, text: 'The band settled here.' }];

    const brief1 = buildBrief(s, c);
    expect(brief1).toContain('It is Harvest of year 5');
    expect(brief1).toContain('On the council since year 1.');
    expect(brief1).toContain('since Sowing of year 5');
    expect(brief1).toContain('- Sowing of year 5: The band settled here.');

    const brief2 = buildBrief(s, c2);
    expect(brief2).toContain('On the council since year 6.');
  });
});

function checkAllPrompts(s: GameState): void {
  const council = s.characters.filter((c) => c.alive);
  if (council.length > 0) {
    expect(() => buildBrief(s, council)).not.toThrow();
    const sampleOrder: FreeOrder = {
      id: `fo-test-${s.turn}`,
      turn: s.turn,
      advisorId: council[0]!.id,
      instructions: 'Keep watch over the stores.',
    };
    expect(() => buildJudgePrompt(s, [sampleOrder])).not.toThrow();
  }
  expect(() => buildComposePrompt(s)).not.toThrow();
  expect(() => buildThreadMatterPrompt(s)).not.toThrow();
}

function walkSeededGame(seed: number, start: 'wandering' | 'settling'): boolean {
  let s = newGame(seed, start === 'settling' ? { start: 'settling' } : undefined);
  const rng = Rng.fromSeed(seed * 31);
  let sawSettling = false;
  for (let t = 0; t < 40 && s.status.kind === 'playing'; t++) {
    if (s.activeTriumph) s = reduce(s, { type: 'acknowledgeTriumph' });
    if (s.pending.some((p) => p.settling)) sawSettling = true;
    checkAllPrompts(s);
    for (const a of [...sensibleBot(s, rng), { type: 'endSeason' } as const]) {
      s = reduce(s, a);
      if (s.activeTriumph) s = reduce(s, { type: 'acknowledgeTriumph' });
    }
  }
  return sawSettling;
}

describe('settling decision in audience (#561)', () => {
  it('buildBrief includes presenter, every advisor stance and reason, and card-only note without weights', () => {
    const s = newGame(7);
    expect(openSettlingMatter(s, Rng.fromSeed(99))).toBe(true);
    const p = s.pending.find((x) => x.briefingId === SETTLING_BRIEFING_ID)!;
    const settling = p.settling!;
    const presenter = s.characters.find((c) => c.id === settling.presenterId)!;

    const brief = buildBrief(
      s,
      s.characters.filter((c) => c.alive),
    );

    expect(brief).toContain(`matter_id "${p.instanceId}"`);
    expect(brief).toContain(presenter.name);
    expect(brief).toContain('answered on its card');
    for (const st of settling.stances) {
      const advisor = s.characters.find((c) => c.id === st.characterId)!;
      expect(brief).toContain(advisor.name);
      expect(brief).toContain(st.vote === 'for' ? 'for settling' : 'against');
      expect(brief).toContain(st.reason);
    }
    expect(brief).not.toContain(`forWeight`);
    expect(brief).not.toContain(`againstWeight`);
  });

  it('give_order refuses the settling matter with an in-world reason instead of Unknown briefing', () => {
    const h = harness(7);
    const items: FreeOrder[] = [];
    const book: FreeOrderBook = {
      list: () => items,
      add: (o) => items.push(o),
    };
    const giveOrder = audienceTools(h.c, h.get, h.apply, (t) => h.events.push(t), book).find(
      (t) => t.name === 'give_order',
    )!;
    const s = h.get();
    expect(openSettlingMatter(s, Rng.fromSeed(99))).toBe(true);
    const p = s.pending.find((x) => x.briefingId === SETTLING_BRIEFING_ID)!;
    const before = h.get();

    let errWithoutOption: unknown;
    try {
      giveOrder.execute(
        { advisor_id: h.c.id, matter_id: p.instanceId, instructions: 'Tell them we stay.' },
        h.ctx,
      );
    } catch (e) {
      errWithoutOption = e;
    }
    expect(errWithoutOption).toBeInstanceOf(Error);
    expect((errWithoutOption as Error).message).not.toMatch(/Unknown briefing/i);
    expect((errWithoutOption as Error).message).toMatch(/card|council|settling/i);

    let errWithOption: unknown;
    try {
      giveOrder.execute(
        { advisor_id: h.c.id, matter_id: p.instanceId, option_id: 'settle' },
        h.ctx,
      );
    } catch (e) {
      errWithOption = e;
    }
    expect(errWithOption).toBeInstanceOf(Error);
    expect((errWithOption as Error).message).not.toMatch(/Unknown briefing/i);
    expect((errWithOption as Error).message).toMatch(/card|council|settling/i);
    expect(h.get()).toBe(before);
    expect(items).toHaveLength(0);
  });

  it('runs buildBrief, buildJudgePrompt, buildComposePrompt, and buildThreadMatterPrompt throw-free over seeded bot games in both eras', () => {
    const seeds = [1, 7, 11, 23];
    let sawSettling = false;
    for (const start of ['wandering', 'settling'] as const) {
      for (const seed of seeds) {
        if (walkSeededGame(seed, start)) sawSettling = true;
      }
    }
    expect(sawSettling).toBe(true);
  });
});
