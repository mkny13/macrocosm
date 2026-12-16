import { describe, expect, it } from 'vitest';
import { BRIEFINGS, TECHS } from '../../src/content/index.ts';
import { TRIBAL_PITCHES } from '../../src/content/tribal/pitches.ts';

describe('tribal discovery pitches content', () => {
  const tribalTechs = TECHS.filter((t) => t.era === 'tribal');
  const techIds = new Set(TECHS.map((t) => t.id));

  it('defines one pitch per tribal tech (5 total)', () => {
    expect(TRIBAL_PITCHES).toHaveLength(5);
    expect(TRIBAL_PITCHES).toHaveLength(tribalTechs.length);
    const pitchedTechs = new Set(TRIBAL_PITCHES.map((p) => p.pitch?.tech));
    expect(pitchedTechs).toEqual(new Set(tribalTechs.map((t) => t.id)));
  });

  it('all 5 pitches are loaded in BRIEFINGS and each names a real tech', () => {
    for (const pitch of TRIBAL_PITCHES) {
      const loaded = BRIEFINGS.find((b) => b.id === pitch.id);
      expect(loaded, `${pitch.id} should be in BRIEFINGS`).toBeDefined();
      expect(loaded?.pitch?.tech).toBeDefined();
      expect(techIds.has(loaded!.pitch!.tech!)).toBe(true);
    }
  });

  it('each pitch has a back option granting the tech on success and a bury option with presenterMemory', () => {
    for (const pitch of TRIBAL_PITCHES) {
      const loaded = BRIEFINGS.find((b) => b.id === pitch.id)!;
      const techId = loaded.pitch!.tech;

      const back = loaded.options.find((o) => o.id === 'back');
      expect(back, `${loaded.id} must have a back option`).toBeDefined();
      expect(back!.success.techs).toContain(techId);
      expect(back!.partial.techs ?? []).not.toContain(techId);
      expect(back!.failure.techs ?? []).not.toContain(techId);

      const bury = loaded.options.find((o) => o.id === 'bury');
      expect(bury, `${loaded.id} must have a bury option`).toBeDefined();
      expect(bury!.success.presenterMemory?.kind).toBe('passed_over');
      expect(bury!.success.presenterMemory?.weight).toBeGreaterThan(0);
    }
  });
});
