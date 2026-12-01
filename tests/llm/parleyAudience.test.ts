import { describe, expect, it } from 'vitest';
import {
  type Action,
  fireThreads,
  type GameState,
  newGame,
  reduce,
} from '../../src/engine/index.ts';
import { audienceTools, buildBrief, parleyChiefIds, splitSpeech } from '../../src/llm/audience.ts';

describe('parley speech (#238)', () => {
  it('lets the other chief speak under a clan marker, and drops it when no parley is open', () => {
    const s = newGame(9, { clanCount: 4 });
    const a = s.characters[0]!;
    const text = `[[${a.id}]]\nHe says no.\n[[clan:heron]]\nThen we part.`;
    expect(splitSpeech(text, [a], ['clan:heron'])).toEqual([
      { id: a.id, text: 'He says no.' },
      { id: 'clan:heron', text: 'Then we part.' },
    ]);
    expect(splitSpeech(text, [a])).toEqual([{ id: a.id, text: 'He says no.' }]);
  });

  it('the brief tells the model to voice the chief only while a parley is pending', () => {
    let s = newGame(9, { clanCount: 4 });
    s.clans.truth.heron = { placeId: s.world.here, size: 9, feeling: 0, memories: [] };
    s.clans.met = ['heron'];
    expect(buildBrief(s, s.characters[0]!)).not.toContain('[[clan:heron]]');
    s = reduce(s, { type: 'meetClan', clanId: 'heron' });
    expect(buildBrief(s, s.characters[0]!)).toContain('[[clan:heron]]');
    expect(parleyChiefIds(s)).toEqual(['clan:heron']);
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

describe('thread-caused parley in the talk (#238)', () => {
  it('the brief names the lead the meet comes of', () => {
    const { s } = threadParleyState();
    const brief = buildBrief(s, s.characters[0]!);
    expect(brief).toContain('Hostages at their fire');
    expect(brief).toContain('They will harm the hostage');
  });

  it('a lead opened by the model during a parley is with that clan', () => {
    const { s: base } = threadParleyState('ordered');
    let state: GameState = base;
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
    const tool = tools.find((x) => x.name === 'open_thread')!;
    tool.execute(
      { title: 'Their promised hides', stakes: 'They expect them by spring.' },
      { signal: new AbortController().signal },
    );
    expect(state.threads?.[0]?.clanId).toBe('heron');
  });
});
