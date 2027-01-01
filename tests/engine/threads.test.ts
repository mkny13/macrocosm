import { describe, expect, it } from 'vitest';
import {
  JUDGED_CAP,
  newGame,
  openThreadLimit,
  reduce,
  threadCloseness,
  upgradeSave,
} from '../../src/engine/index.ts';
import type { Action, GameState, Thread } from '../../src/engine/types.ts';

// Open threads with clocks, engine half (#178, part of #170).

const open = (s: GameState, title = 'The bride in the Ash camp', extra: Partial<Action> = {}) =>
  reduce(s, {
    type: 'openThread',
    title,
    stakes: 'If no one fetches her, the Ash clan takes it as an insult.',
    size: 4,
    about: [s.characters[0]!.id],
    ...extra,
  } as Action);

/** A game with exactly `seats` living council members. */
function withSeats(seats: number, seed = 7): GameState {
  const s = structuredClone(newGame(seed));
  const alive = s.characters.filter((c) => c.alive);
  while (s.characters.filter((c) => c.alive).length < seats) {
    const copy = structuredClone(alive[0]!);
    copy.id = `extra${s.characters.length}`;
    s.characters.push(copy);
  }
  let n = s.characters.filter((c) => c.alive).length;
  for (const c of [...s.characters].reverse()) {
    if (n <= seats) break;
    if (c.alive && c.id !== s.characters[0]!.id) {
      c.alive = false;
      n--;
    }
  }
  return s;
}

const endSeasons = (s: GameState, n: number) => {
  let t = s;
  for (let i = 0; i < n && t.status.kind === 'playing'; i++) t = reduce(t, { type: 'endSeason' });
  return t;
};

const setThread = (s: GameState, patch: Partial<Thread>): GameState => ({
  ...s,
  threads: [{ ...s.threads![0]!, ...patch }],
});

