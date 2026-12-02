import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ASH_CLAN_ID, CLANS, PLACES } from '../../src/content/index.ts';
import type { ClanSetting, GameState } from '../../src/engine/index.ts';
import {
  applyClanEffect,
  CLAN_FEELING_MAX,
  CLAN_FEELING_MIN,
  CLAN_SIZE_MAX,
  CLAN_SIZE_MIN,
  clanFeelingWords,
  clansAt,
  hashState,
  initClans,
  newGame,
  recordClanMemory,
  reduce,
  upgradeSave,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';

function seasons(state: GameState, n: number): GameState {
  let s = state;
  for (let i = 0; i < n; i++) s = reduce(s, { type: 'endSeason' });
  return s;
}

describe('clan content', () => {
  it('has the Ash Clan plus at least five neighbours, ranging over real places', () => {
    expect(CLANS.length).toBeGreaterThanOrEqual(6);
    expect(CLANS.some((c) => c.id === ASH_CLAN_ID)).toBe(true);
    const places = new Set(PLACES.map((p) => p.id));
    for (const c of CLANS) {
      expect(c.range.length).toBeGreaterThanOrEqual(3);
      for (const p of c.range) expect(places.has(p)).toBe(true);
    }
    expect(new Set(CLANS.map((c) => c.id)).size).toBe(CLANS.length);
  });
});

describe('clan setup', () => {
  it('1 gives only the Ash Clan', () => {
    expect(Object.keys(newGame(5, { clanCount: 1 }).clans.truth)).toEqual([ASH_CLAN_ID]);
  });
  it.each([2, 3, 4] as const)('%i gives that many, Ash included', (n) => {
    const ids = Object.keys(newGame(5, { clanCount: n }).clans.truth);
    expect(ids).toHaveLength(n);
    expect(ids).toContain(ASH_CLAN_ID);
  });
  it('Random gives 1-4, stable per seed, and varies across seeds', () => {
    const counts = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const a = newGame(seed).clans;
      expect(a).toEqual(newGame(seed).clans);
      expect(a.setting).toBe('random');
      const n = Object.keys(a.truth).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(4);
      expect(Object.keys(a.truth)).toContain(ASH_CLAN_ID);
      counts.add(n);
    }
    expect(counts.size).toBeGreaterThan(1);
  });
  it('stores the chosen setting and starts with nothing believed or met', () => {
    const c = newGame(3, { clanCount: 3 }).clans;
    expect(c.setting).toBe(3);
    expect(c.believed).toEqual({});
    expect(c.met).toEqual([]);
  });
  it('does not disturb the main rng stream', () => {
    expect(newGame(9, { clanCount: 1 }).rng).toEqual(newGame(9, { clanCount: 4 }).rng);
  });
});

describe('clan movement', () => {
  it('same seed gives the same clan positions after N seasons', () => {
    const a = seasons(newGame(11, { clanCount: 4 }), 12);
    const b = seasons(newGame(11, { clanCount: 4 }), 12);
    expect(a.clans).toEqual(b.clans);
    expect(hashState(a)).toBe(hashState(b));
  });
  it('clans stay inside their range and move', () => {
    let s = newGame(11, { clanCount: 4 });
    const seen = new Set<string>();
    for (let i = 0; i < 16 && s.status.kind === 'playing'; i++) {
      s = reduce(s, { type: 'endSeason' });
      for (const def of CLANS) {
        const t = s.clans.truth[def.id];
        if (!t) continue;
        expect(def.range).toContain(t.placeId);
        seen.add(`${def.id}:${t.placeId}`);
      }
    }
    expect(seen.size).toBeGreaterThan(4);
  });
  it('the Ash Clan size follows rivalStrength', () => {
    const s = seasons(newGame(4, { clanCount: 1 }), 3);
    expect(s.clans.truth[ASH_CLAN_ID]?.size).toBe(Math.max(1, s.rivalStrength));
  });
  it('keeps feeling and size integers in bounds (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.constantFrom<ClanSetting[]>('random', 1, 2, 3, 4),
        (seed, c) => {
          let s = newGame(seed, { clanCount: c });
          for (let i = 0; i < 8 && s.status.kind === 'playing'; i++) {
            s = reduce(s, { type: 'endSeason' });
            for (const t of Object.values(s.clans.truth)) {
              expect(Number.isInteger(t.feeling)).toBe(true);
              expect(Number.isInteger(t.size)).toBe(true);
              expect(t.feeling).toBeGreaterThanOrEqual(CLAN_FEELING_MIN);
              expect(t.feeling).toBeLessThanOrEqual(CLAN_FEELING_MAX);
              expect(t.size).toBeGreaterThanOrEqual(CLAN_SIZE_MIN);
              expect(t.size).toBeLessThanOrEqual(CLAN_SIZE_MAX);
            }
          }
        },
      ),
      { seed: 232, numRuns: 25 },
    );
  });
});

