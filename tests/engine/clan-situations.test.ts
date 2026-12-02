import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BRIEFINGS, CLANS, getBriefing, getFactor } from '../../src/content/index.ts';
import {
  applyClanEffect,
  clanFits,
  fill,
  fittingClans,
  newGame,
  pickFactors,
  reduce,
  upgradeSave,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { GameState, Resolution } from '../../src/engine/types.ts';
import { playGame, sensibleBot } from '../../src/sim/bots.ts';

// Clan situations as factors and open threads (#236, part of #231).

const NEIGHBOUR = (s: GameState) => Object.keys(s.clans.truth).find((id) => id !== 'ash')!;

/** A game where `id` is met, believed at the band's place, and described by `mood`. */
function metGame(seed = 5, mood = 'warm'): { s: GameState; id: string } {
  const s = structuredClone(newGame(seed, { clanCount: 4 }));
  const id = NEIGHBOUR(s);
  s.clans.met = [id];
  s.clans.truth[id]!.placeId = s.world.here;
  s.clans.believed[id] = { placeId: s.world.here, sizeGuess: 15, mood, lastHeard: 0 };
  return { s, id };
}

const marriageResolution = (s: GameState, id: string, optionId: string): Resolution => ({
  turn: s.turn,
  instanceId: 'b-test',
  briefingId: 'clan-marriage-offer',
  orderedOptionId: optionId,
  executedOptionId: optionId,
  delegateId: s.characters.find((c) => c.office === 'speaker')?.id ?? s.characters[0]!.id,
  misunderstood: false,
  diverted: false,
  outcome: 'success',
  reportedOutcome: 'success',
  lied: false,
  trueEffects: {},
  reportedEffects: {},
  exposed: false,
  clanId: id,
});

/** Everything the player could read about the neighbours. */
function playerFacingText(s: GameState): string {
  const seen: string[] = [JSON.stringify(s.clans.believed), JSON.stringify(s.log)];
  for (const { title, stakes, about } of s.threads ?? [])
    seen.push(JSON.stringify({ title, stakes, about }));
  for (const r of s.resolutions)
    seen.push(
      JSON.stringify({ report: 'report' in r ? r.report : undefined, clanReport: r.clanReport }),
    );
  for (const p of s.pending) {
    if (p.threadId) {
      seen.push(JSON.stringify(p.threadText ?? ''));
      continue;
    }
    const b = getBriefing(p.briefingId);
    seen.push(fill(b.title, s, undefined, p.clanId), fill(b.body, s, undefined, p.clanId));
    for (const o of p.options ?? b.options) seen.push(fill(o.label, s, undefined, p.clanId));
    for (const f of p.composed?.factors ?? []) seen.push(getFactor(f.id)?.text ?? '');
  }
  return seen.join('\n');
}

describe('neighbour doctrine', () => {
  it('is rolled at the start, stable per seed, and both kinds occur', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const d = newGame(seed).neighbourDoctrine;
      expect(['generosity', 'strength']).toContain(d);
      expect(newGame(seed).neighbourDoctrine).toBe(d);
      kinds.add(d!);
    }
    expect(kinds.size).toBe(2);
  });

  it('the same gift moves feeling more under generosity than under strength', () => {
    const { s, id } = metGame(9);
    const move = (doctrine: 'generosity' | 'strength') => {
      const g = structuredClone(s);
      g.neighbourDoctrine = doctrine;
      const before = g.clans.truth[id]!.feeling;
      applyClanEffect(g, id, { kind: 'gift', weight: 8 });
      return g.clans.truth[id]!.feeling - before;
    };
    expect(move('generosity')).toBeGreaterThan(move('strength'));
  });

  it('shows of strength are the mirror, and no doctrine means no scaling', () => {
    const { s, id } = metGame(9);
    const hit = (d?: 'generosity' | 'strength') => {
      const g = structuredClone(s);
      delete g.neighbourDoctrine;
      if (d) g.neighbourDoctrine = d;
      const before = g.clans.truth[id]!.feeling;
      applyClanEffect(g, id, { kind: 'insult', weight: 8 });
      return before - g.clans.truth[id]!.feeling;
    };
    expect(hit('strength')).toBeGreaterThan(hit('generosity'));
    expect(hit()).toBe(8);
  });

  it('a save without it loads and plays', () => {
    const raw = JSON.parse(JSON.stringify(newGame(21)));
    delete raw.neighbourDoctrine;
    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    let s = loaded!;
    for (let i = 0; i < 6 && s.status.kind === 'playing'; i++) s = reduce(s, { type: 'endSeason' });
    expect(s.turn).toBeGreaterThan(0);
  });

  it('includes thread and resolution text in the player-facing leak guard', () => {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'refuse'));
    const opened = reduce(s, { type: 'openClanThreads' });
    const thread = opened.threads![0]!;
    thread.title = 'thread-title-marker';
    thread.stakes = 'thread-stakes-marker';
    thread.about = ['thread-about-marker'];
    const resolution = {
      ...marriageResolution(s, id, 'refuse'),
      report: 'resolution-report-marker',
      clanReport: {
        clanId: id,
        truth: { mood: 'clan-truth-marker', size: 1, placeId: 'place' },
        told: { mood: 'clan-told-marker', size: 1, placeId: 'place' },
      },
    };
    opened.resolutions.push(resolution);
    const seen = playerFacingText(opened);
    for (const marker of [
      'thread-title-marker',
      'thread-stakes-marker',
      'thread-about-marker',
      'resolution-report-marker',
      'clan-truth-marker',
      'clan-told-marker',
    ])
      expect(seen).toContain(marker);
  });

  it('never leaks into what the player reads: matter text, log or believed clan data', () => {
    for (const doctrine of ['generosity', 'strength'] as const) {
      for (const seed of [3, 9, 21]) {
        let s = structuredClone(newGame(seed, { clanCount: 4 }));
        s.neighbourDoctrine = doctrine;
        const id = NEIGHBOUR(s);
        s.clans.met = [id];
        s.clans.believed[id] = { placeId: s.world.here, sizeGuess: 9, mood: 'warm', lastHeard: 0 };
        s.resolutions.push(marriageResolution(s, id, 'refuse'));
        s = reduce(s, { type: 'openClanThreads' });
        expect(s.threads?.some((thread) => thread.clan === id)).toBe(true);
        s.resolutions = [];
        for (let i = 0; i < 8 && s.status.kind === 'playing'; i++)
          s = reduce(s, { type: 'endSeason' });
        expect(s.threads?.some((thread) => thread.clan === id)).toBe(true);
        expect(s.resolutions.length).toBeGreaterThan(0);
        const seen = playerFacingText(s);
        const text = seen.toLowerCase();
        expect(text).not.toContain('neighbourdoctrine');
        expect(text).not.toMatch(/\bgenerosity\b|\bstrength\b/);
      }
    }
  });
});

