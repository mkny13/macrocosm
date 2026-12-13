import { describe, expect, it } from 'vitest';
import { COUNSEL_LINES } from '../../src/content/index.ts';
import { newGame } from '../../src/engine/game.ts';
import { attachOpinions } from '../../src/engine/opinions.ts';
import { Rng } from '../../src/engine/rng.ts';
import { opinionText, selectCounselPool } from '../../src/engine/text.ts';
import type { Character, GameState, OptionDef, Pending } from '../../src/engine/types.ts';

const SAMPLE_OPTION: OptionDef = {
  id: 'send-scouts',
  label: 'Send the scouts.',
  clarity: 70,
  difficulty: 30,
  delegates: ['huntmaster'],
  tempts: ['glory'],
  offends: [],
  success: { resources: { food: 2 } },
  partial: {},
  failure: {},
  done: 'sent the scouts',
};

function makeSpeaker(overrides: Partial<Character>): Character {
  const base = newGame(1).characters[0] as Character;
  return { ...base, ...overrides };
}

describe('counsel line selection', () => {
  it('(a) a line whose when matches more criteria beats a fallback for the same speaker', () => {
    const state = newGame(1);
    const elder = makeSpeaker({ office: 'elder', motivator: 'faith', quirks: ['pious'] });
    const pool = selectCounselPool(state, elder, 'honest', undefined);
    expect(pool.length).toBeGreaterThan(0);
    for (const line of pool) {
      expect(line.when).toBeDefined();
    }
    const fallbackIds = new Set(
      COUNSEL_LINES.filter((l) => l.kind === 'honest' && !l.when).map((l) => l.id),
    );
    for (let i = 0; i < 30; i++) {
      const text = opinionText(
        state,
        elder,
        'honest',
        undefined,
        SAMPLE_OPTION,
        Rng.fromSeed(i + 1),
      );
      const matched = COUNSEL_LINES.find(
        (l) =>
          text ===
          l.text
            .replaceAll('{labelLower}', 'send the scouts')
            .replaceAll('{label}', 'Send the scouts')
            .replaceAll('{presenter}', 'the one who brought this'),
      );
      expect(matched).toBeDefined();
      expect(fallbackIds.has(matched?.id ?? '')).toBe(false);
    }
  });

  it('(b) a line whose when fails is never chosen', () => {
    const state: GameState = {
      ...newGame(2),
      turn: 1, // not winter (3)
      believed: { food: 100, population: 20, warriors: 10, cohesion: 70, knowledge: 10 },
    };
    const speaker = makeSpeaker({
      office: 'speaker',
      motivator: 'duty',
      quirks: [],
      rivalId: null,
    });
    const pools = (['honest', 'agenda', 'undercut'] as const).flatMap((kind) =>
      selectCounselPool(state, speaker, kind, undefined),
    );
    for (const line of pools) {
      const w = line.when;
      if (!w) continue;
      if (w.office !== undefined) expect(w.office).toBe('speaker');
      if (w.motivator !== undefined) expect(w.motivator).toBe('duty');
      expect(w.quirks).toBeUndefined();
      if (w.season !== undefined) expect(w.season).toBe(1);
      if (w.hungry !== undefined) expect(w.hungry).toBe(false);
      if (w.rivalPresenter !== undefined) expect(w.rivalPresenter).toBe(false);
    }
  });

  it('(c) the same seed and matter give the same line (determinism)', () => {
    const s1 = newGame(42);
    const s2 = newGame(42);
    const presenter = s1.characters[0];
    const p1: Pending = { ...s1.pending[0]!, opinions: undefined };
    const p2: Pending = { ...s2.pending[0]!, opinions: undefined };
    attachOpinions(s1, p1, presenter);
    attachOpinions(s2, p2, presenter);
    expect(p1.opinions).toEqual(p2.opinions);
  });

  it('(d) over 200 seeds, honest opinions from a faith-motivated elder and a glory-motivated hunter produce different line sets', () => {
    const state = newGame(5);
    const faithElder = makeSpeaker({ id: 'e1', office: 'elder', motivator: 'faith', quirks: [] });
    const gloryHunter = makeSpeaker({
      id: 'h1',
      office: 'huntmaster',
      motivator: 'glory',
      quirks: [],
    });
    const elderLines = new Set<string>();
    const hunterLines = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      elderLines.add(
        opinionText(state, faithElder, 'honest', undefined, SAMPLE_OPTION, Rng.fromSeed(seed)),
      );
      hunterLines.add(
        opinionText(state, gloryHunter, 'honest', undefined, SAMPLE_OPTION, Rng.fromSeed(seed)),
      );
    }
    expect(elderLines).not.toEqual(hunterLines);
    const overlap = [...elderLines].filter((l) => hunterLines.has(l));
    expect(overlap.length).toBeLessThan(Math.min(elderLines.size, hunterLines.size));
  });
});
