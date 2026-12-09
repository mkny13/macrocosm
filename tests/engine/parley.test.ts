import { describe, expect, it } from 'vitest';
import { LEGACY_CLANS as CLANS, getBriefing } from '../../src/content/index.ts';
import { eligible } from '../../src/engine/briefings.ts';
import { makeCharacter } from '../../src/engine/characters.ts';
import { clanFeelingWords } from '../../src/engine/clans.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import {
  askToMeetStep,
  openParley,
  PARLEY_COOLDOWN,
  parleyAllowed,
  parleyBriefingId,
  parleyRng,
  parleyThread,
  settleParley,
} from '../../src/engine/parley.ts';
import { Rng } from '../../src/engine/rng.ts';
import { fireThreads } from '../../src/engine/threads.ts';
import type { Action, GameState, Pending } from '../../src/engine/types.ts';
import { withRaider } from './withRaider.ts';

const CLAN = CLANS.find((c) => c.id !== 'ash')!;

function setup(seed = 7): GameState {
  const s = newGame(seed, { clanCount: 4 });
  const rng = Rng.fromSeed(seed + 1);
  for (const office of ['speaker', 'elder'] as const) {
    if (!s.characters.some((c) => c.office === office && c.alive)) {
      s.characters.push(makeCharacter(rng, s, office));
      s.nextId++;
    }
  }
  s.clans.truth = {
    [CLAN.id]: { placeId: s.world.here, size: 20, feeling: -40, memories: [] },
  };
  s.clans.met = [CLAN.id];
  s.pending = [];
  s.flags.push('stranger-contact');
  return s;
}

const parleys = (s: GameState): Pending[] => s.pending.filter((p) => p.parley);
const meet = (s: GameState): GameState => reduce(s, { type: 'meetClan', clanId: CLAN.id });

describe('parley content', () => {
  it('has a briefing per clan with the five offline options, never drawn at random', () => {
    const b = getBriefing(parleyBriefingId(CLAN.id));
    expect(b.options.map((o) => o.id)).toEqual(['offer', 'demand', 'ask', 'marriage', 'leave']);
    expect(b.clanId).toBe(CLAN.id);
    const s = setup();
    s.clans.met = [CLAN.id];
    expect(eligible(s, b)).toBe(false);
  });
});

