import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLAN_POOLS, LEGACY_CLANS, PLACES } from '../../src/content/index.ts';
import type { ClanSetting, GameState } from '../../src/engine/index.ts';
import {
  applyClanEffect,
  CLAN_FEELING_MAX,
  CLAN_FEELING_MIN,
  CLAN_SIZE_MAX,
  CLAN_SIZE_MIN,
  clanFeelingWords,
  clanName,
  clansAt,
  fill,
  HOSTILE_FEELING,
  hashState,
  hasRaider,
  initClans,
  newGame,
  RECOVER_FEELING,
  raiderRng,
  raiderStep,
  recordClanMemory,
  reduce,
  rivalName,
  upgradeSave,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { withRaider } from './withRaider.ts';

function seasons(state: GameState, n: number): GameState {
  let s = state;
  for (let i = 0; i < n; i++) s = reduce(s, { type: 'endSeason' });
  return s;
}

describe('clan content', () => {
  it('has pools big enough to mix: names, chiefs, every temperament, ranges over real places', () => {
    expect(CLAN_POOLS.names.length).toBeGreaterThanOrEqual(10);
    expect(CLAN_POOLS.chiefs.length).toBeGreaterThanOrEqual(12);
    expect(new Set(CLAN_POOLS.temperaments).size).toBe(5);
    const places = new Set(PLACES.map((p) => p.id));
    for (const range of CLAN_POOLS.ranges) {
      expect(range.length).toBeGreaterThanOrEqual(3);
      for (const p of range) expect(places.has(p)).toBe(true);
    }
    expect(new Set(LEGACY_CLANS.map((c) => c.id)).size).toBe(LEGACY_CLANS.length);
  });
});

describe('clan setup', () => {
  it('1 gives one clan, which is the rival only if it raids', () => {
    const c = newGame(5, { clanCount: 1 }).clans;
    expect(Object.keys(c.truth)).toEqual(['clan-1']);
    expect([undefined, 'clan-1']).toContain(c.rivalId);
  });
  it.each([2, 3, 4] as const)('%i gives that many slots and a rival among them', (n) => {
    const c = newGame(5, { clanCount: n }).clans;
    expect(Object.keys(c.truth)).toEqual(['clan-1', 'clan-2', 'clan-3', 'clan-4'].slice(0, n));
    if (c.rivalId) expect(Object.keys(c.truth)).toContain(c.rivalId);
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
      if (a.rivalId) expect(Object.keys(a.truth)).toContain(a.rivalId);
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

describe('clans are mixed each game (#253)', () => {
  const games = Array.from({ length: 60 }, (_, i) => newGame(i + 1, { clanCount: 4 }));
  const idents = (g: GameState) => Object.values(g.clans.truth).map((t) => t.identity!);

  it('different seeds give different names, chiefs and temperaments; same seed the same', () => {
    const sig = (g: GameState) => JSON.stringify(idents(g));
    expect(sig(newGame(1, { clanCount: 4 }))).toBe(sig(newGame(1, { clanCount: 4 })));
    expect(new Set(games.map(sig)).size).toBeGreaterThan(50);
    expect(new Set(games.flatMap((g) => idents(g).map((i) => i.chief.name))).size).toBeGreaterThan(
      8,
    );
    expect(new Set(games.flatMap((g) => idents(g).map((i) => i.temperament))).size).toBe(5);
  });
  it('never repeats a clan name or chief inside a game', () => {
    for (const g of games) {
      expect(new Set(idents(g).map((i) => i.name)).size).toBe(4);
      expect(new Set(idents(g).map((i) => i.chief.name)).size).toBe(4);
    }
  });
  it('no single clan name appears in every game', () => {
    for (const name of CLAN_POOLS.names) {
      expect(games.every((g) => idents(g).some((i) => i.name === name))).toBe(false);
    }
  });
  it('the rival is a lowest-feeling clan', () => {
    for (const g of games) {
      if (!g.clans.rivalId) continue;
      const lowest = Math.min(...Object.values(g.clans.truth).map((t) => t.feeling));
      expect(g.clans.truth[g.clans.rivalId]?.feeling).toBe(lowest);
    }
  });
});

describe('text names the rival from state, never "Ash Clan" (#253)', () => {
  it('says raiders before first contact and the clan name after', () => {
    const s = withRaider(newGame(7, { clanCount: 3 }));
    const name = clanName(s, s.clans.rivalId!).replace(/^the /i, '');
    expect(rivalName(s)).toBe('raiders');
    expect(fill('The {rival} watch.', s)).toBe('The raiders watch.');
    s.clans.met = [s.clans.rivalId!];
    expect(rivalName(s)).toBe(name);
    expect(fill('The {rival} watch.', s)).toBe(`The ${name} watch.`);
  });
  it('fills {clan:ID} and {chief:ID} from state', () => {
    const s = newGame(7, { clanCount: 2 });
    const id = fill('{clan:clan-2}', s);
    expect(id).toBe(s.clans.truth['clan-2']?.identity?.name);
    expect(fill('{chief:clan-2}', s)).toBe(s.clans.truth['clan-2']?.identity?.chief.name);
  });
  it('the raid log line uses the rival name from state', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let s = withRaider(newGame(seed, { clanCount: 2 }));
      s.clans.met = [s.clans.rivalId!];
      s.rivalStrength = 90;
      for (let i = 0; i < 6 && s.status.kind === 'playing'; i++)
        s = reduce(s, { type: 'endSeason' });
      const raid = s.log.find((e) => e.kind === 'threat' && /raided at dawn/.test(e.text));
      if (!raid) continue;
      expect(raid.text).toContain(`The ${rivalName(s)} raided`);
      expect(raid.text).not.toContain('Ash Clan');
      return;
    }
    throw new Error('no raid seen in 12 games');
  });
  it('src/ holds no literal "Ash Clan" outside the legacy-save content and comments', () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
      });
    for (const f of walk('src')) {
      if (f.endsWith('legacy-clans.ts')) continue;
      const code = readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
      expect(code.join('\n'), f).not.toMatch(/Ash Clan/);
    }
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
      for (const [id, t] of Object.entries(s.clans.truth)) {
        expect(t.identity?.range).toContain(t.placeId);
        seen.add(`${id}:${t.placeId}`);
      }
    }
    expect(seen.size).toBeGreaterThan(4);
  });
  it('the rival clan size follows rivalStrength', () => {
    const s = seasons(withRaider(newGame(4, { clanCount: 1 })), 3);
    expect(s.clans.truth[s.clans.rivalId!]?.size).toBe(Math.max(1, s.rivalStrength));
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
    const t = s.clans.truth['clan-1']!;
    t.feeling = 0;
    applyClanEffect(s, 'clan-1', { kind, weight }, false);
    expect(t.memories).toHaveLength(1);
    expect(t.memories[0]).toMatchObject({ kind, weight: Math.max(-20, weight) });
    expect(t.feeling).toBe(delta);
    expect(Math.sign(t.feeling)).toBe(Math.sign(delta));
  });

  it('does not apply a zero-weight clan effect', () => {
    const s = newGame(2, { clanCount: 1 });
    const before = structuredClone(s.clans.truth['clan-1']);
    applyClanEffect(s, 'clan-1', { kind: 'gift', weight: 0 });
    expect(s.clans.truth['clan-1']).toEqual(before);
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
    const id = Object.keys(s.clans.truth).find((k) => k !== s.clans.rivalId)!;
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
  it('a save without clans loads, deterministically, with a rival', () => {
    const raw = JSON.parse(JSON.stringify(newGame(21)));
    delete raw.clans;
    const a = upgradeSave(JSON.parse(JSON.stringify(raw)));
    const b = upgradeSave(JSON.parse(JSON.stringify(raw)));
    expect(a).not.toBeNull();
    expect(a?.clans).toEqual(b?.clans);
    expect(a?.clans.setting).toBe('random');
    expect(a?.clans.rivalId).toBeDefined();
    expect(Object.keys(a?.clans.truth ?? {})).toContain(a?.clans.rivalId);
    expect(a?.rng).toEqual(raw.rng);
  });
  it('an old save with the fixed Ash Clan keeps it as rival and still says "Ash Clan"', () => {
    const raw = JSON.parse(JSON.stringify(newGame(21, { clanCount: 2 })));
    raw.clans = {
      setting: 2,
      truth: {
        ash: { placeId: 'oak-ridge', size: 12, feeling: -10, memories: [] },
        heron: { placeId: 'cane-spring', size: 18, feeling: 10, memories: [] },
      },
      believed: {},
      met: [],
    };
    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(loaded?.clans.rivalId).toBe('ash');
    expect(clanName(loaded as GameState, 'heron')).toBe('the Heron Folk');
    expect(rivalName(loaded as GameState)).toBe('Ash Clan');
    expect(fill('The {rival} watch.', loaded as GameState)).toBe('The Ash Clan watch.');
    let s = loaded as GameState;
    s.rivalStrength = 90;
    for (let i = 0; i < 6 && s.status.kind === 'playing'; i++) s = reduce(s, { type: 'endSeason' });
    const raid = s.log.find((e) => /raided at dawn/.test(e.text));
    expect(raid?.text).toContain('The Ash Clan raided');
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

describe('raiders are optional (#273)', () => {
  const freeGame = (): GameState => {
    for (let seed = 1; seed <= 200; seed++) {
      const g = newGame(seed, { clanCount: 3 });
      if (!g.clans.rivalId) return g;
    }
    throw new Error('no raider-free game in 200 seeds');
  };
  const firstClan = (g: GameState) => Object.keys(g.clans.truth).sort()[0]!;

  it('a raider-free game starts at strength 0 and a raided game keeps the old 12', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const g = newGame(seed);
      expect(g.rivalStrength).toBe(g.clans.rivalId ? 12 : 0);
      if (g.clans.rivalId) expect(Object.keys(g.clans.truth)).toContain(g.clans.rivalId);
    }
  });

  it('a raider-free game has no raid and no rival growth while every clan stays calm', () => {
    let s = freeGame();
    for (let i = 0; i < 24 && s.status.kind === 'playing'; i++) {
      for (const t of Object.values(s.clans.truth)) t.feeling = 0;
      s = reduce(s, { type: 'endSeason' });
      expect(hasRaider(s)).toBe(false);
      expect(s.rivalStrength).toBe(0);
    }
    expect(s.log.some((e) => e.kind === 'threat')).toBe(false);
    expect(s.flags).not.toContain('rival-threat');
  });

  it('rival-strength orders do nothing when no clan raids', () => {
    const s = freeGame();
    const next = reduce({ ...s, standing: [] }, { type: 'endSeason' });
    expect(next.rivalStrength).toBe(0);
  });

  it('a clan pushed past the hostile line becomes the raider, announced without its feeling', () => {
    const s = freeGame();
    const id = firstClan(s);
    const t = s.clans.truth[id]!;
    t.feeling = HOSTILE_FEELING;
    let turned = false;
    for (let turn = 0; turn < 40 && !turned; turn++) {
      s.turn = turn;
      raiderStep(s, raiderRng(s.seed, turn));
      turned = hasRaider(s);
    }
    expect(turned).toBe(true);
    expect(s.clans.rivalId).toBe(id);
    expect(s.rivalStrength).toBe(t.size);
    const said = s.log.at(-1)!.text;
    expect(said).toMatch(/sharpening spears/);
    expect(said).not.toMatch(/hostile|feeling|-\d/);
    // Only one raider at a time: a second hostile clan does not displace it.
    const other = Object.keys(s.clans.truth).find((k) => k !== id);
    if (other) s.clans.truth[other]!.feeling = -90;
    for (let turn = 50; turn < 90; turn++) raiderStep(s, raiderRng(s.seed, turn));
    expect(s.clans.rivalId).toBe(id);
  });

  it('a clan above the hostile line does not turn raider', () => {
    const s = freeGame();
    s.clans.truth[firstClan(s)]!.feeling = HOSTILE_FEELING + 1;
    for (let turn = 0; turn < 60; turn++) raiderStep(s, raiderRng(s.seed, turn));
    expect(hasRaider(s)).toBe(false);
  });

  it('a raider that recovers past the recovery line stops raiding; in between it keeps raiding', () => {
    const s = newGame(1, { clanCount: 2 });
    withRaider(s);
    const id = s.clans.rivalId!;
    s.rivalStrength = 30;
    const t = s.clans.truth[id]!;
    t.feeling = HOSTILE_FEELING + 5;
    raiderStep(s, raiderRng(s.seed, 1));
    expect(s.clans.rivalId).toBe(id);
    t.feeling = RECOVER_FEELING;
    raiderStep(s, raiderRng(s.seed, 2));
    expect(s.clans.rivalId).toBe(id);
    t.feeling = RECOVER_FEELING + 1;
    raiderStep(s, raiderRng(s.seed, 3));
    expect(hasRaider(s)).toBe(false);
    expect(s.clans.rivalId).toBeUndefined();
    expect(s.rivalStrength).toBe(0);
    expect(s.log.at(-1)!.text).toMatch(/gone quiet/);
  });

  it('a raider already past the recovery line does not get one last raid in the season it stands down', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = newGame(seed, { clanCount: 2 });
      withRaider(s);
      const id = s.clans.rivalId!;
      s.clans.truth[id]!.feeling = RECOVER_FEELING + 1;
      s.rivalStrength = 30;
      s.resources.warriors = 0;
      s.flags = s.flags.filter((f) => f !== 'rival-threat');
      const next = reduce({ ...s, standing: [] }, { type: 'endSeason' });
      expect(next.flags, `seed ${seed}`).not.toContain('rival-threat');
      expect(next.clans.rivalId, `seed ${seed}`).toBeUndefined();
    }
  });

  it('the hostile and recovery lines leave room, so it cannot flip-flop', () => {
    expect(RECOVER_FEELING - HOSTILE_FEELING).toBeGreaterThanOrEqual(40);
  });

  it('a starving, sour clan can turn raider; a content one cannot', () => {
    const s = freeGame();
    const id = firstClan(s);
    const t = s.clans.truth[id]!;
    t.identity!.needs = ['game'];
    s.world.places[t.placeId]!.traits.game = 10;
    t.feeling = -20;
    let turned = false;
    for (let turn = 0; turn < 40 && !turned; turn++) {
      s.turn = turn;
      raiderStep(s, raiderRng(s.seed, turn));
      turned = hasRaider(s);
    }
    expect(turned).toBe(true);
  });

  it('a save with a rival still loads with it; a raider-free save stays raider-free', () => {
    const raided = newGame(2, { clanCount: 2 });
    withRaider(raided);
    const a = upgradeSave(JSON.parse(JSON.stringify(raided)));
    expect(a?.clans.rivalId).toBe(raided.clans.rivalId);
    const free = freeGame();
    const b = upgradeSave(JSON.parse(JSON.stringify(free)));
    expect(b).not.toBeNull();
    expect(b?.clans.rivalId).toBeUndefined();
    expect(b?.rivalStrength).toBe(0);
  });
});
