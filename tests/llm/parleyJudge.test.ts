import { describe, expect, it } from 'vitest';
import { fireThreads, newGame, PARLEY_CLAN_CAP, reduce } from '../../src/engine/index.ts';
import type { FreeOrder } from '../../src/llm/audience.ts';
import { buildJudgePrompt, parseJudgement, parseThreadActions } from '../../src/llm/judge.ts';

describe('judge and parley (#238)', () => {
  const CLAN = 'heron';
  const other = 'kite';

  function parleyGame() {
    let s = newGame(7, { clanCount: 4 });
    for (const id of [CLAN, other])
      s.clans.truth[id] = { placeId: s.world.here, size: 10, feeling: 0, memories: [] };
    s.clans.met = [CLAN, other];
    s = reduce(s, { type: 'meetClan', clanId: CLAN });
    const p = s.pending.find((x) => x.parley)!;
    const o: FreeOrder = {
      id: 'fo9',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: p.instanceId,
      ownCourse: true,
      instructions: 'Offer them the river meat and ask for marriage.',
    };
    return { s, p, o };
  }

  const verdict = (extra: Record<string, unknown>) => [
    { order_id: 'fo9', outcome: 'success', report: 'X: it went.', ...extra },
  ];

  it('parses a clan memory for the parley clan and clamps it to the cap', () => {
    const { s, o } = parleyGame();
    const [a] = parseJudgement(verdict({ clan: { id: CLAN, kind: 'gift', weight: 99 } }), [o], s);
    expect(a!.clan).toEqual({ kind: 'gift', weight: PARLEY_CLAN_CAP });
    const [b] = parseJudgement(verdict({ clan: { kind: 'insult', weight: -99 } }), [o], s);
    expect(b!.clan).toEqual({ kind: 'insult', weight: -PARLEY_CLAN_CAP });
  });

  it('drops effects on another or unknown clan, bad kinds, and effects off a parley', () => {
    const { s, o } = parleyGame();
    expect(
      parseJudgement(verdict({ clan: { id: other, kind: 'gift', weight: 5 } }), [o], s)[0]!.clan,
    ).toBeUndefined();
    expect(
      parseJudgement(verdict({ clan: { id: 'ghosts', kind: 'gift', weight: 5 } }), [o], s)[0]!.clan,
    ).toBeUndefined();
    expect(
      parseJudgement(verdict({ clan: { kind: 'war', weight: 5 } }), [o], s)[0]!.clan,
    ).toBeUndefined();
    const plain = { ...o, matterId: undefined, ownCourse: undefined };
    expect(
      parseJudgement(verdict({ clan: { kind: 'gift', weight: 5 } }), [plain], s)[0]!.clan,
    ).toBeUndefined();
  });

  it('applies the capped clan effect only to the parley clan, through reduce', () => {
    const { s, o } = parleyGame();
    const [a] = parseJudgement(verdict({ clan: { kind: 'gift', weight: 99 } }), [o], s);
    const next = reduce(s, a!);
    expect(next.pending.some((p) => p.parley)).toBe(false);
    const t = next.clans.truth[CLAN]!;
    expect(t.memories.at(-1)).toMatchObject({ kind: 'gift', weight: PARLEY_CLAN_CAP });
    expect(t.feeling).toBe(PARLEY_CLAN_CAP);
    expect(next.clans.truth[other]!.memories).toEqual([]);
  });

  it('a negative weight on a memory kind still lands: the kind carries the direction', () => {
    const { s, o } = parleyGame();
    const [a] = parseJudgement(verdict({ clan: { kind: 'insult', weight: -99 } }), [o], s);
    const next = reduce(s, a!);
    expect(next.pending.some((p) => p.parley)).toBe(false);
    const t = next.clans.truth[CLAN]!;
    expect(t.memories.at(-1)).toMatchObject({ kind: 'insult', weight: PARLEY_CLAN_CAP });
    expect(t.feeling).toBeLessThan(0);
    expect(next.clans.truth[other]!.memories).toEqual([]);
  });

  it('ignores a clan effect that arrives on an ordinary judged action', () => {
    const { s } = parleyGame();
    const next = reduce(s, {
      type: 'judged',
      characterId: s.characters[0]!.id,
      order: 'x',
      outcome: 'success',
      trueEffects: {},
      reportedEffects: {},
      report: 'X: done.',
      clan: { kind: 'gift', weight: 9 },
    });
    expect(next.clans.truth[CLAN]!.memories).toEqual([]);
  });

  it("opens a thread tagged to the parley clan, and ends only that clan's threads", () => {
    const { s, o } = parleyGame();
    const acts = parseThreadActions(
      verdict({ open_thread: { title: 'Their hostages', stakes: 'They may leave.', size: 5 } }),
      [o],
      s,
    );
    expect(acts[0]).toMatchObject({ type: 'openThread', clanId: CLAN });
    let t = reduce(s, acts[0]!);
    const tid = t.threads![0]!.id;
    expect(t.threads![0]!.clanId).toBe(CLAN);
    t.threads![0]!.clanId = other;
    const [end] = parseJudgement(verdict({ end_thread: tid }), [o], t);
    expect(end!.endThreadId).toBeUndefined();
    t.threads![0]!.clanId = CLAN;
    const [ok] = parseJudgement(verdict({ end_thread: tid }), [o], t);
    expect(ok!.endThreadId).toBe(tid);
    t = reduce(t, ok!);
    expect(t.threads![0]!.status).toBe('resolved');
  });

  it('the judge prompt shows the persona and the cap for a parley matter', () => {
    const { s, o } = parleyGame();
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 50 }]);
    expect(prompt).toContain('PARLEY');
    expect(prompt).toContain(`-${PARLEY_CLAN_CAP} to ${PARLEY_CLAN_CAP}`);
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

describe('judge prompt for a thread-caused parley', () => {
  it('carries the thread title and stakes', () => {
    const { s, p } = threadParleyState();
    const o: FreeOrder = {
      id: 'fo7',
      turn: s.turn,
      advisorId: s.characters[0]!.id,
      matterId: p.instanceId,
      ownCourse: true,
      instructions: 'Free the hostage and give meat.',
    };
    const prompt = buildJudgePrompt(s, [{ order: o, fortune: 40 }]);
    expect(prompt).toContain('Hostages at their fire');
    expect(prompt).toContain('They will harm the hostage');
  });
});