describe('clan fits read only what the chief believes', () => {
  it('near, warm, angry follow the believed place and mood, not the truth', () => {
    const { s, id } = metGame(5, 'warm');
    s.clans.truth[id]!.feeling = -90;
    expect(fittingClans(s, 'warm')).toContain(id);
    expect(fittingClans(s, 'angry')).not.toContain(id);
    expect(fittingClans(s, 'near')).toContain(id);
    s.clans.believed[id]!.mood = 'cold';
    s.clans.truth[id]!.feeling = 90;
    expect(fittingClans(s, 'warm')).not.toContain(id);
    expect(fittingClans(s, 'angry')).toContain(id);
  });

  it('an unmet clan fits nothing', () => {
    const { s, id } = metGame(5, 'warm');
    s.clans.met = [];
    for (const fit of ['near', 'warm', 'angry', 'owes', 'you-owe', 'hungry', 'kin'] as const)
      expect(clanFits(s, id, fit)).toBe(false);
  });

  it('owes, you-owe and kin follow clan memories', () => {
    const { s, id } = metGame();
    const mem = (kind: 'gift' | 'debt' | 'marriage') => ({
      id: `m${kind}`,
      kind,
      summary: 'x',
      turn: 0,
      weight: 5,
    });
    expect(clanFits(s, id, 'owes')).toBe(false);
    s.clans.truth[id]!.memories = [mem('gift')];
    expect(clanFits(s, id, 'owes')).toBe(true);
    s.clans.truth[id]!.memories = [mem('debt')];
    expect(clanFits(s, id, 'you-owe')).toBe(true);
    s.clans.truth[id]!.memories = [mem('marriage')];
    expect(clanFits(s, id, 'kin')).toBe(true);
  });

  it('a clan factor binds only a fitting clan, and its pick never carries truth', () => {
    const { s, id } = metGame(5, 'warm');
    const seed = BRIEFINGS.find((b) => b.era === 'tribal' && !b.appointment && !b.clanId)!;
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), (n) => {
        const picks = pickFactors(s, seed, Rng.fromSeed(n));
        for (const p of picks) {
          if (p.id === 'clan-angry' || p.id === 'clan-kin' || p.id === 'clan-owes') return false;
          if (p.id.startsWith('clan-') && p.clanId !== id) return false;
        }
        return true;
      }),
      { numRuns: 60 },
    );
    const seen = new Set<string>();
    for (let n = 1; n < 400; n++)
      for (const p of pickFactors(s, seed, Rng.fromSeed(n))) seen.add(p.id);
    expect(seen.has('clan-warm')).toBe(true);
  });
});

