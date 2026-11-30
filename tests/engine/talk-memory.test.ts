import { describe, expect, it } from 'vitest';
import { hashState, newGame, reduce, upgradeSave } from '../../src/engine/index.ts';
import {
  addSeasonSummary,
  BRIEF_MEMORY_CAP,
  buildMemoryGraph,
  memoryBriefSection,
  offlineSummary,
  recall,
  summarizeSeason,
} from '../../src/engine/memory.ts';
import type { GameState, TalkSeasonSummary } from '../../src/engine/types.ts';

const talk = (text: string) => [
  { role: 'user' as const, content: text },
  { role: 'assistant' as const, content: 'I will keep my word, chief.' },
];

// Deterministic stand-in for the model: keeps the first line of the chief's words.
const stub = async (req: { lines: string[] }) => `Chief said: ${req.lines[0]}`;

describe('talk memory', () => {
  it('a promise in season N is summarised, and recall returns it in season N+3', async () => {
    let s: GameState = newGame(11);
    const adv = s.characters[0]!;
    const text = 'The chief promised the grain-share to the river clans';
    const entry = await summarizeSeason(s, adv.id, 1, talk(text), stub);
    expect(entry.text).toContain('promised the grain-share');
    s = { ...s, turn: 4, talkMemory: addSeasonSummary(s.talkMemory ?? [], entry) };
    const out = recall(s, { about: adv.id });
    expect(out).toContain('grain-share');
    expect(out.split('\n').length).toBeLessThanOrEqual(15);
  });

  it('works offline: the fallback is a plain truncated extract', async () => {
    const s = newGame(1);
    const long = 'word '.repeat(300);
    const e = await summarizeSeason(s, s.characters[0]!.id, 2, talk(long));
    expect(e.text).toBe(offlineSummary(talk(long)));
    expect(e.text.split(/\s+/).length).toBeLessThanOrEqual(70);
  });

  it('recall on an unknown id says nothing known and never throws', () => {
    const s = newGame(3);
    expect(recall(s, { about: 'zzz-nobody' })).toBe('nothing known');
    expect(recall(s, { about: '' })).toBe('nothing known');
  });

  it('recall finds by name, links through the chronicle, newest first', () => {
    let s = newGame(5);
    const [a, b] = [s.characters[0]!, s.characters[1]!];
    s = reduce(s, {
      type: 'record',
      text: `Promised ${a.name} the north ridge`,
      about: [a.id, b.id],
    });
    const byName = recall(s, { about: a.name.toLowerCase() });
    expect(byName).toContain('north ridge');
    expect(recall(s, { about: b.id, depth: 2 })).toContain('north ridge');
  });

  it('rolls older seasons into one history paragraph and keeps the brief under the cap', () => {
    const s = newGame(9);
    const adv = s.characters[0]!;
    let mem: TalkSeasonSummary[] = [];
    for (let t = 1; t <= 40; t++) {
      mem = addSeasonSummary(mem, {
        advisorId: adv.id,
        turn: t,
        text: `Season ${t}: ${'the chief argued about hunting and promised things '.repeat(8)}`,
      });
    }
    const mine = mem.filter((m) => m.advisorId === adv.id);
    expect(mine.filter((m) => m.kind !== 'history')).toHaveLength(4);
    expect(mine.filter((m) => m.kind === 'history')).toHaveLength(1);
    const brief = memoryBriefSection({ ...s, turn: 41, talkMemory: mem }, adv.id);
    expect(brief.length).toBeLessThanOrEqual(BRIEF_MEMORY_CAP);
    expect(brief).toContain('Season 40');
  });

  it('builds a graph without threads and accepts them when given', () => {
    const s = newGame(2);
    const g = buildMemoryGraph(s);
    expect(g.nodes.some((n) => n.kind === 'person')).toBe(true);
    const g2 = buildMemoryGraph(s, {
      threads: [
        { id: 't1', title: 'The feud', text: 'A feud smoulders', about: [s.characters[0]!.id] },
      ],
    });
    expect(g2.nodes.some((n) => n.kind === 'thread')).toBe(true);
  });

  it('talkMemory never changes the state hash, and old saves upgrade', () => {
    const s = newGame(4);
    const withMem = { ...s, talkMemory: [{ advisorId: 'x', turn: 1, text: 'hi' }] };
    expect(hashState(withMem)).toBe(hashState(s));
    const up = upgradeSave(JSON.parse(JSON.stringify(s)));
    expect(up).not.toBeNull();
    expect(up?.talkMemory ?? []).toEqual([]);
    expect(upgradeSave(JSON.parse(JSON.stringify(withMem)))?.talkMemory).toHaveLength(1);
  });
});
