import { describe, expect, it } from 'vitest';
import { getBriefing, INTERRUPTIONS } from '../../src/content/index.ts';
import { interruptionLineSchema } from '../../src/content/schema.ts';
import {
  INTERRUPTION_MIN_GAP,
  interruptionDue,
  newGame,
  reduce,
  THREAD_BRIEFING,
  upgradeSave,
} from '../../src/engine/index.ts';
import type { GameState, Thread } from '../../src/engine/types.ts';
import { withRaider } from './withRaider.ts';

// Mid-season interruptions (#172): a thread near its end breaks into the talk.

const thread = (id: string, filled: number, size = 6, opened = 0): Thread => ({
  id,
  title: `The matter of ${id}`,
  stakes: 'It will cost the camp if left.',
  about: [],
  opened,
  clock: { filled, size },
  status: 'open',
  penalty: { resources: { cohesion: -3 } },
  escalations: 0,
});

/** Ends seasons, keeping a thread at the given clock so a source always exists. */
function run(seed: number, seasons: number, keep: (s: GameState) => Thread[]) {
  let s: GameState = { ...newGame(seed) };
  const planned: { turn: number; threadId: string; text: string }[] = [];
  for (let i = 0; i < seasons && s.status.kind === 'playing'; i++) {
    s = { ...s, threads: keep(s) };
    s = reduce(s, { type: 'endSeason' });
    // A coup now stops the clock until the chief answers it (#259); this harness always bargains.
    const crisis = s.pending.find((p) => p.crisis);
    if (crisis)
      s = reduce(s, { type: 'answerCrisis', instanceId: crisis.instanceId, choice: 'bargain' });
    if (s.interruption) {
      planned.push(s.interruption);
      s = reduce(s, { type: 'interrupt' });
    }
  }
  return { s, planned };
}

const stirring = () => [thread('t-a', 3)];

