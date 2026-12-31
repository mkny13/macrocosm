import { describe, expect, it } from 'vitest';
import { type Action, type GameState, newGame, reduce } from '../../src/engine/index.ts';
import { audienceTools, buildBrief, talk } from '../../src/llm/audience.ts';
import type { SampleOptions } from '../../src/llm/sample.ts';
import { fakeSample } from './fakeSample.ts';

function harness(initial: GameState) {
  let state = initial;
  const actions: Action[] = [];
  const events: string[] = [];
  const apply = (action: Action) => {
    actions.push(action);
    const next = reduce(state, action);
    if (next === state) return { ok: false as const };
    state = next;
    return { ok: true as const, state };
  };
  const getState = () => state;
  const advisor = state.characters[0]!;
  const tool = audienceTools(advisor, getState, apply, (event) => events.push(event)).find(
    (t) => t.name === 'inspect',
  )!;
  return { getState, apply, advisor, tool, actions, events };
}

describe('inspection by talk', () => {
  it('passes the engine inspection and its effects to the model for its reply', async () => {
    const initial = newGame(7);
    initial.believed.warriors = initial.resources.warriors + 9;
    const expected = reduce(initial, { type: 'inspect', target: 'warriors' });
    const logs = expected.log.slice(initial.log.length).map((entry) => entry.text);
    const h = harness(initial);
    const stub = fakeSample(async (_input, opts?: SampleOptions) => {
      const inspect = opts!.tools!.find((t) => t.name === 'inspect')!;
      const result = await inspect.execute(
        { target: 'warriors' },
        { signal: new AbortController().signal },
      );
      return { text: `[[${h.advisor.id}]]\n${result}`, truncated: false };
    });
    const result = await talk({
      sample: stub,
      present: [h.advisor],
      getState: h.getState,
      apply: h.apply,
      said: [{ role: 'user', content: "I'll walk among the warriors." }],
    });

    expect(h.actions).toEqual([{ type: 'inspect', target: 'warriors' }]);
    expect(h.getState()).toEqual(expected);
    for (const text of logs) expect(result.reply).toContain(text);
    expect(result.reply).toContain(String(initial.resources.warriors));
    expect(result.events.join('\n')).toContain(logs[0]);
  });

  it('refuses in-world when the day is gone, without dispatching', () => {
    const initial = { ...newGame(7), attention: 0 };
    const h = harness(initial);
    expect(h.tool.execute({ target: 'stores' }, { signal: new AbortController().signal })).toMatch(
      /day.*gone/i,
    );
    expect(h.actions).toEqual([]);
    expect(h.getState()).toBe(initial);
    expect(h.events).toEqual([]);
  });

  it('rejects invalid targets and pressing matters without changing state', () => {
    const initial = newGame(7);
    const h = harness(initial);
    expect(() =>
      h.tool.execute({ target: 'herds' }, { signal: new AbortController().signal }),
    ).toThrow();
    expect(h.getState()).toBe(initial);
    const pressing = { ...initial, status: { kind: 'lost' as const, reason: 'test' } };
    const blocked = harness(pressing);
    expect(
      blocked.tool.execute({ target: 'stores' }, { signal: new AbortController().signal }),
    ).toMatch(/over/i);
    expect(blocked.actions).toEqual([]);
  });

  it('reports the sting of a repeat inspection rather than inventing a lift', () => {
    const initial = newGame(7);
    const first = reduce(initial, { type: 'inspect', target: 'stores' });
    const h = harness(first);
    const result = h.tool.execute({ target: 'stores' }, { signal: new AbortController().signal });
    expect(result).toMatch(/distrust/);
    expect(result).toMatch(/feels stung/);
    expect(result).not.toMatch(/lifts spirits/);
  });

  it('reports the count actually seen during a cover-up, not the concealed truth', () => {
    const initial = newGame(7);
    initial.turn = 4;
    initial.believed.food = initial.resources.food + 40;
    const advisor = initial.characters.find((c) => c.office === 'huntmaster')!;
    initial.resolutions.push({
      turn: 3,
      instanceId: 'x1',
      briefingId: 'b',
      orderedOptionId: 'o',
      executedOptionId: 'o',
      delegateId: advisor.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: { resources: { food: -5 } },
      reportedEffects: { resources: { food: 5 } },
      exposed: false,
    });
    const covered = Array.from({ length: 60 }, (_, i) => {
      const state = { ...newGame(i + 1), ...initial, rng: newGame(i + 1).rng };
      return { state, after: reduce(state, { type: 'inspect', target: 'stores' }) };
    }).find(({ after }) => !after.resolutions[0]?.exposed)!;
    expect(covered.after.believed.food).not.toBe(covered.state.resources.food);
    const h = harness(covered.state);
    const result = h.tool.execute({ target: 'stores' }, { signal: new AbortController().signal });
    expect(result).toContain(String(covered.after.believed.food));
    expect(result).not.toContain(String(covered.state.resources.food));
    expect(result).toMatch(/quick to tidy/);
  });

  it('briefs advisors to follow the inspection result without adding truth numbers', () => {
    const state = newGame(7);
    const brief = buildBrief(state, state.characters[0]!);
    expect(brief).toMatch(/inspect:/i);
    expect(brief).toMatch(/inspection log/i);
    expect(brief).toMatch(/stung/i);
  });
});
