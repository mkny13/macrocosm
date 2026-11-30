import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import { type Action, type GameState, newGame, reduce } from '../../src/engine/index.ts';
import {
  audienceTools,
  buildBrief,
  buildTurns,
  splitSpeech,
  talk,
} from '../../src/llm/audience.ts';
import { voiceOf } from '../../src/llm/persona.ts';
import type { Sample, SampleOptions } from '../../src/llm/sample.ts';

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
});

describe('audience tools', () => {
  it('exposes exactly give_order and treat', () => {
    const h = harness();
    const s = h.get();
    const names = audienceTools(
      s.characters[0]!,
      () => s,
      () => ({ ok: false }),
      () => {},
    ).map((t) => t.name);
    expect(names.sort()).toEqual(['give_order', 'treat']);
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
