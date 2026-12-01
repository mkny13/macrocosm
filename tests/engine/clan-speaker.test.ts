import { describe, expect, it } from 'vitest';
import { CLANS, getBriefing } from '../../src/content/index.ts';
import { eligible } from '../../src/engine/briefings.ts';
import { makeCharacter } from '../../src/engine/characters.ts';
import {
  clanContactStep,
  clanFeelingWords,
  clanReportRng,
  clanSeasonRng,
  moveClans,
} from '../../src/engine/clans.ts';
import { pickFactors } from '../../src/engine/compose.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import { resolveStanding } from '../../src/engine/standing.ts';
import type { Character, GameState } from '../../src/engine/types.ts';

const OTHER = CLANS.find((c) => c.id !== 'ash')!.id;

/** A game with a speaker of chosen honesty/fear and one non-Ash clan at the band's own place. */
function setup(seed: number, honesty: number, fear: number, clanId = OTHER): GameState {
  const s = newGame(seed, { clanCount: 4 });
  if (!s.clans.truth[clanId]) {
    s.clans.truth[clanId] = { placeId: s.world.here, size: 20, feeling: -50, memories: [] };
  }
  const rng = Rng.fromSeed(seed + 77);
  let speaker = s.characters.find((c) => c.office === 'speaker');
  if (!speaker) {
    speaker = makeCharacter(rng, s, 'speaker');
    s.nextId += 1;
    s.characters.push(speaker);
  }
  speaker.alive = true;
  speaker.traits.honesty = honesty;
  speaker.fear = fear;
  speaker.motivator = 'kin';
  const t = s.clans.truth[clanId]!;
  t.placeId = s.world.here;
  t.feeling = -50;
  s.clans.met = [clanId];
  // Only this clan, so no other clan is met by the way.
  s.clans.truth = { [clanId]: t };
  return s;
}

const speakerOf = (s: GameState): Character => s.characters.find((c) => c.office === 'speaker')!;

/** How many seasons' reports of a hostile clan came back with a different mood from the truth. */
function mismatches(honesty: number, fear: number, runs = 300): number {
  let n = 0;
  for (let i = 0; i < runs; i++) {
    const s = setup(1000 + i, honesty, fear);
    s.turn = i;
    clanContactStep(s, clanReportRng(s.seed, s.turn));
    const told = s.clans.believed[OTHER]?.mood;
    if (told !== clanFeelingWords(s.clans.truth[OTHER]!.feeling)) n++;
  }
  return n;
}

describe('first contact', () => {
  it('marks an unmet clan met once, sets stranger-contact, and logs it once', () => {
    const s = setup(3, 80, 10);
    s.clans.met = [];
    s.flags = s.flags.filter((f) => f !== 'stranger-contact');
    const before = s.log.length;
    clanContactStep(s, clanReportRng(s.seed, 0));
    expect(s.clans.met).toEqual([OTHER]);
    expect(s.flags.filter((f) => f === 'stranger-contact')).toHaveLength(1);
    expect(s.clans.believed[OTHER]?.lastHeard).toBe(s.turn);
    const lines = s.log
      .slice(before)
      .filter((e) => e.text.includes(CLANS.find((c) => c.id === OTHER)!.name));
    expect(lines).toHaveLength(1);
    clanContactStep(s, clanReportRng(s.seed, 1));
    expect(s.flags.filter((f) => f === 'stranger-contact')).toHaveLength(1);
    expect(
      s.log.slice(before).filter((e) => e.text.includes(CLANS.find((c) => c.id === OTHER)!.name)),
    ).toHaveLength(1);
  });

  it('does not meet a clan that is far away', () => {
    const s = setup(3, 80, 10);
    s.clans.met = [];
    s.clans.truth[OTHER]!.placeId = 'nowhere-near';
    clanContactStep(s, clanReportRng(s.seed, 0));
    expect(s.clans.met).toEqual([]);
  });

  it('lets the outsiders-strangers factor appear afterwards', () => {
    const s = setup(5, 80, 10);
    s.clans.met = [];
    s.flags = s.flags.filter((f) => f !== 'stranger-contact');
    clanContactStep(s, clanReportRng(s.seed, 0));
    const seed = getBriefing('stranger-traders');
    let seen = false;
    for (let i = 0; i < 200 && !seen; i++) {
      seen = pickFactors(s, seed, Rng.fromSeed(i)).some((f) => f.id === 'outsiders-strangers');
    }
    expect(seen).toBe(true);
  });
});

describe('the speaker as a biased channel', () => {
  it('a dishonest, fearful speaker misreports a hostile clan far more than an honest one', () => {
    const liar = mismatches(5, 90);
    const honest = mismatches(100, 0);
    expect(liar).toBeGreaterThan(honest + 50);
    expect(honest).toBe(0);
  });

  it('records report vs truth when the speaker lies, and nothing when they are honest', () => {
    const s = setup(9, 0, 100);
    let lied = false;
    for (let t = 0; t < 40 && !lied; t++) {
      s.turn = t;
      clanContactStep(s, clanReportRng(s.seed, t));
      lied = s.resolutions.some((r) => r.lied && r.briefingId.startsWith('clan-report'));
    }
    expect(lied).toBe(true);
    const r = s.resolutions.find((x) => x.briefingId.startsWith('clan-report'))!;
    expect(r.delegateId).toBe(speakerOf(s).id);
    expect(r.clanReport?.clanId).toBe(OTHER);
    expect(r.clanReport?.told.mood).not.toBe(r.clanReport?.truth.mood);
    const h = setup(9, 100, 0);
    for (let t = 0; t < 40; t++) clanContactStep(h, clanReportRng(h.seed, t));
    expect(h.resolutions.filter((x) => x.briefingId.startsWith('clan-report'))).toHaveLength(0);
  });

  it('with no speaker alive, beliefs go stale', () => {
    const s = setup(4, 100, 0);
    clanContactStep(s, clanReportRng(s.seed, 0));
    const heard = s.clans.believed[OTHER]!.lastHeard;
    speakerOf(s).alive = false;
    s.clans.truth[OTHER]!.feeling = 60;
    s.turn = 8;
    clanContactStep(s, clanReportRng(s.seed, 8));
    expect(s.clans.believed[OTHER]!.lastHeard).toBe(heard);
    expect(s.clans.believed[OTHER]!.mood).toBe(clanFeelingWords(-50));
  });
});

