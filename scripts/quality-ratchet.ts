// Quality ratchet (run through scripts/quality.sh, which produces the jscpd and Biome reports in
// the directory passed as the first argument): fails when suppressions, duplication or complexity go up (or down without
// the baseline being lowered). Usage: npm run quality [-- --write]
// --write records the current numbers as the baseline, but only if none got worse.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BASELINE_FILE,
  compare,
  isSuppressionSource,
  type Metrics,
  type Offenders,
} from './quality-compare.ts';

// Built from pieces so this file never counts itself.
const SUPPRESSION = new RegExp(
  [['biome', 'ignore'].join('-'), '@ts-' + 'expect-error', '@ts-' + 'ignore'].join('|'),
);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (isSuppressionSource(name)) out.push(p);
  }
  return out;
}

function measureSuppressions(): { count: number; where: string[] } {
  const where: string[] = [];
  for (const file of [...walk('src'), ...walk('tests')]) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (SUPPRESSION.test(line)) where.push(`${file}:${i + 1}`);
      });
  }
  return { count: where.length, where };
}

function measureDuplication(reports: string): { bp: number; where: string[] } {
  const report = JSON.parse(readFileSync(join(reports, 'jscpd-report.json'), 'utf8'));
  const { duplicatedLines, lines } = report.statistics.total;
  const clones = [...report.duplicates].sort((a, b) => b.lines - a.lines);
  const where = clones.map(
    (d) =>
      `src/${d.firstFile.name}:${d.firstFile.start}-${d.firstFile.end} (also src/${d.secondFile.name}:${d.secondFile.start}-${d.secondFile.end})`,
  );
  return { bp: lines === 0 ? 0 : Math.round((duplicatedLines * 10000) / lines), where };
}

function measureComplexity(reports: string): { count: number; where: string[] } {
  const out = readFileSync(join(reports, 'biome.json'), 'utf8');
  const report = JSON.parse(out.slice(out.indexOf('{')));
  const hits: { score: number; at: string }[] = [];
  for (const d of report.diagnostics) {
    if (d.category !== 'lint/complexity/noExcessiveCognitiveComplexity') continue;
    const score = Number(/complexity of (\d+)/.exec(d.description)?.[1] ?? 0);
    hits.push({ score, at: `${d.location.path}:${d.location.start.line} (score ${score})` });
  }
  hits.sort((a, b) => b.score - a.score);
  return { count: hits.length, where: hits.map((h) => h.at) };
}

const reports = process.argv[2];
if (!reports) {
  console.error('quality: run this through `npm run quality` (scripts/quality.sh).');
  process.exit(1);
}
const s = measureSuppressions();
const d = measureDuplication(reports);
const c = measureComplexity(reports);
const current: Metrics = { suppressions: s.count, duplication: d.bp, complexity: c.count };
const offenders: Offenders = { suppressions: s.where, duplication: d.where, complexity: c.where };

if (process.argv.includes('--write')) {
  let baseline: Metrics | null = null;
  try {
    baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));
  } catch {
    // first run: no baseline yet
  }
  if (baseline) {
    const worse = (Object.keys(current) as (keyof Metrics)[]).filter(
      (k) => current[k] > baseline![k],
    );
    if (worse.length > 0) {
      console.error(`quality: refusing to write a worse baseline (${worse.join(', ')}).`);
      process.exit(1);
    }
  }
  writeFileSync(BASELINE_FILE, `${JSON.stringify(current, null, 2)}\n`);
  console.log(`quality: wrote ${BASELINE_FILE}`, current);
  process.exit(0);
}

const baseline: Metrics = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));
const result = compare(baseline, current, offenders);
if (result.ok) {
  console.log('quality: ok', current);
} else {
  for (const m of result.messages) console.error(m);
  process.exit(1);
}