describe('the clan seeds', () => {
  it('five clan seeds exist, each tied to a fit, and are offered only when a clan fits', () => {
    const seeds = BRIEFINGS.filter((b) => b.clanFit);
    expect(seeds.map((b) => b.id).sort()).toEqual([
      'clan-feud-raid',
      'clan-marriage-offer',
      'clan-needs-food',
      'clan-shared-grounds',
      'clan-stolen-hunt',
    ]);
    const { s, id } = metGame(5, 'cold');
    const open = (g: GameState) =>
      Object.fromEntries(
        seeds.map((b) => [b.id, fittingClans(g, b.clanFit!).length > 0 && b.clanFit !== undefined]),
      );
    expect(open(s)['clan-feud-raid']).toBe(true);
    expect(open(s)['clan-marriage-offer']).toBe(false);
    s.clans.believed[id]!.mood = 'warm';
    expect(open(s)['clan-marriage-offer']).toBe(true);
    expect(open(s)['clan-feud-raid']).toBe(false);
  });

  it('a settled clan seed feeds the clan memories', () => {
    const { s, id } = metGame(5, 'warm');
    const speaker = s.characters.find((c) => c.office === 'huntmaster')!;
    s.pending = [{ briefingId: 'clan-shared-grounds', instanceId: 'bx', turn: s.turn, clanId: id }];
    s.orders = [{ instanceId: 'bx', optionId: 'share', delegateId: speaker.id }];
    let found = false;
    for (let seed = 1; seed <= 25 && !found; seed++) {
      const g = structuredClone(s);
      g.seed = seed;
      g.rng = Rng.fromSeed(seed).state();
      const r = reduce(g, { type: 'endSeason' });
      found = r.clans.truth[id]!.memories.length > 0;
    }
    expect(found).toBe(true);
  });
});

