import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Engine purity guard: the simulation must stay deterministic and UI-free.
// See docs/ARCHITECTURE.md "Rules for the engine".
const PURE_DIRS = ['src/engine', 'src/content', 'src/sim'];
const FORBIDDEN: [RegExp, string][] = [
  [/Math\.random\s*\(/, 'Math.random (use Rng)'],
  [/Date\.now\s*\(|new Date\s*\(/, 'wall-clock time'],
  [/performance\.now\s*\(/, 'wall-clock time'],
  [/from\s+['"]react/, 'React import'],
  [/from\s+['"][./]*\/?ui\//, 'UI import'],
  [/from\s+['"][./]*\/?llm\//, 'LLM import'],
  [/\b(localStorage|window|document|fetch)\b/, 'browser/IO API'],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('engine purity', () => {
  for (const file of PURE_DIRS.flatMap(files)) {
    it(`${file} uses no impure APIs`, () => {
      const src = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '');
      for (const [re, why] of FORBIDDEN) expect(re.test(src), `${file}: ${why}`).toBe(false);
    });
  }
});