describe('parley triggers', () => {
  it('(c) the chief orders a meet with a near, met clan', () => {
    const s = meet(setup());
    expect(parleys(s)).toHaveLength(1);
    expect(parleys(s)[0]!.parley).toMatchObject({ clanId: CLAN.id, cause: 'ordered' });
    expect(parleys(s)[0]!.briefingId).toBe(parleyBriefingId(CLAN.id));
  });

  it('refuses the order for a clan that is not met or unknown', () => {
    const unmet = setup();
    unmet.clans.met = [];
    expect(meet(unmet)).toBe(unmet);
    const unknown = setup();
    expect(reduce(unknown, { type: 'meetClan', clanId: 'nobody' })).toBe(unknown);
  });

  it('refuses a clan-initiated meet for a clan well away from the band', () => {
    const s = setup();
    s.clans.truth[CLAN.id]!.placeId = '__nowhere__';
    expect(openParley(s, CLAN.id, 'asked')).toBe(false);
    expect(parleys(s)).toHaveLength(0);
  });

  it('an ordered meet with a clan that moved away opens, then finds no one (#284)', () => {
    const s = setup();
    s.clans.truth[CLAN.id]!.placeId = '__nowhere__';
    const opened = meet(s);
    expect(opened).not.toBe(s);
    expect(parleys(opened)[0]!.parley).toMatchObject({ clanId: CLAN.id, emptyMeet: true });
    expect(opened.clans.parleyed?.[CLAN.id]).toBe(opened.turn);
    expect(parleyAllowed(opened, CLAN.id)).toBe(false);
  });

  it('an empty meet logs the discovery, corrects belief, applies no clan effects (#284)', () => {
    const s = setup(11);
    s.clans.truth[CLAN.id]!.placeId = '__nowhere__';
    s.clans.believed[CLAN.id] = {
      placeId: s.world.here,
      sizeGuess: 20,
      mood: 'wary',
      lastHeard: 0,
    };
    let t = meet(s);
    const p = parleys(t)[0]!;
    const speaker = t.characters.find((c) => c.office === 'speaker')!;
    t = reduce(t, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: 'demand', delegateId: speaker.id },
    });
    t = reduce(t, { type: 'endSeason' });
    expect(t.log.some((e) => e.text.includes('found their camp empty'))).toBe(true);
    expect(t.clans.believed[CLAN.id]!.placeId).toBe('__nowhere__');
    expect(t.clans.truth[CLAN.id]!.memories).toEqual([]);
    expect(parleys(t)).toHaveLength(0);
  });

  it('(a) a thread tagged with a clan fires into a parley', () => {
    const s = setup();
    const ok = reduce(s, {
      type: 'openThread',
      title: 'Hostages at their fire',
      stakes: 'They may grow angry.',
      size: 4,
      about: [s.characters[0]!.id],
      clanId: CLAN.id,
    } as Action);
    const t = ok.threads![0]!;
    expect(t.clanId).toBe(CLAN.id);
    t.clock.filled = t.clock.size;
    fireThreads(ok);
    expect(parleys(ok)).toHaveLength(1);
    expect(parleys(ok)[0]!.parley).toMatchObject({ clanId: CLAN.id, cause: 'thread' });
    // The thread stays open to the player's answer: it is not resolved by merely firing.
    expect(t.status).toBe('fired');
  });

  it('(a) answering the meet resolves its thread; ignoring it costs the penalty', () => {
    const open = () => {
      const s = setup();
      s.resources.food = 100;
      s.believed.food = 100;
      const ok = reduce(s, {
        type: 'openThread',
        title: 'Hostages at their fire',
        stakes: 'They may grow angry.',
        size: 4,
        about: [s.characters[0]!.id],
        clanId: CLAN.id,
        penalty: { resources: { food: -7 } },
      } as Action);
      ok.threads![0]!.clock.filled = ok.threads![0]!.clock.size;
      fireThreads(ok);
      return ok;
    };
    // Ignored: the thread bites and the meet is gone.
    const ignored = reduce(open(), { type: 'endSeason' });
    expect(ignored.threads![0]!.status).toBe('resolved');
    expect(ignored.log.some((e) => e.text.includes('Left unanswered'))).toBe(true);
    // Leaving without addressing the stakes is no answer: the penalty still bites.
    const orderOpt = (optionId: string) => {
      let s = open();
      const p = parleys(s)[0]!;
      const speaker = s.characters.find((c) => c.office === 'speaker')!;
      s = reduce(s, {
        type: 'order',
        order: { instanceId: p.instanceId, optionId, delegateId: speaker.id },
      });
      return reduce(s, { type: 'endSeason' });
    };
    const left = orderOpt('leave');
    expect(left.threads![0]!.status).toBe('resolved');
    expect(left.log.some((e) => e.text.includes('Left unanswered'))).toBe(true);
    expect(left.pending.some((q) => q.parley)).toBe(false);
    // Speaking with them answers it: no penalty.
    const talked = orderOpt('ask');
    expect(talked.threads![0]!.status).toBe('resolved');
    expect(talked.log.some((e) => e.text.includes('Left unanswered'))).toBe(false);
  });

  it('(a) a thread about an unmet clan keeps its normal come-back', () => {
    const s = setup();
    s.clans.met = [];
    const ok = reduce(s, {
      type: 'openThread',
      title: 'A rumour',
      stakes: 'It spreads.',
      size: 4,
      about: [s.characters[0]!.id],
      clanId: CLAN.id,
    } as Action);
    const t = ok.threads![0]!;
    expect(t.clanId).toBeUndefined();
    t.clock.filled = t.clock.size;
    fireThreads(ok);
    expect(parleys(ok)).toHaveLength(0);
    expect(ok.pending.some((p) => p.threadId === t.id)).toBe(true);
  });

  it('(b) a met clan near the band sometimes asks to meet, and only near ones', () => {
    let asked = 0;
    for (let turn = 0; turn < 200; turn++) {
      const s = setup();
      s.turn = turn;
      askToMeetStep(s, parleyRng(s.seed, s.turn));
      asked += parleys(s).length;
      for (const p of parleys(s)) expect(p.parley!.cause).toBe('asked');
    }
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThan(100);
    const far = setup();
    far.clans.truth[CLAN.id]!.placeId = '__nowhere__';
    for (let turn = 0; turn < 100; turn++) {
      far.turn = turn;
      askToMeetStep(far, parleyRng(far.seed, turn));
    }
    expect(parleys(far)).toHaveLength(0);
  });
});

