import { describe, expect, it } from 'vitest';
import { CUSTOMS, VOICES } from '../../src/content/index.ts';
import { customSchema } from '../../src/content/schema.ts';

describe('customs content', () => {
  it('has 9 customs across 3 paths of 3 that parse with customSchema', () => {
    expect(CUSTOMS).toHaveLength(9);
    for (const c of CUSTOMS) {
      expect(() => customSchema.parse(c)).not.toThrow();
    }
    const ids = new Set(CUSTOMS.map((c) => c.id));
    expect(ids.size).toBe(9);

    const byPath = new Map<string, (typeof CUSTOMS)[number][]>();
    for (const c of CUSTOMS) {
      const list = byPath.get(c.path) ?? [];
      list.push(c);
      byPath.set(c.path, list);
    }
    expect(byPath.size).toBe(3);
    for (const [, list] of byPath) {
      expect(list).toHaveLength(3);
    }
  });

  it('every requires exists and forms an acyclic chain within its path', () => {
    const byId = new Map(CUSTOMS.map((c) => [c.id, c]));
    const byPath = new Map<string, (typeof CUSTOMS)[number][]>();
    for (const c of CUSTOMS) {
      if (c.requires) {
        const req = byId.get(c.requires);
        expect(req, `${c.id} requires unknown ${c.requires}`).toBeDefined();
        expect(req!.path).toBe(c.path);
      }
      const list = byPath.get(c.path) ?? [];
      list.push(c);
      byPath.set(c.path, list);
    }

    // Check no cycles and each path is a single chain of length 3
    for (const [path, list] of byPath) {
      const roots = list.filter((c) => !c.requires);
      expect(roots, `${path} should have 1 root`).toHaveLength(1);
      const chain: string[] = [roots[0]!.id];
      while (chain.length < list.length) {
        const prev = chain[chain.length - 1]!;
        const next = list.filter((c) => c.requires === prev);
        expect(next, `${path} should have 1 step after ${prev}`).toHaveLength(1);
        expect(chain).not.toContain(next[0]!.id);
        chain.push(next[0]!.id);
      }
      expect(chain).toHaveLength(3);
    }
  });

  it('uses valid voice ids, integer upkeep, negative revoke cohesion, and disjoint approves/offends', () => {
    const voiceIds = new Set(VOICES.map((v) => v.id));
    for (const c of CUSTOMS) {
      for (const vid of Object.keys(c.voices)) {
        expect(voiceIds.has(vid), `${c.id} uses unknown voice ${vid}`).toBe(true);
      }
      for (const val of Object.values(c.upkeep)) {
        expect(Number.isInteger(val)).toBe(true);
      }
      expect(c.revoke.cohesion).toBeLessThan(0);
      for (const m of c.approves) {
        expect(c.offends).not.toContain(m);
      }
    }
  });
});