describe('clan threads', () => {
  it('asking leave to hunt opens a thread for the clan, while sharing or holding opens none', () => {
    const { s, id } = metGame();
    const speaker = s.characters.find((c) => c.office === 'speaker') ?? s.characters[0]!;
    speaker.office = 'speaker';
    s.resolutions.push({
      ...marriageResolution(s, id, 'ask-leave'),
      briefingId: 'clan-shared-grounds',
      delegateId: speaker.id,
    });

    const t = reduce(s, { type: 'openClanThreads' });
    expect(t.threads).toHaveLength(1);
    expect(t.threads![0]!.clan).toBe(id);
    expect(t.threads![0]!.about).toEqual([speaker.id]);
    const clanName = CLANS.find((clan) => clan.id === id)!.name;
    expect(t.threads![0]!.title).toContain(clanName);
    expect(t.threads![0]!.title).not.toContain('{clan}');

    for (const optionId of ['share', 'hold']) {
      const { s: other, id: otherId } = metGame();
      other.resolutions.push({
        ...marriageResolution(other, otherId, optionId),
        briefingId: 'clan-shared-grounds',
      });
      expect(reduce(other, { type: 'openClanThreads' }).threads ?? []).toHaveLength(0);
    }
  });

  it('a refused marriage opens a thread carrying the clan id and the speaker', () => {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'refuse'));
    const t = reduce(s, { type: 'openClanThreads' });
    expect(t.threads).toHaveLength(1);
    expect(t.threads![0]!.clan).toBe(id);
    expect(t.threads![0]!.status).toBe('open');
    const speaker = s.characters.find((c) => c.office === 'speaker');
    if (speaker) expect(t.threads![0]!.about).toEqual([speaker.id]);
    // asking twice does not open it twice
    expect(reduce(t, { type: 'openClanThreads' }).threads).toHaveLength(1);
  });

  it('an accepted marriage opens nothing', () => {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'accept'));
    expect(reduce(s, { type: 'openClanThreads' }).threads ?? []).toHaveLength(0);
  });

  it('ticks and fires like other threads, and ignoring it is remembered by the clan', () => {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'refuse'));
    let t = reduce(s, { type: 'openClanThreads' });
    t.threads![0]!.clock.filled = t.threads![0]!.clock.size;
    t = reduce(t, { type: 'endSeason' });
    const fired = t.threads!.find((x) => x.clan === id)!;
    expect(['fired', 'resolved']).toContain(fired.status);
    t = reduce(t, { type: 'endSeason' });
    expect(t.threads!.find((x) => x.clan === id)!.status).toBe('resolved');
    expect(t.clans.truth[id]!.memories.length).toBeGreaterThan(0);
  });

  it('settling it later writes a memory', () => {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'refuse'));
    const t = reduce(s, { type: 'openClanThreads' });
    const before = t.clans.truth[id]!.memories.length;
    const done = reduce(t, { type: 'endThread', id: t.threads![0]!.id, outcome: 'resolved' });
    expect(done.threads![0]!.status).toBe('resolved');
    expect(done.clans.truth[id]!.memories.length).toBe(before + 1);
  });

  it('refuses an unknown clan id on the thread', () => {
    const { s } = metGame();
    const t = reduce(s, {
      type: 'openThread',
      title: 'A matter',
      stakes: 'Something.',
      size: 4,
      about: [],
      clan: 'nobody',
    });
    expect(t.threads ?? []).toHaveLength(0);
  });

  it('bots never open clan threads', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { state } = playGame(newGame(seed, { clanCount: 4 }), sensibleBot, seed * 7, 60);
      expect((state.threads ?? []).filter((x) => x.clan)).toHaveLength(0);
    }
  });

  it('a save without thread clan loads and plays', () => {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'refuse'));
    const t = reduce(s, { type: 'openClanThreads' });
    const raw = JSON.parse(JSON.stringify(t));
    delete raw.threads[0].clan;
    delete raw.neighbourDoctrine;
    let g = upgradeSave(raw)!;
    expect(g).not.toBeNull();
    for (let i = 0; i < 5 && g.status.kind === 'playing'; i++) g = reduce(g, { type: 'endSeason' });
    expect(g.turn).toBeGreaterThan(0);
  });
});

describe('every seed is playable offline', () => {
  it('has options with effects and the clan name in its text', () => {
    for (const id of [
      'clan-feud-raid',
      'clan-marriage-offer',
      'clan-needs-food',
      'clan-shared-grounds',
      'clan-stolen-hunt',
    ]) {
      const b = getBriefing(id);
      expect(b.options.length).toBeGreaterThanOrEqual(2);
      expect(`${b.title} ${b.body}`).toContain('{clan}');
    }
  });
});

