import { describe, expect, it } from 'vitest';
import { ARRIVALS, BRIEFINGS, TECHS } from '../../src/content/index.ts';
import { BACKSTORY_FLAGS } from '../../src/engine/game.ts';

const techIds = new Set(TECHS.map((t) => t.id));
const flagsSet = new Set([
  ...BRIEFINGS.flatMap((b) =>
    b.options.flatMap((o) =>
      [o.success, o.partial, o.failure, o.divert ?? {}].flatMap((e) => e.flags ?? []),
    ),
  ),
  ...BACKSTORY_FLAGS,
  'rival-threat',
  'stranger-contact',
]);

describe('content', () => {
  it('has unique briefing ids', () => {
    expect(new Set(BRIEFINGS.map((b) => b.id)).size).toBe(BRIEFINGS.length);
  });

  it.each(BRIEFINGS.map((b) => [b.id, b] as const))('%s is well-formed', (_id, b) => {
    expect(new Set(b.options.map((o) => o.id)).size).toBe(b.options.length);
    for (const t of [...(b.when.requiresTechs ?? []), ...(b.when.forbidsTechs ?? [])])
      expect(techIds).toContain(t);
    for (const f of b.when.requiresFlags ?? []) expect(flagsSet).toContain(f);
    const placeholders =
      (b.body + b.options.map((o) => o.done).join(' ')).match(/\{(\w+)\}/g) ?? [];
    for (const p of placeholders)
      expect(['{presenter}', '{tribe}', '{leader}', '{rival}']).toContain(p);
    for (const o of b.options) {
      for (const e of [o.success, o.partial, o.failure, o.divert ?? {}]) {
        for (const t of e.techs ?? []) expect(techIds).toContain(t);
      }
    }
  });

  it('arrivals are well-formed', () => {
    expect(ARRIVALS.length).toBeGreaterThan(0);
    for (const a of ARRIVALS) {
      expect(['warleader', 'speaker']).toContain(a.office);
      for (const t of [...(a.when.requiresTechs ?? []), ...(a.when.forbidsTechs ?? [])])
        expect(techIds).toContain(t);
      for (const f of a.when.requiresFlags ?? []) expect(flagsSet).toContain(f);
      const placeholders = a.logText.match(/\{(\w+)\}/g) ?? [];
      for (const p of placeholders)
        expect(['{presenter}', '{tribe}', '{leader}', '{rival}']).toContain(p);
    }
  });

  it('tech prerequisites exist', () => {
    for (const t of TECHS) for (const r of t.requires) expect(techIds).toContain(r);
  });

  it('every tech can be granted by some briefing', () => {
    const granted = new Set(
      BRIEFINGS.flatMap((b) =>
        b.options.flatMap((o) => [o.success, o.partial].flatMap((e) => e.techs ?? [])),
      ),
    );
    for (const t of TECHS) expect(granted).toContain(t.id);
  });

  it('the victory flag is reachable', () => {
    expect(flagsSet).toContain('clans-joined');
  });
});