describe('clan helpers', () => {
  it.each([
    ['gift', -5, -5],
    ['insult', -10, 10],
    ['gift', -30, -20],
  ] as const)('applies a %s memory of weight %i with its sign and cap', (kind, weight, delta) => {
    const s = newGame(2, { clanCount: 1 });
    const t = s.clans.truth[ASH_CLAN_ID]!;
    t.feeling = 0;
    applyClanEffect(s, ASH_CLAN_ID, { kind, weight }, false);
    expect(t.memories).toHaveLength(1);
    expect(t.memories[0]).toMatchObject({ kind, weight: Math.max(-20, weight) });
    expect(t.feeling).toBe(delta);
    expect(Math.sign(t.feeling)).toBe(Math.sign(delta));
  });

  it('does not apply a zero-weight clan effect', () => {
    const s = newGame(2, { clanCount: 1 });
    const before = structuredClone(s.clans.truth[ASH_CLAN_ID]);
    applyClanEffect(s, ASH_CLAN_ID, { kind: 'gift', weight: 0 });
    expect(s.clans.truth[ASH_CLAN_ID]).toEqual(before);
  });

  it('words, memories and clansAt', () => {
    const s = newGame(2, { clanCount: 2 });
    expect(clanFeelingWords(-90)).toBe('hostile');
    expect(clanFeelingWords(100)).toBe('devoted');
    const id = Object.keys(s.clans.truth)[0] as string;
    const t = s.clans.truth[id];
    if (!t) throw new Error('missing clan');
    const before = t.feeling;
    recordClanMemory(s, id, 'gift', 'a gift of salt', 5);
    expect(t.memories).toHaveLength(1);
    expect(t.feeling).toBe(Math.min(100, before + 5));
    expect(clansAt(s, t.placeId)).toContain(id);
    expect(clansAt(s, 'nowhere')).toEqual([]);
  });
  it('initClans is a pure function of its rng', () => {
    expect(initClans(Rng.fromSeed(3), 'random')).toEqual(initClans(Rng.fromSeed(3), 'random'));
  });
});

