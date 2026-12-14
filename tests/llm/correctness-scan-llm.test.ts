import { describe, expect, it, vi } from 'vitest';
import { type GameState, newGame } from '../../src/engine/index.ts';
import { parleyBriefingId } from '../../src/engine/parley.ts';
import { buildTurns, type FreeOrder, linesOf } from '../../src/llm/audience.ts';
import { composeMatters } from '../../src/llm/composeMatter.ts';
import { parseJudgement } from '../../src/llm/judge.ts';
import type { Sample } from '../../src/llm/sample.ts';
import { seasonTalks, type TranscriptLine } from '../../src/llm/talkMemory.ts';
import { parseIgnored, parseThreadText } from '../../src/llm/threadMatter.ts';

function stub(text: string): Sample {
  const fn = vi.fn(async () => ({ text, truncated: false }));
  return Object.assign(fn, { json: vi.fn(), limits: vi.fn() }) as unknown as Sample;
}

function composedState(): GameState {
  const s = newGame(7);
  const p = s.pending[0]!;
  p.composed = { seedId: p.briefingId, factors: [{ id: 'place-hard-winter' }] };
  for (const other of s.pending.slice(1)) delete other.composed;
  return s;
}

describe('correctness scan 4/4: LLM advisor layer', () => {
  it.fails('parseJudgement emits at most one JudgedAction per order_id when the model duplicates an order_id (#469)', () => {
    const s = newGame(7);
    const o: FreeOrder = {
      id: 'fo1',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      instructions: 'Send scouts north.',
    };
    const actions = parseJudgement(
      [
        {
          order_id: 'fo1',
          outcome: 'success',
          report: 'A: Scouts sent.',
          true_effects: { food: 2 },
        },
        {
          order_id: 'fo1',
          outcome: 'failure',
          report: 'A: Scouts lost.',
          true_effects: { food: -2 },
        },
      ],
      [o],
      s,
    );
    expect(actions).toHaveLength(1);
  });

  it.fails('parleyEffects treats clan.id: null as omitted and records the parley clan memory (#470)', () => {
    const s = newGame(7, { clanCount: 4 });
    const clanId = Object.keys(s.clans.truth).find((c) => c !== 'ash')!;
    s.pending = [
      {
        briefingId: parleyBriefingId('ordered'),
        instanceId: 'bp',
        turn: s.turn,
        parley: { clanId, cause: 'ordered' },
      },
    ];
    const o: FreeOrder = {
      id: 'fo1',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: 'bp',
      ownCourse: true,
      instructions: 'Offer meat and salt.',
    };
    const actions = parseJudgement(
      [
        {
          order_id: 'fo1',
          outcome: 'success',
          report: 'Speaker: They took the gift.',
          clan: { id: null, kind: 'gift', weight: 5 },
        },
      ],
      [o],
      s,
    );
    expect(actions[0]?.clan).toEqual({ kind: 'gift', weight: 5 });
  });

  it('seasonTalks does not leak private you lines without `to` from one transcript into another advisor talk (#471)', () => {
    const s = newGame(3);
    const [a, b] = s.characters;
    const t = s.turn;
    const aloneA: TranscriptLine[] = [
      { kind: 'you', text: 'Secret for A only.', turn: t },
      { kind: 'them', id: a!.id, text: 'I hear you, Chief.', turn: t },
    ];
    const aloneB: TranscriptLine[] = [
      { kind: 'you', text: 'Secret for B only.', turn: t },
      { kind: 'them', id: b!.id, text: 'Understood, Chief.', turn: t },
    ];
    const talks = seasonTalks([aloneA, aloneB], t);
    expect(talks.get(a!.id)).toEqual([
      { role: 'user', content: 'Secret for A only.' },
      { role: 'assistant', content: 'I hear you, Chief.' },
    ]);
    // B's private words stay out of A's talk; A's stay out of B's talk.
    expect(talks.get(b!.id)).toEqual([
      { role: 'user', content: 'Secret for B only.' },
      { role: 'assistant', content: 'Understood, Chief.' },
    ]);
  });

  it.fails('linesOf stops an advisor speech at a [[clan:...]] parley marker (#472)', () => {
    const s = newGame(7);
    const a = s.characters[0]!;
    const lines = linesOf(
      [
        {
          role: 'assistant',
          content: `[[${a.id}]] Welcome to our fire.\n[[clan:ash]] We bring no gifts.`,
        },
      ],
      a.id,
    );
    expect(lines).toEqual(['Welcome to our fire.']);
  });

  it.fails('composeMatters parses a valid JSON array even when trailing [brackets] appear in prose (#473)', async () => {
    const s = composedState();
    const id = s.pending[0]!.instanceId;
    const sample = stub(
      `${JSON.stringify([{ instanceId: id, title: 'Cold', opening: 'Frost.', situation: 'Ice.' }])} [note: short]`,
    );
    const actions = await composeMatters(s, sample);
    expect(actions).toHaveLength(1);
  });

  it('threadMatter jsonArray parses a valid JSON array even when trailing [brackets] appear in prose (#474)', () => {
    const s = newGame(7);
    s.pending = [
      {
        briefingId: 'thread',
        instanceId: 'bt1',
        turn: s.turn,
        threadId: 't1',
      },
    ];
    const raw = `${JSON.stringify([{ instanceId: 'bt1', situation: 'They wait.', ways: ['Go'] }])} [1]`;
    expect(parseThreadText(s, raw)).toHaveLength(1);
    const ignored = parseIgnored(
      [
        {
          id: 't1',
          title: 'T',
          stakes: 'S',
          about: [],
          opened: 0,
          clock: { filled: 1, size: 1 },
          status: 'fired',
          penalty: { resources: {} },
          escalations: 0,
        },
      ],
      `${JSON.stringify([{ thread_id: 't1', end: 'escalate', stakes: 'Worse.', size: 4 }])} [1]`,
    );
    expect(ignored).toHaveLength(1);
    // Any trailing bracketed prose, not just [1], is ignored.
    expect(parseThreadText(s, `${raw} [note: short]`)).toHaveLength(1);
    // A bracketed note before the JSON array does not hide it either.
    expect(parseThreadText(s, `[note] ${raw}`)).toHaveLength(1);
    // ] (and [) inside JSON string values do not end the array early.
    const withBrackets = `${JSON.stringify([
      { instanceId: 'bt1', situation: 'They wait at the ] gate [now].', ways: ['Go ] now'] },
    ])} [1]`;
    const bracketedText = parseThreadText(s, withBrackets);
    expect(bracketedText).toHaveLength(1);
    expect(bracketedText[0]).toMatchObject({
      type: 'setThreadText',
      instanceId: 'bt1',
      situation: 'They wait at the ] gate [now].',
    });
    const bracketedIgnored = parseIgnored(
      [
        {
          id: 't1',
          title: 'T',
          stakes: 'S',
          about: [],
          opened: 0,
          clock: { filled: 1, size: 1 },
          status: 'fired',
          penalty: { resources: {} },
          escalations: 0,
        },
      ],
      `${JSON.stringify([{ thread_id: 't1', end: 'escalate', stakes: 'Worse ] now.', size: 4 }])} [note]`,
    );
    expect(bracketedIgnored).toHaveLength(1);
    expect(bracketedIgnored[0]).toMatchObject({
      type: 'endThread',
      id: 't1',
      outcome: { escalate: { stakes: 'Worse ] now.', size: 4 } },
    });
  });

  it('threadMatter jsonArray returns [] on malformed replies (#474)', () => {
    const s = newGame(7);
    s.pending = [
      {
        briefingId: 'thread',
        instanceId: 'bt1',
        turn: s.turn,
        threadId: 't1',
      },
    ];
    expect(parseThreadText(s, 'not json')).toEqual([]);
    expect(parseThreadText(s, '[{broken}] [1]')).toEqual([]);
    expect(parseThreadText(s, '[{"instanceId": "bt1"}')).toEqual([]);
    expect(parseIgnored([], 'not json')).toEqual([]);
    expect(parseIgnored([], '[{broken}] [1]')).toEqual([]);
  });

  it('buildTurns with keep = 0 returns only the brief, not the entire transcript (#475)', () => {
    const turns = buildTurns(
      'BRIEF',
      [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
      ],
      0,
    );
    expect(turns).toEqual([{ role: 'user', content: 'BRIEF' }]);
  });
});
