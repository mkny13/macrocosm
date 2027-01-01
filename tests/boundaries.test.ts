import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function listSourceFiles(dir: string): string[] {
  const abs = resolve(ROOT, dir);
  return readdirSync(abs).flatMap((entry) => {
    const full = resolve(abs, entry);
    if (statSync(full).isDirectory()) return listSourceFiles(relative(ROOT, full));
    return full.endsWith('.ts') || full.endsWith('.tsx') ? [relative(ROOT, full)] : [];
  });
}

const IMPORT_FROM_RE = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT_RE = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

function extractImports(file: string): string[] {
  const raw = readFileSync(resolve(ROOT, file), 'utf8');
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const specs: string[] = [];
  for (const re of [IMPORT_FROM_RE, DYNAMIC_IMPORT_RE]) {
    for (const m of stripped.matchAll(re)) {
      if (m[1]) specs.push(m[1]);
    }
  }
  return specs;
}

function resolveImport(fromFile: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const abs = resolve(dirname(resolve(ROOT, fromFile)), spec);
  return relative(ROOT, abs).replace(/\\/g, '/');
}

function layerOf(repoPath: string): string | null {
  const m = /^src\/([^/]+)\//.exec(repoPath);
  return m?.[1] ?? null;
}

function checkForbiddenLayers(dir: string, forbidden: readonly string[]) {
  for (const file of listSourceFiles(dir)) {
    it(`${file} imports nothing from ${forbidden.join(', ')}`, () => {
      const violations: string[] = [];
      for (const spec of extractImports(file)) {
        const target = resolveImport(file, spec);
        if (!target) continue;
        const targetLayer = layerOf(target);
        if (targetLayer !== null && forbidden.includes(targetLayer)) {
          violations.push(`${file} imports forbidden layer "${targetLayer}" via "${spec}"`);
        }
      }
      expect(violations).toEqual([]);
    });
  }
}

function checkIndexOnly(dir: string, indexLayers: readonly string[]) {
  for (const file of listSourceFiles(dir)) {
    it(`${file} reaches ${indexLayers.join(' and ')} only through index.ts`, () => {
      const violations: string[] = [];
      for (const spec of extractImports(file)) {
        const target = resolveImport(file, spec);
        if (!target) continue;
        const targetLayer = layerOf(target);
        if (
          targetLayer !== null &&
          indexLayers.includes(targetLayer) &&
          target !== `src/${targetLayer}/index.ts`
        ) {
          violations.push(
            `${file} must import ${targetLayer} through src/${targetLayer}/index.ts, not "${spec}"`,
          );
        }
      }
      expect(violations).toEqual([]);
    });
  }
}

describe('module import boundaries', () => {
  describe('src/content', () => {
    checkForbiddenLayers('src/content', ['engine', 'sim', 'ui', 'llm']);
  });

  describe('src/engine', () => {
    checkForbiddenLayers('src/engine', ['sim', 'ui', 'llm']);
  });

  describe('src/sim', () => {
    checkForbiddenLayers('src/sim', ['ui', 'llm']);
  });

  describe('src/llm', () => {
    checkForbiddenLayers('src/llm', ['sim', 'ui']);
    checkIndexOnly('src/llm', ['engine', 'content']);
  });

  describe('src/ui', () => {
    checkForbiddenLayers('src/ui', ['sim']);
    checkIndexOnly('src/ui', ['engine', 'content']);
  });
});
