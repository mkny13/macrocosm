import { describe, expect, it } from 'vitest';
import { type GameState, hashState, newGame, reduce } from '../../src/engine/index.ts';
import { offlineSummary } from '../../src/engine/memory.ts';
import { buildBrief, talk } from '../../src/llm/audience.ts';
import { buildJudgePrompt } from '../../src/llm/judge.ts';
import { SUMMARIZER_PROMPT } from '../../src/llm/prompts.ts';
import type { SampleOptions } from '../../src/llm/sample.ts';
import {
  modelSummarizer,
  type RecallUse,
  recallTool,
  remembers,
  rememberTalks,
  seasonTalks,
  summarizeTalks,
  type TranscriptLine,
} from '../../src/llm/talkMemory.ts';
import { fakeSample } from './fakeSample.ts';

// Talk memory wired into the season (#205): summarize at season end, recall in talk and judge.

const stub = async (req: { advisorName: string; lines: string[] }) =>
  `${req.advisorName} remembers: ${req.lines.join(' ')}`;

function season(s: GameState) {
  const [a, b] = s.characters;
  const c = s.characters[2] ?? { ...b!, id: 'c-absent' };
  const t = s.turn;
  const alone: TranscriptLine[] = [
    { kind: 'you', text: 'Swear you will guard the salt spring.', to: [a!.id], turn: t },
    { kind: 'them', id: a!.id, text: 'I swear it, Chief.', turn: t },
    { kind: 'event', text: 'You praised them.', turn: t },
  ];
  const council: TranscriptLine[] = [
    { kind: 'you', text: 'Who hunts tomorrow?', to: [], turn: t },
    { kind: 'them', id: b!.id, text: 'My spears are ready.', turn: t },
    { kind: 'you', text: 'Only you, speak.', to: [c!.id], turn: t },
    { kind: 'them', id: c!.id, text: 'Lost words', failed: true, turn: t },
    { kind: 'them', id: b!.id, text: 'Old season talk.', turn: t - 1 },
  ];
  return { a: a!, b: b!, c: c!, transcripts: [alone, council] };
}

describe('season talk', () => {
  it('collects what each advisor said and heard this season, across transcripts', () => {
    const s = { ...newGame(3), turn: 2 };
    const { a, b, c, transcripts } = season(s);
    const talks = seasonTalks(transcripts, 2);
    expect([...talks.keys()].sort()).toEqual([a.id, b.id].sort());
    expect(talks.get(a.id)).toEqual([
      { role: 'user', content: 'Swear you will guard the salt spring.' },
      { role: 'assistant', content: 'I swear it, Chief.' },
      { role: 'user', content: 'Who hunts tomorrow?' },
    ]);
    // b heard the words to everyone, not the words to c alone, nor last season's talk.
    expect(talks.get(b.id)).toEqual([
      { role: 'user', content: 'Who hunts tomorrow?' },
      { role: 'assistant', content: 'My spears are ready.' },
    ]);
    // c's only line failed: no talk to remember.
    expect(talks.has(c.id)).toBe(false);
  });

  it('season with talk -> end season -> summary in talkMemory and in next season brief', async () => {
    let s = newGame(5);
    const { a, transcripts } = season(s);
    const ended = s.turn;
    s = reduce(s, { type: 'endSeason' });
    expect(s.turn).toBe(ended + 1);
    const before = hashState(s);

    const entries = await summarizeTalks(s, ended, transcripts, stub);
    expect(entries.map((e) => e.turn)).toEqual([ended, ended]);
    s = rememberTalks(s, entries);
    const mine = s.talkMemory!.find((m) => m.advisorId === a.id)!;
    expect(mine.text).toContain('salt spring');
    expect(mine.turn).toBe(ended);
    // Stored outside reduce: the replay hash does not move.
    expect(hashState(s)).toBe(before);

    const brief = buildBrief(s, s.characters.find((c) => c.id === a.id)!);
    expect(brief).toContain(`WHAT ${a.name.toUpperCase()} REMEMBERS OF PAST TALKS`);
    expect(brief).toContain('salt spring');
    expect(brief).toContain('recall');
  });

  it('never summarizes a season twice', async () => {
    let s = newGame(5);
    const { transcripts } = season(s);
    const entries = await summarizeTalks(s, 0, transcripts, stub);
    s = rememberTalks(s, entries);
    const n = s.talkMemory!.length;
    expect(await summarizeTalks(s, 0, transcripts, stub)).toEqual([]);
    expect(rememberTalks(s, entries)).toBe(s);
    expect(s.talkMemory).toHaveLength(n);
    expect(remembers(s.talkMemory!, s.characters[0]!.id, 0)).toBe(true);
  });

  it('a failing model falls back to the offline summary', async () => {
    const s = newGame(5);
    const { a, transcripts } = season(s);
    const broken = fakeSample(async () => {
      throw { code: 'rate_limited' };
    });
    const entries = await summarizeTalks(s, 0, transcripts, modelSummarizer(broken));
    const mine = entries.find((e) => e.advisorId === a.id)!;
    expect(mine.text).toBe(offlineSummary(seasonTalks(transcripts, 0).get(a.id)!));
  });

  it('the model summarizer sends the summarizer prompt and the talk', async () => {
    const seen: string[] = [];
    const sample = fakeSample(async (input) => {
      seen.push(typeof input === 'string' ? input : JSON.stringify(input));
      return { text: ' They swore to guard the spring. ', truncated: false };
    });
    const out = await modelSummarizer(sample)({
      advisorId: 'x',
      advisorName: 'Ana',
      turn: 1,
      lines: ['Chief: guard it', 'Ana: I will'],
      maxWords: 60,
    });
    expect(out).toBe('They swore to guard the spring.');
    expect(seen[0]).toContain(SUMMARIZER_PROMPT);
    expect(seen[0]).toContain('Ana: I will');
  });
});