describe('a lie about a clan effect that never happened', () => {
  /** A met neighbour with a believed entry and nothing remembered yet. */
  function metClan(): { s: GameState; id: string } {
    const s = newGame(5, { clanCount: 4 });
    const id = Object.keys(s.clans.truth).find((k) => k !== ASH_CLAN_ID)!;
    s.clans.met = [id];
    s.clans.believed[id] = {
      placeId: s.world.here,
      sizeGuess: 12,
      mood: 'warm',
      lastHeard: s.turn,
    };
    return { s, id };
  }

  it('shows the told gift in the dossier while truth memories and feeling stay unchanged', () => {
    const { s, id } = metClan();
    const turn = s.turn;
    const t = s.clans.truth[id]!;
    const beforeFeeling = t.feeling;
    const beforeMemories = t.memories.length;
    applyClanEffect(s, id, undefined, true, { kind: 'gift', weight: 5 });
    expect(s.clans.believed[id]!.remembered).toEqual([{ kind: 'gift', turn }]);
    expect(t.memories).toHaveLength(beforeMemories);
    expect(t.feeling).toBe(beforeFeeling);
  });

  it('records nothing when told is null', () => {
    const { s, id } = metClan();
    applyClanEffect(s, id, undefined, true, null);
    expect(s.clans.believed[id]!.remembered).toBeUndefined();
    expect(s.clans.truth[id]!.memories).toEqual([]);
  });

  it('records nothing when told is undefined', () => {
    const { s, id } = metClan();
    applyClanEffect(s, id, undefined, true, undefined);
    expect(s.clans.believed[id]!.remembered).toBeUndefined();
    expect(s.clans.truth[id]!.memories).toEqual([]);
  });

  it('records nothing for an unmet clan', () => {
    const { s, id } = metClan();
    s.clans.met = [];
    applyClanEffect(s, id, undefined, true, { kind: 'gift', weight: 5 });
    expect(s.clans.believed[id]!.remembered).toBeUndefined();
    expect(s.clans.truth[id]!.memories).toEqual([]);
  });

  it('keeps the dossier within the memory cap', () => {
    const { s, id } = metClan();
    for (let i = 0; i < 15; i++)
      applyClanEffect(s, id, undefined, true, { kind: 'gift', weight: 5 });
    expect(s.clans.believed[id]!.remembered).toHaveLength(12);
  });

  it('still records the told kind when a true effect is present', () => {
    const { s, id } = metClan();
    const turn = s.turn;
    applyClanEffect(s, id, { kind: 'insult', weight: 4 }, true, { kind: 'gift', weight: 5 });
    expect(s.clans.believed[id]!.remembered).toEqual([{ kind: 'gift', turn }]);
    expect(s.clans.truth[id]!.memories).toHaveLength(1);
    expect(s.clans.truth[id]!.memories[0]!.kind).toBe('insult');
  });

  it('told null records the true memory but no dossier entry', () => {
    const { s, id } = metClan();
    applyClanEffect(s, id, { kind: 'insult', weight: 4 }, true, null);
    expect(s.clans.believed[id]!.remembered).toBeUndefined();
    expect(s.clans.truth[id]!.memories).toHaveLength(1);
    expect(s.clans.truth[id]!.memories[0]!.kind).toBe('insult');
  });

  it('resolves the stolen-hunt gift lie end to end: dossier has the gift, truth has none', () => {
    const { s, id } = metClan();
    const elder = s.characters.find((c) => c.office === 'elder')!;
    elder.traits.honesty = 0;
    elder.fear = 100;
    elder.favor = 0;
    elder.traits.competence = 0;
    elder.traits.ambition = 50;
    elder.traits.loyalty = 50;
    elder.motivator = 'duty';
    s.pending = [{ briefingId: 'clan-stolen-hunt', instanceId: 'bx', turn: s.turn, clanId: id }];
    s.orders = [{ instanceId: 'bx', optionId: 'gift', delegateId: elder.id }];
    const turn = s.turn;
    let done: GameState | undefined;
    for (let seed = 1; seed <= 80 && !done; seed++) {
      const g = structuredClone(s);
      g.seed = seed;
      g.rng = Rng.fromSeed(seed).state();
      const r = reduce(g, { type: 'endSeason' });
      const res = r.resolutions.find(
        (x) =>
          x.briefingId === 'clan-stolen-hunt' &&
          x.orderedOptionId === 'gift' &&
          x.executedOptionId === 'gift' &&
          x.outcome === 'failure' &&
          x.reportedOutcome === 'success' &&
          x.lied,
      );
      if (res) done = r;
    }
    expect(done).toBeDefined();
    const t = done!.clans.truth[id]!;
    expect(t.memories.some((m) => m.kind === 'gift')).toBe(false);
    expect(done!.clans.believed[id]!.remembered).toEqual([{ kind: 'gift', turn }]);
  });
});

describe('saves', () => {
  it('a save without clans loads, deterministically, with Ash present', () => {
    const raw = JSON.parse(JSON.stringify(newGame(21)));
    delete raw.clans;
    const a = upgradeSave(JSON.parse(JSON.stringify(raw)));
    const b = upgradeSave(JSON.parse(JSON.stringify(raw)));
    expect(a).not.toBeNull();
    expect(a?.clans).toEqual(b?.clans);
    expect(a?.clans.setting).toBe('random');
    expect(Object.keys(a?.clans.truth ?? {})).toContain(ASH_CLAN_ID);
    expect(a?.rng).toEqual(raw.rng);
  });
  it('a current save keeps its clans', () => {
    const g = newGame(8, { clanCount: 3 });
    expect(upgradeSave(JSON.parse(JSON.stringify(g)))?.clans).toEqual(g.clans);
  });
});

describe('the player never reads clan truth', () => {
  it('nothing under src/ui mentions clans.truth', () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
      });
    for (const f of walk('src/ui')) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/clans\??\.truth|ClanTruth/);
    }
  });
});
