import { describe, expect, it } from 'vitest';
import { type Action, type GameState, newGame, reduce } from '../../src/engine/index.ts';
import { audienceTools } from '../../src/llm/audience.ts';

describe('open_thread about default (#265)', () => {
  it('yields an empty about array when no advisor is named', () => {
    let state: GameState = newGame(7);
    const apply = (a: Action) => {
      const next = reduce(state, a);
      if (next === state) return { ok: false as const };
      state = next;
      return { ok: true as const, state: next };
    };
    const tools = audienceTools(
      state.characters[0]!,
      () => state,
      apply,
      () => {},
    );
    const tool = tools.find((t) => t.name === 'open_thread')!;
    tool.execute({ title: 'A plot', stakes: 'Trouble.' }, { signal: new AbortController().signal });
    expect(state.threads?.[0]?.about).toEqual([]);
  });
});
