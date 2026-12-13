import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRIEFINGS, type BriefingDef } from '../../src/content/index.ts';
import { briefingSchema } from '../../src/content/schema.ts';
import { drawBriefings, drawWeightOf } from '../../src/engine/briefings.ts';
import { cooledWeight } from '../../src/engine/compose.ts';
import {
  gameStateSchema,
  newGame,
  observe,
  reduce,
  SAVE_VERSION,
  TEMPERAMENTS,
  type TemperPhase,
  temperOf,
  upgradeSave,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? tsxFiles(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });
}

describe('temper of fortune (slice 1: state model & new-game draw)', () => {
  it('draws a deterministic temperament from the seed with chosen=false', () => {
    const a = newGame(42);
    const b = newGame(42);
    expect(a.temper).toBeDefined();
    expect(a.temper).toEqual(b.temper);
    expect(a.temper).toEqual({
      tension: 0,
      phase: 'building',
      since: 0,
      temperament: a.temper!.temperament,
      chosen: false,
    });
    expect(TEMPERAMENTS).toContain(a.temper!.temperament);
  });

  it('draws all four temperaments across different seeds', () => {
    const seen = new Set<string>();
    for (let s = 1; s <= 50; s++) {
      seen.add(newGame(s).temper!.temperament);
    }
    expect(seen).toEqual(new Set(TEMPERAMENTS));
  });

  it('accepts an explicit temperament option with chosen=true without disturbing main rng', () => {
    const drawn = newGame(7);
    const chosen = newGame(7, { temperament: 'relentless' });
    expect(chosen.temper).toEqual({
      tension: 0,
      phase: 'building',
      since: 0,
      temperament: 'relentless',
      chosen: true,
    });
    expect(chosen.rng).toEqual(drawn.rng);
    expect(chosen.characters).toEqual(drawn.characters);
  });

  it('keeps SAVE_VERSION at 3 and validates temper in saveSchema', () => {
    expect(SAVE_VERSION).toBe(3);
    const valid = newGame(11);
    expect(gameStateSchema.safeParse(valid).success).toBe(true);

    const badTension = {
      ...valid,
      temper: { ...valid.temper!, tension: 1.5 },
    };
    expect(gameStateSchema.safeParse(badTension).success).toBe(false);

    const badPhase = {
      ...valid,
      temper: { ...valid.temper!, phase: 'storm' },
    };
    expect(gameStateSchema.safeParse(badPhase).success).toBe(false);
  });

  it('loads an old save without temper as steady and plays normally', () => {
    const raw = JSON.parse(JSON.stringify(newGame(7))) as Record<string, unknown>;
    delete raw.temper;

    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(loaded!.temper).toBeUndefined();
    expect(temperOf(loaded!)).toEqual({
      tension: 0,
      phase: 'building',
      since: 0,
      temperament: 'steady',
      chosen: false,
    });

    const next = reduce(loaded!, { type: 'endSeason' });
    expect(next.turn).toBe(1);
  });

  it('never exposes temper to observation or UI code', () => {
    const state = newGame(7);
    const obs = observe(state) as unknown as Record<string, unknown>;
    expect('temper' in obs).toBe(false);

    // #424 rationale: GameOver (src/ui/components/Screens.tsx) may read temperOf(state)
    // for temperament and chosen, while tension, .phase, and raw state.temper must never
    // appear in src/ui (per docs/decisions/2026-12-09-temper-of-fortune.md).
    for (const file of tsxFiles('src/ui')) {
      const src = readFileSync(file, 'utf8');
      expect(/\.temper\b/.test(src), `${file} should not reference state.temper`).toBe(false);
      expect(/\btension\b/.test(src), `${file} should not reference tension`).toBe(false);
      // Intro.tsx uses a local `phase` state ('slides' | 'council' | 'coached'), so we check
      // for `.phase` (property access) rather than bare `phase` to avoid false positives.
      expect(/\.phase\b/.test(src), `${file} should not reference .phase on temper`).toBe(false);
    }
  });
});

function withPhase(temperament: 'steady' | 'chaos', phase: TemperPhase) {
  const state = newGame(7, { temperament });
  state.turn = 4;
  state.believed.population = 50;
  state.resources.population = 50;
  state.pending = [];
  state.temper = {
    tension: phase === 'building' ? 0 : 40,
    phase,
    since: 0,
    temperament,
    chosen: true,
  };
  return state;
}

describe('temper of fortune (slice 3: trial/respite tags and phase reweighting)', () => {
  it('supports optional tone on briefingSchema and tags tribal trial/respite seeds', () => {
    const sickness = BRIEFINGS.find((b) => b.id === 'sickness');
    const greatHunt = BRIEFINGS.find((b) => b.id === 'great-hunt');
    const scouts = BRIEFINGS.find((b) => b.id === 'scouts');
    expect(sickness).toBeDefined();
    expect(greatHunt).toBeDefined();
    expect(scouts).toBeDefined();

    expect((sickness as BriefingDef & { tone?: string }).tone).toBe('trial');
    expect((greatHunt as BriefingDef & { tone?: string }).tone).toBe('respite');
    expect((scouts as BriefingDef & { tone?: string }).tone).toBeUndefined();
    expect(briefingSchema.safeParse(sickness).success).toBe(true);
  });

  it('(c) in respite, a fixed-seed draw over 500 seeds picks trial seeds less often than in building', () => {
    const byId = new Map(BRIEFINGS.map((b) => [b.id, b as BriefingDef & { tone?: string }]));
    const countTrials = (phase: TemperPhase): number => {
      const base = withPhase('steady', phase);
      let trials = 0;
      for (let i = 1; i <= 500; i++) {
        const s = structuredClone(base);
        drawBriefings(s, Rng.fromSeed(i));
        for (const p of s.pending) {
          if (byId.get(p.briefingId)?.tone === 'trial') trials++;
        }
      }
      return trials;
    };

    const buildingTrials = countTrials('building');
    const respiteTrials = countTrials('respite');
    expect(buildingTrials).toBeGreaterThan(0);
    expect(respiteTrials).toBeLessThan(buildingTrials);
  });

  it('(f) chaos leaves draw weights unchanged across all phases while steady reweights', () => {
    const trialSeed = BRIEFINGS.find((b) => b.id === 'sickness')!;
    const respiteSeed = BRIEFINGS.find((b) => b.id === 'great-hunt')!;
    const untaggedSeed = BRIEFINGS.find((b) => b.id === 'scouts')!;

    for (const phase of ['building', 'peak', 'respite'] as const) {
      const chaosState = withPhase('chaos', phase);
      expect(drawWeightOf(chaosState, trialSeed)).toBe(cooledWeight(chaosState, trialSeed));
      expect(drawWeightOf(chaosState, respiteSeed)).toBe(cooledWeight(chaosState, respiteSeed));
      expect(drawWeightOf(chaosState, untaggedSeed)).toBe(cooledWeight(chaosState, untaggedSeed));
    }

    const steadyRespite = withPhase('steady', 'respite');
    expect(drawWeightOf(steadyRespite, trialSeed)).toBeLessThan(
      cooledWeight(steadyRespite, trialSeed),
    );
    expect(drawWeightOf(steadyRespite, trialSeed)).toBeGreaterThanOrEqual(1);
    expect(drawWeightOf(steadyRespite, respiteSeed)).toBeGreaterThan(
      cooledWeight(steadyRespite, respiteSeed),
    );
    expect(drawWeightOf(steadyRespite, untaggedSeed)).toBe(
      cooledWeight(steadyRespite, untaggedSeed),
    );
  });
});