describe('interruptions (#172)', () => {
  it('ships valid lines, each naming the thread once', () => {
    expect(INTERRUPTIONS.length).toBeGreaterThanOrEqual(3);
    for (const l of INTERRUPTIONS) expect(interruptionLineSchema.safeParse(l).success).toBe(true);
    expect(interruptionLineSchema.safeParse('No thread named in this line at all.').success).toBe(
      false,
    );
  });

  it('the same seed plans the same interruptions', () => {
    const a = run(11, 30, stirring);
    const b = run(11, 30, stirring);
    expect(a.planned.length).toBeGreaterThan(0);
    expect(a.planned).toEqual(b.planned);
  });

  it('is rare: never two within the minimum gap, and within a band over many seasons', () => {
    let total = 0;
    let seasons = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { planned, s } = run(seed, 24, stirring);
      seasons += s.turn;
      total += planned.length;
      for (let i = 1; i < planned.length; i++)
        expect(planned[i]!.turn - planned[i - 1]!.turn).toBeGreaterThanOrEqual(
          INTERRUPTION_MIN_GAP,
        );
    }
    const perHundred = Math.round((total * 100) / seasons);
    expect(perHundred).toBeGreaterThanOrEqual(8);
    expect(perHundred).toBeLessThanOrEqual(30);
  });

  it('every interruption names an open thread near its end, close before stirring', () => {
    const keep = () => [thread('t-quiet', 0), thread('t-stir', 2), thread('t-close', 4)];
    const { planned } = run(5, 40, keep);
    expect(planned.length).toBeGreaterThan(0);
    for (const p of planned) {
      expect(p.threadId).toBe('t-close');
      expect(p.text).toContain('The matter of t-close');
      expect(p.text).not.toContain('{thread}');
    }
  });

  it('with no source there is no interruption, and the rng is untouched', () => {
    const quiet = run(5, 30, () => [thread('t-quiet', 0)]);
    expect(quiet.planned).toEqual([]);
    const none = run(5, 30, () => [{ ...thread('t-gone', 5), status: 'resolved' }]);
    expect(none.planned).toEqual([]);
    // A game with only ended threads draws exactly as one with none.
    let a: GameState = newGame(9);
    let b: GameState = { ...newGame(9), threads: [{ ...thread('t-x', 2), status: 'faded' }] };
    for (let i = 0; i < 6; i++) {
      a = reduce(a, { type: 'endSeason' });
      b = reduce(b, { type: 'endSeason' });
    }
    expect(b.rng).toEqual(a.rng);
  });

  it('breaking in brings the thread back now as a matter, logged, to answer this season', () => {
    let g: GameState = { ...withRaider(newGame(3)) };
    for (let i = 0; i < 60 && !g.interruption; i++)
      g = reduce({ ...g, threads: stirring() }, { type: 'endSeason' });
    expect(g.interruption).toBeDefined();
    const text = interruptionDue(g)!;
    expect(text).toBe(g.interruption!.text);
    const after = reduce(g, { type: 'interrupt' });
    const t = after.threads!.find((x) => x.id === 't-a')!;
    expect(t.status).toBe('fired');
    const p = after.pending.find((x) => x.threadId === 't-a')!;
    expect(p.briefingId).toBe(THREAD_BRIEFING);
    expect(p.interrupted).toBe(true);
    expect(after.interruption).toBeUndefined();
    expect(after.lastInterruption).toBe(after.turn);
    expect(after.log.some((l) => l.text === text)).toBe(true);
    // Only once.
    expect(reduce(after, { type: 'interrupt' })).toBe(after);
    // Left unanswered, it costs at the season's end like any thread come back.
    const next = reduce(after, { type: 'endSeason' });
    expect(next.threads!.find((x) => x.id === 't-a')!.status).toBe('resolved');
  });

  it('the first order of a season lets it break in', () => {
    let g: GameState = { ...withRaider(newGame(3)) };
    for (let i = 0; i < 60 && !g.interruption; i++)
      g = reduce({ ...g, threads: stirring() }, { type: 'endSeason' });
    const p = g.pending.find((x) => !x.threadId && !x.candidates)!;
    const optionId = (p.options ?? getBriefing(p.briefingId).options)[0]!.id;
    const delegateId = g.characters.find((c) => c.alive)!.id;
    const after = reduce(g, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId, delegateId },
    });
    expect(after.orders.some((o) => o.instanceId === p.instanceId)).toBe(true);
    expect(after.pending.some((x) => x.interrupted)).toBe(true);
    expect(after.interruption).toBeUndefined();
  });

  it('an interruption that never broke in is forgotten at the season end', () => {
    let g: GameState = { ...withRaider(newGame(3)) };
    for (let i = 0; i < 60 && !g.interruption; i++)
      g = reduce({ ...g, threads: stirring() }, { type: 'endSeason' });
    const turn = g.turn;
    const next = reduce({ ...g, threads: [thread('t-a', 0)] }, { type: 'endSeason' });
    expect(next.interruption?.turn ?? -1).not.toBe(turn);
    expect(next.lastInterruption).toBeUndefined();
  });

  it('a title with $ patterns is placed as written', () => {
    const keep = () => [{ ...thread('t-a', 3), title: "The $& and $' debt" }];
    const { planned } = run(11, 30, keep);
    expect(planned.length).toBeGreaterThan(0);
    for (const p of planned) {
      expect(p.text).toContain("The $& and $' debt");
      expect(p.text).not.toContain('{thread}');
    }
  });

  it('old saves load, and saves with an interruption round-trip', () => {
    let g: GameState = { ...withRaider(newGame(3)) };
    for (let i = 0; i < 60 && !g.interruption; i++)
      g = reduce({ ...g, threads: stirring() }, { type: 'endSeason' });
    const back = upgradeSave(JSON.parse(JSON.stringify(g)));
    expect(back?.interruption).toEqual(g.interruption);
    const old = JSON.parse(JSON.stringify(newGame(3)));
    expect(upgradeSave(old)).not.toBeNull();
  });
});
