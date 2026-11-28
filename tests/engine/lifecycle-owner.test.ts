import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as lifecycle from '../../src/engine/lifecycle.ts';

const CHECK_DIRS = ['src/engine', 'src/sim'];
const ALIVE_FALSE_OWNER = 'src/engine/lifecycle.ts';
const ALIVE_TRUE_OWNERS = new Set(['src/engine/characters.ts', 'src/engine/lifecycle.ts']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('character lifecycle single owner', () => {
  it('exports lifecycle operations from src/engine/lifecycle.ts', () => {
    expect(typeof lifecycle.removeCharacter).toBe('function');
    expect(typeof lifecycle.reassignDeadBackers).toBe('function');
    expect(typeof lifecycle.createAppointmentPending).toBe('function');
    expect(typeof lifecycle.appointCandidate).toBe('function');
  });

  it('sets .alive = false only in src/engine/lifecycle.ts', () => {
    const allFiles = CHECK_DIRS.flatMap(files);
    const matches = allFiles.filter((file) => {
      const src = readFileSync(file, 'utf8');
      return /\.alive\s*=\s*false/.test(src);
    });
    expect(matches).toEqual([ALIVE_FALSE_OWNER]);
  });

  it('contains alive: true object literals only in characters.ts and lifecycle.ts', () => {
    const allFiles = CHECK_DIRS.flatMap(files);
    const matches = allFiles.filter((file) => {
      const src = readFileSync(file, 'utf8');
      return /\balive\s*:\s*true\b/.test(src);
    });
    expect(new Set(matches)).toEqual(ALIVE_TRUE_OWNERS);
  });
});