describe('parley cooldown', () => {
  it('records a clan-requested parley in its season and waits four seasons before another', () => {
    // No coups: organic growth (#382) shifts this idle band's trajectory into one before the cooldown ends.
    const calm = (st: GameState) => {
      for (const c of st.characters) {
        c.traits.loyalty = 100;
        c.plotting = 0;
      }
      return st;
    };
    let s = withRaider(newGame(57, { clanCount: 4 }));
    while (s.turn < 20 && s.status.kind === 'playing' && !parleys(s).length) {
      s = reduce(calm(s), { type: 'endSeason' });
    }
    const first = parleys(s)[0];
    expect(first?.parley?.cause).toBe('asked');
    const clanId = first!.parley!.clanId;
    const firstTurn = s.turn;
    expect(first!.turn).toBe(firstTurn);
    expect(s.clans.parleyed?.[clanId]).toBe(firstTurn);

    for (let turn = firstTurn + 1; turn <= firstTurn + PARLEY_COOLDOWN; turn++) {
      if (turn === firstTurn + PARLEY_COOLDOWN - 1) {
        const withoutCooldown = structuredClone(s);
        withoutCooldown.clans.parleyed![clanId] = firstTurn - 1;
        const early = reduce(calm(withoutCooldown), { type: 'endSeason' });
        expect(parleys(early).some((p) => p.parley?.clanId === clanId)).toBe(true);
      }
      s = reduce(calm(s), { type: 'endSeason' });
      expect(s.turn).toBe(turn);
      if (turn < firstTurn + PARLEY_COOLDOWN) {
        expect(parleys(s).some((p) => p.parley?.clanId === clanId)).toBe(false);
      } else {
        expect(
          parleys(s).some((p) => p.parley?.clanId === clanId && p.parley.cause === 'asked'),
        ).toBe(true);
      }
    }
  });

  it('does not open a second parley for one clan while one is pending or cooling', () => {
    const first = meet(setup());
    expect(meet(first)).toBe(first);
    expect(parleys(first)).toHaveLength(1);
    const cooling = { ...first, pending: [] } as GameState;
    expect(meet(cooling)).toBe(cooling);
    cooling.turn += PARLEY_COOLDOWN - 1;
    expect(meet(cooling)).toBe(cooling);
    const later = { ...cooling, turn: cooling.turn + 1 } as GameState;
    expect(parleys(meet(later))).toHaveLength(1);
  });

  it('is kept per clan', () => {
    const s = setup();
    const other = CLANS.find((c) => c.id !== 'ash' && c.id !== CLAN.id)!;
    s.clans.truth[other.id] = { placeId: s.world.here, size: 10, feeling: 0, memories: [] };
    s.clans.met = [CLAN.id, other.id];
    const a = meet(s);
    const b = reduce(a, { type: 'meetClan', clanId: other.id });
    expect(parleys(b)).toHaveLength(2);
  });
});