describe('send word', () => {
  function sendWord(optionId: string, seed: number, honesty = 100, divert = false): GameState {
    const s = setup(seed, honesty, 0);
    const sp = speakerOf(s);
    sp.traits.competence = 100;
    sp.traits.loyalty = divert ? 0 : 100;
    sp.traits.ambition = divert ? 100 : 0;
    sp.power = divert ? 100 : 0;
    sp.motivator = divert ? 'wealth' : 'duty';
    const id = `send-word-${OTHER}`;
    s.pending = [{ briefingId: id, instanceId: 'w1', turn: s.turn }];
    s.orders = [{ instanceId: 'w1', optionId, delegateId: sp.id }];
    return reduce(s, { type: 'endSeason' });
  }

  it('is offered only once the clan is met, and only with a speaker', () => {
    const s = setup(2, 80, 10);
    const b = getBriefing(`send-word-${OTHER}`);
    expect(b.title).toContain(CLANS.find((c) => c.id === OTHER)!.name);
    expect(b.options.map((o) => o.id).sort()).toEqual(['gift', 'marriage', 'nothing', 'warning']);
    expect(eligible(s, b)).toBe(true);
    s.clans.met = [];
    expect(eligible(s, b)).toBe(false);
    s.clans.met = [OTHER];
    speakerOf(s).alive = false;
    expect(eligible(s, b)).toBe(false);
  });

  it('a gift raises the clan true feeling and leaves a memory; a warning lowers it', () => {
    let up = 0;
    let down = 0;
    for (let seed = 20; seed < 30; seed++) {
      const g = sendWord('gift', seed);
      const w = sendWord('warning', seed);
      const f = setup(seed, 100, 0).clans.truth[OTHER]!.feeling;
      up += g.clans.truth[OTHER]!.feeling - f;
      down += w.clans.truth[OTHER]!.feeling - f;
      expect(g.clans.truth[OTHER]!.memories.some((m) => m.kind === 'gift')).toBe(true);
    }
    expect(up).toBeGreaterThan(20);
    expect(down).toBeLessThan(up);
  });

  it('a diverted gift lands less than an honest one', () => {
    let honest = 0;
    let diverted = 0;
    for (let seed = 40; seed < 60; seed++) {
      const a = sendWord('gift', seed);
      const b = sendWord('gift', seed, 0, true);
      const base = setup(seed, 100, 0).clans.truth[OTHER]!.feeling;
      honest += a.clans.truth[OTHER]!.feeling - base;
      if (b.resolutions.some((r) => r.briefingId.startsWith('send-word') && r.diverted)) {
        diverted += b.clans.truth[OTHER]!.feeling - base;
      } else diverted += a.clans.truth[OTHER]!.feeling - base;
    }
    expect(diverted).toBeLessThan(honest);
  });

  it('records a negative diverted clan effect through season resolution', () => {
    const seed = 40;
    const after = sendWord('gift', seed, 0, true);
    const resolution = after.resolutions.find((r) => r.briefingId === `send-word-${OTHER}`)!;
    expect(resolution.diverted).toBe(true);
    expect(resolution.trueEffects.clan).toEqual({ kind: 'gift', weight: -2 });
    const baseline = setup(seed, 100, 0);
    moveClans(baseline, clanSeasonRng(baseline.seed, baseline.turn));
    expect(after.clans.truth[OTHER]!.memories).toContainEqual(
      expect.objectContaining({ kind: 'gift', weight: -2 }),
    );
    expect(after.clans.truth[OTHER]!.feeling).toBe(baseline.clans.truth[OTHER]!.feeling - 2);
  });
});

describe('keep-peace-strangers aimed at a clan', () => {
  it('moves that clan true feeling with its outcome', () => {
    let moved = 0;
    for (let seed = 70; seed < 90; seed++) {
      const s = setup(seed, 100, 0);
      const sp = speakerOf(s);
      sp.traits.competence = 100;
      s.standing = [
        {
          id: 'so1',
          directiveId: 'keep-peace-strangers',
          holderId: sp.id,
          since: 0,
          target: OTHER,
        },
      ];
      const before = s.clans.truth[OTHER]!.feeling;
      resolveStanding(s, Rng.fromSeed(seed));
      if (s.clans.truth[OTHER]!.feeling !== before) moved++;
    }
    expect(moved).toBeGreaterThan(10);
  });

  it('is accepted by issueStanding for a met clan and refused for an unmet one', () => {
    const s = setup(6, 80, 10);
    const sp = speakerOf(s);
    const ok = reduce(s, {
      type: 'issueStanding',
      directiveId: 'keep-peace-strangers',
      holderId: sp.id,
      target: OTHER,
    });
    expect(ok.standing?.[0]?.target).toBe(OTHER);
    const bad = reduce(s, {
      type: 'issueStanding',
      directiveId: 'keep-peace-strangers',
      holderId: sp.id,
      target: 'no-such-clan',
    });
    expect(bad.standing ?? []).toHaveLength(0);
  });
});
