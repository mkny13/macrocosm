import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import { TRIBAL_PITCHES } from '../../src/content/tribal/pitches.ts';
import {
  court,
  describeStrain,
  dossierOf,
  effectiveCompetence,
  generateScoutOptions,
  newGame,
  resolveOrder,
  SAVE_VERSION,
  upgradeSave,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { Character, GameState, Pending } from '../../src/engine/types.ts';
import { buildBrief } from '../../src/llm/audience.ts';

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function withDelegate(
  state: GameState,
  overrides: Partial<Character>,
): { state: GameState; delegate: Character } {
  const s = cloneState(state);
  const delegate = s.characters.find((c) => c.alive)!;
  Object.assign(delegate, overrides);
  return { state: s, delegate };
}

describe('strain (#418)', () => {
  it('tags the exact authored options and generated scout options with offends', () => {
    const expected: [string, string, string[]][] = [
      ['sacred-grove', 'allow', ['faith', 'tradition']],
      ['sickness', 'isolate', ['kin']],
      ['young-warriors', 'train', ['kin']],
      ['clan-gathering', 'demand', ['recognition']],
      ['great-hunt', 'far', ['kin']],
      ['stranger-traders', 'drive-off', ['tradition']],
      ['rival-raid-plan', 'strike', ['kin']],
      ['planting-question', 'sow', ['tradition']],
      ['elder-grudge', 'own-way', ['tradition', 'duty']],
      ['clan-join-request', 'refuse', ['kin', 'duty']],
    ];
    for (const [briefingId, optionId, offends] of expected) {
      const opt = getBriefing(briefingId).options.find((o) => o.id === optionId);
      expect(opt?.offends, `${briefingId}/${optionId}`).toEqual(offends);
    }
    expect(TRIBAL_PITCHES).toHaveLength(5);
    for (const pitch of TRIBAL_PITCHES) {
      const bury = getBriefing(pitch.id).options.find((o) => o.id === 'bury');
      expect(bury?.offends, `${pitch.id}/bury`).toEqual(['craft']);
    }
    const base = newGame(1);
    const scoutOpts = generateScoutOptions(base).filter((o) => o.id.startsWith('scout:'));
    expect(scoutOpts.length).toBeGreaterThan(0);
    for (const o of scoutOpts) {
      expect(o.offends).toEqual(['kin']);
    }
  });

  it('(a) offending executed order raises strain (+20, +10 quirk, +10 repeat), tempting eases (-5), rest eases faster (-15 vs -5)', () => {
    const base = newGame(42);
    const b = getBriefing('sacred-grove');
    const p: Pending = { briefingId: b.id, instanceId: 'sg-1', turn: base.turn };
    // High competence + clarity so it executes 'allow' without misunderstanding/diversion
    const { state: s1, delegate: d1 } = withDelegate(base, {
      office: 'elder',
      motivator: 'faith',
      quirks: ['pious'],
      strain: 0,
      traits: { competence: 95, loyalty: 95, ambition: 10, honesty: 95 },
    });
    const rng = Rng.fromSeed(1);
    // Use custom options with clarity 100 and no tempts to guarantee 'allow' is executed
    const allowOpt = { ...b.options.find((o) => o.id === 'allow')!, clarity: 100 };
    const r1 = resolveOrder(s1, rng, p, 'allow', d1, [allowOpt]);
    expect(r1.executedOptionId).toBe('allow');
    // +20 base +10 pious->faith = 30
    expect(d1.strain).toBe(30);
    s1.resolutions.push(r1);

    // Second offending order in the same 4-season window adds +10 repeat
    const r2 = resolveOrder(s1, rng, { ...p, instanceId: 'sg-2' }, 'allow', d1, [allowOpt]);
    expect(r2.executedOptionId).toBe('allow');
    // +20 base +10 quirk +10 repeat = +40 -> 70
    expect(d1.strain).toBe(70);

    // Tempting order that does NOT offend reduces strain by 5
    const temptOpt = { ...allowOpt, id: 'tempt-only', offends: [], tempts: ['faith' as const] };
    resolveOrder(s1, rng, { ...p, instanceId: 'sg-3' }, 'tempt-only', d1, [temptOpt]);
    expect(d1.strain).toBe(65);

    // Seasonal decay: -5 when load > 0, -15 when load === 0
    const sActive = cloneState(s1);
    const active = sActive.characters.find((c) => c.id === d1.id)!;
    active.load = 1;
    active.strain = 50;
    court(sActive, Rng.fromSeed(2));
    expect(active.strain).toBe(45);

    const sIdle = cloneState(s1);
    const idle = sIdle.characters.find((c) => c.id === d1.id)!;
    idle.load = 0;
    idle.strain = 50;
    court(sIdle, Rng.fromSeed(2));
    expect(idle.strain).toBe(35);
  });

  it('(b) strain >= 50 lowers effectiveCompetence by 10, stacking with fatigue and burnout inside 0-100', () => {
    const base = newGame(3);
    const c = {
      ...base.characters[0]!,
      office: 'elder' as const,
      traits: { competence: 70, loyalty: 60, ambition: 40, honesty: 60 },
      load: 0,
      capacity: 3,
      fatigue: 0,
      burnout: false,
      strain: 49,
    };
    expect(effectiveCompetence(c, ['elder'])).toBe(70);
    expect(effectiveCompetence({ ...c, strain: 50 }, ['elder'])).toBe(60);
    // Stacks with fatigue > 50 (-10)
    expect(effectiveCompetence({ ...c, strain: 50, fatigue: 60 }, ['elder'])).toBe(50);
    // Clamped at 0
    expect(
      effectiveCompetence(
        { ...c, traits: { ...c.traits, competence: 15 }, strain: 50, fatigue: 60, burnout: true },
        ['elder'],
      ),
    ).toBe(0);
  });

  it('(c) strain >= 80 at season end triggers exactly one breaking point by priority, drops strain to 40, and draws no main rng', () => {
    const base = newGame(5);

    // 1. Motivator canPlot (e.g. 'power') -> plotting = 1, betrayed memory weight 6
    const { state: s1, delegate: c1 } = withDelegate(base, {
      motivator: 'power',
      quirks: ['proud'],
      plotting: 0,
      strain: 90,
      load: 1,
      memories: [],
    });
    for (const o of s1.characters) {
      if (o.id !== c1.id) {
        o.strain = 0;
        o.traits.honesty = 0;
      }
    }
    const rng1a = Rng.fromSeed(99);
    const rng1b = Rng.fromSeed(99);
    court(s1, rng1a);
    // Compare rng state against a run without breaking point (strain 50); no extra rng draws
    const { state: s1Ctrl, delegate: c1Ctrl } = withDelegate(base, {
      motivator: 'power',
      quirks: ['proud'],
      plotting: 0,
      strain: 50,
      load: 1,
      memories: [],
    });
    for (const o of s1Ctrl.characters) {
      if (o.id !== c1Ctrl.id) {
        o.strain = 0;
        o.traits.honesty = 0;
      }
    }
    court(s1Ctrl, rng1b);
    expect(rng1a.state()).toEqual(rng1b.state());
    expect(c1.strain).toBe(40);
    expect(c1.plotting).toBe(1);
    expect(c1.memories.some((m) => m.kind === 'betrayed' && m.weight === 6)).toBe(true);

    // 2. Else quirk vengeful or proud -> betrayed memory weight 8, loyalty -5
    const { state: s2, delegate: c2 } = withDelegate(base, {
      motivator: 'faith',
      quirks: ['proud'],
      plotting: 0,
      strain: 90,
      load: 1,
      memories: [],
      traits: { competence: 60, loyalty: 50, ambition: 30, honesty: 60 },
    });
    const loyaltyBefore = c2.traits.loyalty;
    court(s2, Rng.fromSeed(99));
    expect(c2.strain).toBe(40);
    expect(c2.plotting).toBe(0);
    expect(c2.memories.some((m) => m.kind === 'betrayed' && m.weight === 8)).toBe(true);
    expect(c2.traits.loyalty).toBeLessThanOrEqual(loyaltyBefore - 4); // -5 plus at most +/-1 drift

    // 3. Else public outburst -> cohesion -3 (true & believed) and court log naming advisor
    const { state: s3, delegate: c3 } = withDelegate(base, {
      motivator: 'faith',
      quirks: ['pious'],
      plotting: 0,
      strain: 90,
      load: 1,
      memories: [],
    });
    const cohBefore = s3.resources.cohesion;
    const belCohBefore = s3.believed.cohesion;
    court(s3, Rng.fromSeed(99));
    expect(c3.strain).toBe(40);
    expect(s3.resources.cohesion).toBe(Math.max(0, cohBefore - 3));
    expect(s3.believed.cohesion).toBe(Math.max(0, belCohBefore - 3));
    expect(
      s3.log.some((e) => e.kind === 'court' && e.characterId === c3.id && e.text.includes(c3.name)),
    ).toBe(true);
  });

  it('(d) describeStrain, dossier demeanour, and audience brief use words only (no digits) and are empty below 30', () => {
    const base = newGame(11);
    const advisor = base.characters.find((c) => c.alive)!;
    advisor.motivator = 'faith';
    advisor.strain = 29;
    expect(describeStrain(advisor)).toBe('');
    expect(dossierOf(base, advisor.id).demeanour).toBeUndefined();

    advisor.strain = 30;
    const quiet = describeStrain(advisor);
    expect(quiet.length).toBeGreaterThan(0);
    expect(quiet).not.toMatch(/\d/);
    expect(dossierOf(base, advisor.id).demeanour).toBe(quiet);

    advisor.strain = 60;
    const strong = describeStrain(advisor);
    expect(strong.length).toBeGreaterThan(0);
    expect(strong).not.toBe(quiet);
    expect(strong).not.toMatch(/\d/);
    expect(dossierOf(base, advisor.id).demeanour).toBe(strong);

    const brief = buildBrief(base, [advisor]);
    expect(brief).toContain(strong);
    expect(brief).not.toContain('strain 60');
  });

  it('(e) old save without strain passes upgradeSave and plays as 0', () => {
    const base = newGame(19);
    const raw = structuredClone(base) as unknown as Record<string, unknown>;
    raw.version = SAVE_VERSION;
    for (const c of raw.characters as Record<string, unknown>[]) {
      delete c.strain;
    }
    const upgraded = upgradeSave(raw);
    expect(upgraded).not.toBeNull();
    if (!upgraded) return;
    expect(upgraded.version).toBe(SAVE_VERSION);
    for (const c of upgraded.characters) {
      expect(c.strain ?? 0).toBe(0);
      expect(describeStrain(c)).toBe('');
    }
  });
});
