import { describe, expect, it } from 'vitest';
import {
  ALL_MOTIVATORS,
  ALL_QUIRKS,
  COUNSEL_LINES,
  type CounselLineDef,
} from '../../src/content/index.ts';
import { COUNSEL_PLACEHOLDERS } from '../../src/content/schema.ts';

const OFFICES = ['elder', 'warleader', 'huntmaster', 'speaker'] as const;

describe('counsel lines content', () => {
  it('has at least 54 lines total, at least 15 per kind, and at least 3 fallbacks per kind', () => {
    expect(COUNSEL_LINES.length).toBeGreaterThanOrEqual(54);
    for (const kind of ['honest', 'agenda', 'undercut'] as const) {
      const ofKind = COUNSEL_LINES.filter((l: CounselLineDef) => l.kind === kind);
      const fallbacks = ofKind.filter((l: CounselLineDef) => !l.when);
      expect(ofKind.length).toBeGreaterThanOrEqual(15);
      expect(fallbacks.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('uses unique ids and only known placeholders', () => {
    const ids = new Set<string>();
    for (const line of COUNSEL_LINES) {
      expect(ids.has(line.id)).toBe(false);
      ids.add(line.id);
      for (const match of line.text.matchAll(/\{([^}]+)\}/g)) {
        expect(COUNSEL_PLACEHOLDERS.has(match[1] ?? '')).toBe(true);
      }
      if (line.kind === 'undercut') {
        expect(line.text).toContain('{presenter}');
      }
    }
  });

  it('covers all four offices, all motivators, and all six quirks', () => {
    const offices = new Set(COUNSEL_LINES.map((l) => l.when?.office).filter(Boolean));
    const motivators = new Set(COUNSEL_LINES.map((l) => l.when?.motivator).filter(Boolean));
    const quirks = new Set(COUNSEL_LINES.flatMap((l) => l.when?.quirks ?? []));
    for (const o of OFFICES) expect(offices.has(o)).toBe(true);
    for (const m of ALL_MOTIVATORS) expect(motivators.has(m)).toBe(true);
    for (const q of ALL_QUIRKS) expect(quirks.has(q)).toBe(true);
  });
});
