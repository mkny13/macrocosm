import { describe, expect, it } from 'vitest';
import {
  compare,
  isSuppressionSource,
  type Metrics,
  type Offenders,
  parseComplexity,
} from '../../scripts/quality-compare.ts';

const base: Metrics = { suppressions: 16, duplication: 500, complexity: 4 };
const none: Offenders = { suppressions: [], duplication: [], complexity: [] };
const offenders: Offenders = {
  suppressions: ['src/a.ts:10', 'src/b.ts:20'],
  duplication: ['src/c.ts:5-30 (also src/d.ts:7-32)'],
  complexity: ['src/e.ts:99'],
};

describe('quality ratchet compare', () => {
  it('passes when every metric equals the baseline', () => {
    const r = compare(base, { ...base }, none);
    expect(r.ok).toBe(true);
    expect(r.messages).toEqual([]);
  });

  it('fails on more suppressions, naming old, new, file:line and the fix', () => {
    const r = compare(base, { ...base, suppressions: 17 }, offenders);
    expect(r.ok).toBe(false);
    const text = r.messages.join('\n');
    expect(text).toContain('suppressions');
    expect(text).toContain('16');
    expect(text).toContain('17');
    expect(text).toContain('src/a.ts:10');
    expect(text).toContain('fix the cause instead of suppressing');
  });

  it('fails on more duplication, naming old, new, location and the fix', () => {
    const r = compare(base, { ...base, duplication: 650 }, offenders);
    expect(r.ok).toBe(false);
    const text = r.messages.join('\n');
    expect(text).toContain('duplication');
    expect(text).toContain('500');
    expect(text).toContain('650');
    expect(text).toContain('src/c.ts:5-30');
    expect(text).toContain('extract a helper');
    expect(text).toContain('src/content');
  });

  it('fails on more complex functions, naming old, new, file:line and the fix', () => {
    const r = compare(base, { ...base, complexity: 5 }, offenders);
    expect(r.ok).toBe(false);
    const text = r.messages.join('\n');
    expect(text).toContain('complexity');
    expect(text).toContain('src/e.ts:99');
    expect(text).toContain('extract a helper');
  });

  it.each([
    ['suppressions', 15],
    ['duplication', 400],
    ['complexity', 3],
  ] as const)('fails when %s improves, asking to lower the baseline', (metric, n) => {
    const r = compare(base, { ...base, [metric]: n }, none);
    expect(r.ok).toBe(false);
    const text = r.messages.join('\n');
    expect(text).toContain(metric);
    expect(text).toContain(`lower \`scripts/quality-baseline.json\` to ${n}`);
  });

  it('reports every metric that moved', () => {
    const r = compare(base, { suppressions: 20, duplication: 100, complexity: 4 }, offenders);
    expect(r.messages).toHaveLength(2);
  });
});

describe('suppression scan file types', () => {
  it.each(['a.ts', 'a.tsx', 'a.css', 'a.js', 'a.jsx', 'a.json', 'a.jsonc', 'a.mjs', 'a.cjs'])(
    'scans %s',
    (name) => expect(isSuppressionSource(name)).toBe(true),
  );
  it.each(['a.md', 'a.png', 'a.svg'])('skips %s', (name) =>
    expect(isSuppressionSource(name)).toBe(false),
  );
});

describe('quality ratchet parseComplexity', () => {
  const diag = (path: string, line: number, text: Record<string, string>) => ({
    category: 'lint/complexity/noExcessiveCognitiveComplexity',
    location: { path, start: { line } },
    ...text,
  });

  it('reads the score from message and sorts highest first', () => {
    const where = parseComplexity({
      diagnostics: [
        diag('src/a.ts', 1, { message: 'Excessive complexity of 29 detected (max: 25).' }),
        diag('src/new.ts', 7, { message: 'Excessive complexity of 80 detected (max: 25).' }),
        {
          category: 'lint/style/useTemplate',
          message: 'x',
          location: { path: 'z', start: { line: 1 } },
        },
      ],
    });
    expect(where).toEqual(['src/new.ts:7 (score 80)', 'src/a.ts:1 (score 29)']);
  });

  it('falls back to description', () => {
    const where = parseComplexity({
      diagnostics: [diag('src/a.ts', 2, { description: 'Excessive complexity of 31 detected' })],
    });
    expect(where).toEqual(['src/a.ts:2 (score 31)']);
  });
});
