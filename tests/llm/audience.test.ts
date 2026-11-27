import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import { type Action, type GameState, newGame, reduce } from '../../src/engine/index.ts';
import { audienceTools, buildBrief, buildTurns } from '../../src/llm/audience.ts';

// Audiences (D-036): the model may only change the game through engine-checked tools.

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