describe('open threads', () => {
  it('the limit is 3 at 4 seats, 4 at 6 seats and 5 at 8 seats', () => {
    expect(openThreadLimit(withSeats(4))).toBe(3);
    expect(openThreadLimit(withSeats(6))).toBe(4);
    expect(openThreadLimit(withSeats(8))).toBe(5);
  });

  it('the 4th thread is refused with 4 seats and accepted with 6', () => {
    for (const [seats, ok] of [
      [4, false],
      [6, true],
    ] as const) {
      let t = withSeats(seats);
      for (let i = 0; i < 3; i++) t = open(t, `Lead ${i}`);
      expect(t.threads!.length).toBe(3);
      const fourth = open(t, 'Lead 3');
      if (ok) expect(fourth.threads!.length).toBe(4);
      else expect(fourth).toBe(t);
    }
  });

  it('refuses empty or duplicate titles and unknown or dead advisors; clamps size', () => {
    const s = newGame(7);
    const one = open(s);
    expect(one.threads![0]).toMatchObject({ status: 'open', clock: { filled: 0, size: 4 } });
    expect(open(one)).toBe(one);
    expect(open(s, ' ')).toBe(s);
    expect(open(s, 'x', { about: ['nobody'] } as Partial<Action>)).toBe(s);
    const dead = structuredClone(s);
    dead.characters[0]!.alive = false;
    expect(open(dead)).toBe(dead);
    expect(open(s, 'Big', { size: 99 } as Partial<Action>).threads![0]!.clock.size).toBe(6);
    expect(open(s, 'Small', { size: 1 } as Partial<Action>).threads![0]!.clock.size).toBe(4);
  });

  it('caps a penalty and sets a small default one', () => {
    const s = newGame(7);
    const big = open(s, 'x', {
      penalty: { resources: { food: -999 }, rivalStrength: 999 },
    } as Partial<Action>);
    expect(big.threads![0]!.penalty.resources?.food).toBe(-JUDGED_CAP.food);
    expect(big.threads![0]!.penalty.rivalStrength).toBe(JUDGED_CAP.rivalStrength);
    const plain = open(s);
    expect(Object.values(plain.threads![0]!.penalty.resources ?? {}).some((v) => v < 0)).toBe(true);
  });

  it('closeness is a word by how full the clock is', () => {
    const t = (filled: number, size = 6) => ({ clock: { filled, size } }) as Thread;
    expect(threadCloseness(t(0))).toBe('quiet');
    expect(threadCloseness(t(1))).toBe('quiet');
    expect(threadCloseness(t(2))).toBe('stirring');
    expect(threadCloseness(t(3))).toBe('stirring');
    expect(threadCloseness(t(4))).toBe('close');
  });

  it('same seed and threads tick the same; a different seed can differ', () => {
    const run = (seed: number) =>
      endSeasons(open(newGame(seed), 'A', { size: 6 } as Partial<Action>), 3);
    expect(run(7).threads).toEqual(run(7).threads);
    const filled = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = run(seed).threads?.[0];
      if (t?.status === 'open') filled.add(t.clock.filled);
    }
    expect(filled.size).toBeGreaterThan(1);
  });

  it('tickThread clamps its step to ±2 and the clock to 0..size', () => {
    const s = open(newGame(7));
    const id = s.threads![0]!.id;
    const up = reduce(s, { type: 'tickThread', id, by: 5 });
    expect(up.threads![0]!.clock.filled).toBe(2);
    const down = reduce(s, { type: 'tickThread', id, by: -5 });
    expect(down.threads![0]!.clock.filled).toBe(0);
    expect(reduce(s, { type: 'tickThread', id: 'nope', by: 1 })).toBe(s);
  });

  it('a full clock becomes a matter at the start of the next season', () => {
    const s = setThread(open(newGame(7)), { clock: { filled: 4, size: 4 } });
    const next = reduce(s, { type: 'endSeason' });
    const t = next.threads![0]!;
    expect(t.status).toBe('fired');
    const p = next.pending.find((x) => x.threadId === t.id);
    expect(p).toMatchObject({ briefingId: 'thread', turn: next.turn });
  });

  it('a fired matter left unsettled for a season bites, within caps, and resolves', () => {
    const s = setThread(open(newGame(7)), {
      clock: { filled: 4, size: 4 },
      penalty: { resources: { cohesion: -99 } },
    });
    const fired = reduce(s, { type: 'endSeason' });
    const id = fired.threads![0]!.id;
    const before = fired.resources.cohesion;
    // Compare against the same season with the thread already gone, to isolate the penalty.
    const without: GameState = {
      ...fired,
      threads: [{ ...fired.threads![0]!, status: 'resolved' }],
      pending: fired.pending.filter((p) => p.threadId !== id),
    };
    const after = reduce(fired, { type: 'endSeason' });
    const control = reduce(without, { type: 'endSeason' });
    expect(after.threads![0]!.status).toBe('resolved');
    expect(after.pending.some((p) => p.threadId === id)).toBe(false);
    expect(control.resources.cohesion - after.resources.cohesion).toBeGreaterThan(0);
    // Stored at -99 (set directly, past openThread's cap), it still bites by at most the cap.
    expect(control.resources.cohesion - after.resources.cohesion).toBeLessThanOrEqual(
      JUDGED_CAP.cohesion,
    );
    expect(before).toBeGreaterThan(0);
  });

  it('a judged verdict on a thread matter settles it and resolves the thread', () => {
    const s = setThread(open(newGame(7)), { clock: { filled: 4, size: 4 } });
    const fired = reduce(s, { type: 'endSeason' });
    const p = fired.pending.find((x) => x.threadId)!;
    const after = reduce(fired, {
      type: 'judged',
      characterId: fired.characters[0]!.id,
      matterId: p.instanceId,
      order: 'Fetch her with gifts.',
      outcome: 'success',
      trueEffects: { resources: { cohesion: 2 } },
      reportedEffects: { resources: { cohesion: 2 } },
      report: 'She is home, and the Ash clan is pleased.',
    });
    expect(after.pending.some((x) => x.threadId)).toBe(false);
    expect(after.threads![0]!.status).toBe('resolved');
    // The outcome may still make it grow worse, but not end it twice.
    const id = after.threads![0]!.id;
    const worse = reduce(after, {
      type: 'endThread',
      id,
      outcome: { escalate: { stakes: 'She ran back.', size: 4 } },
    });
    expect(worse.threads![0]).toMatchObject({ status: 'open', escalations: 1 });
    expect(reduce(after, { type: 'endThread', id, outcome: 'faded' })).toBe(after);
  });

  it('an ignored thread may escalate the season after, and only then', () => {
    let s = setThread(open(newGame(7)), { clock: { filled: 4, size: 4 } });
    s = reduce(reduce(s, { type: 'endSeason' }), { type: 'endSeason' });
    const id = s.threads![0]!.id;
    expect(s.threads![0]!.status).toBe('resolved');
    const esc = {
      type: 'endThread',
      id,
      outcome: { escalate: { stakes: 'Worse.', size: 5 } },
    } as const;
    expect(reduce(s, esc).threads![0]!.status).toBe('open');
    const later = reduce(s, { type: 'endSeason' });
    expect(later.status.kind).toBe('playing');
    expect(reduce(later, esc)).toBe(later);
  });

  it('an ignored penalty with no living advisor still moves the rival, capped', () => {
    const base = open(newGame(7), 'x', {
      about: [],
      penalty: { rivalStrength: 99 },
    } as Partial<Action>);
    const s = setThread(base, { status: 'fired' });
    const withPending: GameState = {
      ...s,
      pending: [
        ...s.pending,
        { briefingId: 'thread', instanceId: 'bt', turn: s.turn, threadId: s.threads![0]!.id },
      ],
    };
    const without: GameState = { ...s, threads: [{ ...s.threads![0]!, status: 'resolved' }] };
    const a = reduce(withPending, { type: 'endSeason' });
    const b = reduce(without, { type: 'endSeason' });
    expect(a.rivalStrength - b.rivalStrength).toBe(JUDGED_CAP.rivalStrength);
  });

  it('endThread escalate re-opens with a fresh clock and a bigger, capped penalty', () => {
    const s = setThread(open(newGame(7)), {
      status: 'fired',
      clock: { filled: 4, size: 4 },
      penalty: { resources: { cohesion: -6 } },
    });
    const id = s.threads![0]!.id;
    const up = reduce(s, {
      type: 'endThread',
      id,
      outcome: { escalate: { stakes: 'Now the Ash clan wants blood.', size: 5 } },
    });
    expect(up.threads![0]).toMatchObject({
      status: 'open',
      escalations: 1,
      stakes: 'Now the Ash clan wants blood.',
      clock: { filled: 0, size: 5 },
    });
    expect(up.threads![0]!.penalty.resources?.cohesion).toBe(-JUDGED_CAP.cohesion);
    expect(reduce(s, { type: 'endThread', id, outcome: 'faded' }).threads![0]!.status).toBe(
      'faded',
    );
  });

  it('endThread resolved/faded sets ended so immediate escalation is allowed (#491)', () => {
    const s = open(newGame(7));
    const id = s.threads![0]!.id;
    const resolved = reduce(s, { type: 'endThread', id, outcome: 'resolved' });
    expect(resolved.threads![0]!.status).toBe('resolved');
    expect(resolved.threads![0]!.ended).toBe(resolved.turn);
    const esc = reduce(resolved, {
      type: 'endThread',
      id,
      outcome: { escalate: { stakes: 'Worse.', size: 5 } },
    });
    expect(esc.threads![0]!.status).toBe('open');
    expect(esc.threads![0]!.ended).toBeUndefined();

    const faded = reduce(s, { type: 'endThread', id, outcome: 'faded' });
    expect(faded.threads![0]!.status).toBe('faded');
    expect(faded.threads![0]!.ended).toBe(faded.turn);
  });

  it('saves with threads and without them both load', () => {
    const s = open(newGame(7));
    expect(upgradeSave(JSON.parse(JSON.stringify(s)))?.threads).toEqual(s.threads);
    expect(upgradeSave(JSON.parse(JSON.stringify(newGame(7))))?.threads).toBeUndefined();
  });
});

describe('clan threads (#236)', () => {
  it('carries an optional clan id beside `about`, and refuses a clan not in the game', () => {
    const s = newGame(7, { clanCount: 2 });
    const clan = Object.keys(s.clans.truth)[0]!;
    const t = open(s, 'The bride in the Ash camp', { clan });
    expect(t.threads?.[0]?.clan).toBe(clan);
    expect(t.threads?.[0]?.about).toEqual([s.characters[0]!.id]);
    expect(open(s, 'Another matter', { clan: 'nobody' }).threads ?? []).toHaveLength(0);
  });

  it('threads without a clan keep no clan field', () => {
    const t = open(newGame(7));
    expect(t.threads?.[0]).not.toHaveProperty('clan');
  });
});
