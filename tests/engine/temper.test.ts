import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  gameStateSchema,
  newGame,
  observe,
  reduce,
  SAVE_VERSION,
  TEMPERAMENTS,
  temperOf,
  upgradeSave,
} from '../../src/engine/index.ts';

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

    for (const file of tsxFiles('src/ui')) {
      const src = readFileSync(file, 'utf8');
      expect(/\btemper\b/.test(src), `${file} should not reference state.temper`).toBe(false);
    }
  });
});