describe('recall tool', () => {
  it('looks up talk memory and reports each use with its latency', async () => {
    let s = newGame(5);
    const { a, transcripts } = season(s);
    s = rememberTalks(s, await summarizeTalks(s, 0, transcripts, stub));
    s = { ...s, turn: 3 };
    const uses: RecallUse[] = [];
    let clock = 100;
    const tool = recallTool(
      () => s,
      (u) => uses.push(u),
      () => (clock += 7),
    );
    const sig = { signal: new AbortController().signal };
    expect(String(await tool.execute({ about: a.name }, sig))).toContain('salt spring');
    expect(await tool.execute({ about: 'the moon people' }, sig)).toBe('nothing known');
    expect(uses).toEqual([
      { about: a.name, ms: 7, found: true },
      { about: 'the moon people', ms: 7, found: false },
    ]);
  });

  it('is offered to the talk, and its uses come back with the result', async () => {
    let s = newGame(5);
    const { a, transcripts } = season(s);
    s = rememberTalks(s, await summarizeTalks(s, 0, transcripts, stub));
    let got = '';
    const sample = fakeSample(async (_input, opts?: SampleOptions) => {
      const r = opts!.tools!.find((t) => t.name === 'recall')!;
      got = String(await r.execute({ about: a.id }, { signal: new AbortController().signal }));
      return { text: `[[${a.id}]]\nI remember the spring.`, truncated: false };
    });
    const advisor = s.characters.find((c) => c.id === a.id)!;
    const res = await talk({
      sample,
      present: [advisor],
      getState: () => s,
      apply: () => ({ ok: false }),
      said: [{ role: 'user', content: 'What did you swear?' }],
    });
    expect(got).toContain('salt spring');
    expect(res.recalls).toHaveLength(1);
    expect(res.recalls[0]!.found).toBe(true);
  });

  it('the judge is told about recall only when it is offered the tool', () => {
    const s = newGame(5);
    const order = {
      id: 'o1',
      turn: 0,
      advisorId: s.characters[0]!.id,
      instructions: 'Keep the promise to the river clans.',
    };
    const items = [{ order, fortune: 50 }];
    expect(buildJudgePrompt(s, items)).not.toContain('recall tool');
    expect(buildJudgePrompt(s, items, { recall: true })).toContain('recall tool');
  });
});