describe('a returning clan thread can be settled (review fixes)', () => {
  /** A clan thread whose clock has filled and whose matter is waiting. */
  function firedClanThread() {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'refuse'));
    let t = reduce(s, { type: 'openClanThreads' });
    t.threads![0]!.clock.filled = t.threads![0]!.clock.size;
    t = reduce(t, { type: 'endSeason' });
    const thread = t.threads!.find((x) => x.clan === id)!;
    expect(thread.status).toBe('fired');
    return { t, id, thread };
  }

  it('a judged own-way settlement writes the clan memory', () => {
    const { t, id, thread } = firedClanThread();
    const p = t.pending.find((x) => x.threadId === thread.id)!;
    const before = t.clans.truth[id]!.memories.length;
    const done = reduce(t, {
      type: 'judged',
      characterId: t.characters[0]!.id,
      matterId: p.instanceId,
      order: 'Send them a bride-price and an apology',
      outcome: 'success',
      trueEffects: {},
      reportedEffects: {},
      report: 'It is done.',
    });
    expect(done.threads!.find((x) => x.id === thread.id)!.status).toBe('resolved');
    expect(done.clans.truth[id]!.memories.length).toBe(before + 1);
  });

  it('offline, the chief can make amends with the clan, at a price in food', () => {
    const { t, id, thread } = firedClanThread();
    const before = t.clans.truth[id]!.memories.length;
    const done = reduce(t, { type: 'settleClanThread', id: thread.id });
    expect(done.threads!.find((x) => x.id === thread.id)!.status).toBe('resolved');
    expect(done.pending.some((x) => x.threadId === thread.id)).toBe(false);
    expect(done.clans.truth[id]!.memories.length).toBe(before + 1);
    expect(done.resources.food).toBeLessThan(t.resources.food);
  });

  it('settleClanThread refuses a thread that is not a fired clan thread', () => {
    const { s, id } = metGame();
    s.resolutions.push(marriageResolution(s, id, 'refuse'));
    const open = reduce(s, { type: 'openClanThreads' });
    expect(reduce(open, { type: 'settleClanThread', id: open.threads![0]!.id })).toBe(open);
    expect(reduce(open, { type: 'settleClanThread', id: 'nope' })).toBe(open);
  });
});

describe('settling a clan matter in the chief’s own words', () => {
  function ownWay(outcome: 'success' | 'partial' | 'failure', nearestOptionId?: string) {
    const { s, id } = metGame();
    s.pending = [{ briefingId: 'clan-marriage-offer', instanceId: 'bm', turn: s.turn, clanId: id }];
    const done = reduce(s, {
      type: 'judged',
      characterId: s.characters[0]!.id,
      matterId: 'bm',
      order: 'Tell them no, but offer a hunting pact instead',
      outcome,
      trueEffects: {},
      reportedEffects: {},
      report: 'I told them.',
      ...(nearestOptionId ? { nearestOptionId } : {}),
    });
    return { s, id, done };
  }

  it('records the settlement against the clan, and the clan remembers it', () => {
    const { id, done } = ownWay('failure');
    const r = done.resolutions.find((x) => x.clanId === id);
    expect(r?.orderedOptionId).toBe('own-way');
    expect(done.clans.truth[id]!.memories.length).toBeGreaterThan(0);
  });

  it('an own-way settlement that did not go cleanly leaves a clan thread', () => {
    const { id, done } = ownWay('partial');
    const t = reduce(done, { type: 'openClanThreads' });
    expect(t.threads?.some((x) => x.clan === id)).toBe(true);
  });

  it('a clean own-way settlement opens no thread', () => {
    const { done } = ownWay('success');
    expect(reduce(done, { type: 'openClanThreads' }).threads ?? []).toHaveLength(0);
  });

  it('a successful own-words refusal, mapped to the refuse option, opens the clan thread', () => {
    const { id, done } = ownWay('success', 'refuse');
    const mem = done.clans.truth[id]!.memories;
    expect(mem.some((m) => m.kind === 'insult')).toBe(true);
    expect(mem.some((m) => m.kind === 'gift')).toBe(false);
    const t = reduce(done, { type: 'openClanThreads' });
    expect(t.threads).toHaveLength(1);
    expect(t.threads![0]!.clan).toBe(id);
  });

  it('a successful own-words acceptance records a marriage and opens no thread', () => {
    const { id, done } = ownWay('success', 'accept');
    expect(done.clans.truth[id]!.memories.some((m) => m.kind === 'marriage')).toBe(true);
    expect(reduce(done, { type: 'openClanThreads' }).threads ?? []).toHaveLength(0);
  });

  it('an unknown nearest option is ignored: the old rule holds', () => {
    const { id, done } = ownWay('success', 'no-such-option');
    expect(done.resolutions.find((r) => r.clanId === id)?.nearestOptionId).toBeUndefined();
    expect(done.clans.truth[id]!.memories.some((m) => m.kind === 'gift')).toBe(true);
  });
});