describe('offline parley options', () => {
  const expectedKind: Record<string, string | undefined> = {
    offer: 'gift',
    demand: 'insult',
    marriage: 'marriage',
  };
  for (const optionId of ['offer', 'demand', 'ask', 'marriage', 'leave']) {
    it(`"${optionId}" can be ordered through reduce and settles at season's end, deterministically`, () => {
      const run = () => {
        let s = meet(setup(11));
        const p = parleys(s)[0]!;
        const speaker = s.characters.find((c) => c.office === 'speaker')!;
        s = reduce(s, {
          type: 'order',
          order: { instanceId: p.instanceId, optionId, delegateId: speaker.id },
        });
        expect(s.orders.some((o) => o.instanceId === p.instanceId)).toBe(true);
        return reduce(s, { type: 'endSeason' });
      };
      const a = run();
      const b = run();
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(parleys(a)).toHaveLength(0);
      const res = a.resolutions.find((r) => r.briefingId === parleyBriefingId(CLAN.id));
      expect(res).toBeDefined();
      const kind = expectedKind[optionId];
      if (optionId === 'leave') expect(a.clans.truth[CLAN.id]!.memories).toEqual([]);
      if (kind && res!.outcome !== 'failure' && !res!.diverted && !res!.misunderstood)
        expect(a.clans.truth[CLAN.id]!.memories.some((m) => m.kind === kind)).toBe(true);
    });
  }
});

function lieAbout(s: GameState, delegateId: string, toldMood: string) {
  return {
    turn: 0,
    instanceId: 'clanrep0-x',
    briefingId: `clan-report:${CLAN.id}`,
    orderedOptionId: 'report',
    executedOptionId: 'report',
    delegateId,
    misunderstood: false,
    diverted: false,
    outcome: 'failure' as const,
    reportedOutcome: 'success' as const,
    lied: true,
    trueEffects: {},
    reportedEffects: {},
    exposed: false,
    clanReport: {
      clanId: CLAN.id,
      truth: { mood: 'hostile', size: 20, placeId: s.world.here },
      told: { mood: toldMood, size: 20, placeId: s.world.here },
    },
  };
}

