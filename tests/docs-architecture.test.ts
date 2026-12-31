import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8');

const DOC = 'docs/ARCHITECTURE.md';
const doc = read(DOC);

/** Calls in `endSeason` that are not season steps: helpers, lookups and random streams. */
const NOT_STEPS = new Set([
  'log',
  'beatName',
  'yearOfState',
  'isHarvestBeat',
  'captureTemperBefore',
  'observeDirect',
  'getSetPiece',
  'raiderRng',
  'refusedClanRng',
  'voiceSeasonRng',
  'voiceClaimRng',
  'clanSeasonRng',
  'clanReportRng',
  'parleyRng',
  'settlingRng',
]);

const KEYWORDS = new Set(['if', 'for', 'while', 'switch']);

/** The text under a `## ` heading, up to the next one. */
function section(heading: string): string {
  const body = doc.split(`\n## ${heading}\n`)[1];
  expect(body, `Add a "## ${heading}" section to ${DOC}.`).toBeDefined();
  return body!.split('\n## ')[0]!;
}

/** The file lines under one `src/<dir>/` entry of the directory map. */
function mapEntries(dir: string): string[] {
  const lines = section('Directory Structure').split('\n');
  const start = lines.findIndex((line) => line.startsWith(`  ${dir}/`));
  expect(start, `Add a "  ${dir}/" entry to the directory map in ${DOC}.`).toBeGreaterThan(-1);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => !line.startsWith('    '));
  return rest.slice(0, end === -1 ? rest.length : end);
}

describe(`${DOC} matches the code`, () => {
  for (const dir of ['engine', 'content', 'llm']) {
    it(`names every file in src/${dir}`, () => {
      const named = new Set(mapEntries(dir).map((line) => line.trim().split(/\s+/)[0]));
      const missing = readdirSync(resolve(ROOT, 'src', dir)).filter(
        (file) => file.endsWith('.ts') && !named.has(file),
      );
      expect(
        missing,
        `Add one line per file under "  ${dir}/" in the directory map of ${DOC}: ${missing.join(', ')}`,
      ).toEqual([]);
    });
  }

  it('only names src/ and tests/ files that exist', () => {
    const paths = doc.match(/\b(?:src|tests)\/(?:[\w-]+\/)*[\w.-]*\w\.\w+/g) ?? [];
    const gone = [...new Set(paths)].filter((path) => !existsSync(resolve(ROOT, path)));
    expect(gone, `Fix or remove these paths in ${DOC}: ${gone.join(', ')}`).toEqual([]);
  });

  it('has an ownership row for every GameState field', () => {
    const types = read('src/engine/types.ts');
    const body = types.split('export interface GameState {\n')[1]!.split('\n}')[0]!;
    const fields = [...body.matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]!);
    expect(fields).toContain('journey');

    const table = section('GameState Ownership');
    const rows = new Set([...table.matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1]!));
    const missing = fields.filter((field) => !rows.has(field));
    expect(
      missing,
      `Add a row to the "GameState Ownership" table in ${DOC} for: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('lists the endSeason steps in call order', () => {
    const source = read('src/engine/season.ts');
    const body = source
      .split('export function endSeason(')[1]!
      .split('\n}')[0]!
      .replace(/\/\/.*$/gm, '')
      .replace(/`[^`]*`|'[^']*'/g, "''");
    const calls = [...body.matchAll(/(?<![.\w])([A-Za-z_]\w*)\(/g)]
      .map((m) => m[1]!)
      .filter((name) => !KEYWORDS.has(name) && !NOT_STEPS.has(name));

    // Each numbered item opens with its function names: "3. `a`, `b` — what they do."
    const listed = [...section('Season Pipeline Order').matchAll(/^\d+\. ((?:`\w+`(?:, )?)+)/gm)]
      .flatMap((m) => [...m[1]!.matchAll(/`(\w+)`/g)])
      .map((m) => m[1]!);

    expect(
      listed,
      `Make the numbered list under "## Season Pipeline Order" in ${DOC} open each step with its function name in backticks, in the order endSeason (src/engine/season.ts) calls them: ${calls.join(', ')}`,
    ).toEqual(calls);
  });
});