describe('gap reveal', () => {
  it('does not blame a truthful mood when the meet changes it and only the place was false', () => {
    let s = setup(11);
    s.clans.truth[CLAN.id]!.feeling = -20;
    const speaker = s.characters.find((c) => c.office === 'speaker')!;
    speaker.perceived.honesty = 80;
    const report = lieAbout(s, speaker.id, 'wary');
    report.clanReport.truth.mood = 'wary';
    report.clanReport.told.placeId = '__elsewhere__';
    s.resolutions.push(report);
    s = meet(s);
    const p = parleys(s)[0]!;
    s = reduce(s, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: 'demand', delegateId: speaker.id },
    });
    s = reduce(s, { type: 'endSeason' });
    const meeting = s.resolutions.find((r) => r.instanceId === p.instanceId)!;
    expect(meeting.trueEffects.clan?.kind).toBe('insult');
    expect(clanFeelingWords(s.clans.truth[CLAN.id]!.feeling)).toBe('cold');
    expect(s.resolutions.find((r) => r.instanceId === report.instanceId)!.exposed).toBe(false);
    expect(s.characters.find((c) => c.id === speaker.id)!.perceived.honesty).toBe(80);
    expect(
      s.log.some((e) => e.kind === 'census' && e.text.includes('had told you otherwise')),
    ).toBe(false);
    expect(s.clans.believed[CLAN.id]!.mood).toBe('cold');
  });

  it('does not blame a truthful size after the clan changes size and only the place was false', () => {
    const s = setup();
    const speaker = s.characters.find((c) => c.office === 'speaker')!;
    speaker.perceived.honesty = 80;
    const report = lieAbout(s, speaker.id, 'cold');
    report.clanReport.truth.mood = 'cold';
    report.clanReport.told.placeId = '__elsewhere__';
    s.resolutions.push(report);
    s.clans.truth[CLAN.id]!.size = 10;

    settleParley(s, { clanId: CLAN.id, cause: 'ordered' });

    expect(report.exposed).toBe(false);
    expect(speaker.perceived.honesty).toBe(80);
    expect(
      s.log.some((e) => e.kind === 'census' && e.text.includes('had told you otherwise')),
    ).toBe(false);
    expect(s.clans.believed[CLAN.id]!.sizeGuess).toBe(10);
  });

  it.each(['mood', 'size'] as const)(
    'still exposes a false %s when it contradicts the clan now',
    (field) => {
      const s = setup();
      const speaker = s.characters.find((c) => c.office === 'speaker')!;
      speaker.perceived.honesty = 80;
      const report = lieAbout(s, speaker.id, field === 'mood' ? 'wary' : 'cold');
      report.clanReport.truth.mood = 'cold';
      if (field === 'size') report.clanReport.told.size = 40;
      s.resolutions.push(report);

      settleParley(s, { clanId: CLAN.id, cause: 'ordered' });

      expect(report.exposed).toBe(true);
      expect(speaker.perceived.honesty).toBe(65);
      expect(
        s.log.some((e) => e.kind === 'census' && e.text.includes('had told you otherwise')),
      ).toBe(true);
    },
  );

  it('names the speaker when the chief heard what their past report hid', () => {
    let s = setup(21);
    const speaker = s.characters.find((c) => c.office === 'speaker')!;
    speaker.perceived.honesty = 80;
    s.resolutions.push({
      turn: 0,
      instanceId: 'clanrep0-x',
      briefingId: `clan-report:${CLAN.id}`,
      orderedOptionId: 'report',
      executedOptionId: 'report',
      delegateId: speaker.id,
      misunderstood: false,
      diverted: false,
      outcome: 'failure',
      reportedOutcome: 'success',
      lied: true,
      trueEffects: {},
      reportedEffects: {},
      exposed: false,
      clanReport: {
        clanId: CLAN.id,
        truth: { mood: 'hostile', size: 20, placeId: s.world.here },
        told: { mood: 'wary', size: 20, placeId: s.world.here },
      },
    });
    s = meet(s);
    const p = parleys(s)[0]!;
    s = reduce(s, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: 'ask', delegateId: speaker.id },
    });
    s = reduce(s, { type: 'endSeason' });
    const line = s.log.find((e) => e.kind === 'census' && e.text.includes(speaker.name));
    expect(line?.text).toContain(CLAN.chief.name);
    expect(line?.text).toContain('wary');
    expect(s.resolutions.find((r) => r.instanceId === 'clanrep0-x')!.exposed).toBe(true);
    expect(s.characters.find((c) => c.id === speaker.id)!.perceived.honesty).toBeLessThan(80);
  });

  it('says nothing when the chief leaves without speaking', () => {
    let s = setup(23);
    const speaker = s.characters.find((c) => c.office === 'speaker')!;
    s.resolutions.push(lieAbout(s, speaker.id, 'wary'));
    s = meet(s);
    const p = parleys(s)[0]!;
    s = reduce(s, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: 'leave', delegateId: speaker.id },
    });
    s = reduce(s, { type: 'endSeason' });
    expect(s.log.some((e) => e.kind === 'census' && e.text.includes(CLAN.chief.name))).toBe(false);
    expect(s.resolutions.find((r) => r.instanceId === 'clanrep0-x')!.exposed).toBe(false);
  });

  describe('judged own-way order (#262)', () => {
    const judgedOrder = (s: GameState, left?: boolean): GameState => {
      const p = parleys(s)[0]!;
      const speaker = s.characters.find((c) => c.office === 'speaker')!;
      return reduce(s, {
        type: 'judged',
        characterId: speaker.id,
        matterId: p.instanceId,
        order: 'Rise and walk out without a word.',
        outcome: 'success',
        trueEffects: {},
        reportedEffects: {},
        report: 'You walked out.',
        ...(left === undefined ? {} : { left }),
      } as Action);
    };
    const lyingSetup = (seed: number) => {
      let s = setup(seed);
      const speaker = s.characters.find((c) => c.office === 'speaker')!;
      speaker.perceived.honesty = 80;
      s.resolutions.push(lieAbout(s, speaker.id, 'wary'));
      s = meet(s);
      return { s, speaker };
    };

    it('walking away does not expose the speaker or refresh belief', () => {
      const { s: s0, speaker } = lyingSetup(31);
      const believedBefore = JSON.stringify(s0.clans.believed[CLAN.id]);
      const s = judgedOrder(s0, true);
      expect(s.pending.some((q) => q.parley)).toBe(false);
      expect(s.log.some((e) => e.kind === 'census' && e.text.includes(CLAN.chief.name))).toBe(
        false,
      );
      expect(s.resolutions.find((r) => r.instanceId === 'clanrep0-x')!.exposed).toBe(false);
      expect(s.characters.find((c) => c.id === speaker.id)!.perceived.honesty).toBe(80);
      expect(JSON.stringify(s.clans.believed[CLAN.id])).toBe(believedBefore);
    });

    it('speaking without the flag still exposes the lie', () => {
      const { s: s0, speaker } = lyingSetup(32);
      const s = judgedOrder(s0);
      expect(s.resolutions.find((r) => r.instanceId === 'clanrep0-x')!.exposed).toBe(true);
      expect(s.characters.find((c) => c.id === speaker.id)!.perceived.honesty).toBeLessThan(80);
    });

    it('walking away bites a fired clan thread instead of resolving it', () => {
      let s = setup();
      s.resources.food = 100;
      s.believed.food = 100;
      s = reduce(s, {
        type: 'openThread',
        title: 'Hostages at their fire',
        stakes: 'They may grow angry.',
        size: 4,
        about: [s.characters[0]!.id],
        clanId: CLAN.id,
        penalty: { resources: { food: -7 } },
      } as Action);
      s.threads![0]!.clock.filled = s.threads![0]!.clock.size;
      fireThreads(s);
      const threadId = s.threads![0]!.id;
      const left = reduce(judgedOrder(s, true), { type: 'endSeason' });
      expect(left.log.some((e) => e.text.includes('Left unanswered'))).toBe(true);
      const spoke = reduce(judgedOrder(s), { type: 'endSeason' });
      expect(spoke.log.some((e) => e.text.includes('Left unanswered'))).toBe(false);
      expect(threadId).toBeTruthy();
    });
  });

  it('does not invent a contradiction when the clan has since come round to what was told', () => {
    let s = setup(24);
    const speaker = s.characters.find((c) => c.office === 'speaker')!;
    speaker.perceived.honesty = 80;
    // Told "warm" long ago when it was hostile; the clan is truly warm now.
    s.clans.truth[CLAN.id]!.feeling = 40;
    s.resolutions.push(lieAbout(s, speaker.id, 'warm'));
    s = meet(s);
    const p = parleys(s)[0]!;
    s = reduce(s, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: 'ask', delegateId: speaker.id },
    });
    s = reduce(s, { type: 'endSeason' });
    expect(s.log.some((e) => e.kind === 'census' && e.text.includes(CLAN.chief.name))).toBe(false);
    expect(s.characters.find((c) => c.id === speaker.id)!.perceived.honesty).toBe(80);
  });

  it('says nothing when the speaker told the truth', () => {
    let s = setup(22);
    const speaker = s.characters.find((c) => c.office === 'speaker')!;
    s = meet(s);
    const p = parleys(s)[0]!;
    s = reduce(s, {
      type: 'order',
      order: { instanceId: p.instanceId, optionId: 'ask', delegateId: speaker.id },
    });
    s = reduce(s, { type: 'endSeason' });
    expect(s.log.some((e) => e.kind === 'census' && e.text.includes(CLAN.chief.name))).toBe(false);
  });
});

describe('old saves', () => {
  it('load without the new fields', async () => {
    const { upgradeSave } = await import('../../src/engine/save.ts');
    const s = newGame(5);
    const loaded = upgradeSave(JSON.parse(JSON.stringify(s)));
    expect(loaded).not.toBeNull();
    const withParley = meet(setup());
    expect(upgradeSave(JSON.parse(JSON.stringify(withParley)))).not.toBeNull();
  });
});

describe('parleyThread', () => {
  it('finds the fired thread a thread-caused meet comes of, and nothing for other meets', () => {
    const s = setup();
    const ok = reduce(s, {
      type: 'openThread',
      title: 'Hostages at their fire',
      stakes: 'They will harm the hostage',
      size: 4,
      about: [s.characters[0]!.id],
      clanId: CLAN.id,
    } as Action);
    ok.threads![0]!.clock.filled = ok.threads![0]!.clock.size;
    fireThreads(ok);
    const p = parleys(ok)[0]!;
    expect(parleyThread(ok, p)?.title).toBe('Hostages at their fire');
    const plain = meet(setup());
    expect(parleyThread(plain, parleys(plain)[0]!)).toBeUndefined();
  });
});
