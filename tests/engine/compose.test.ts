import { describe, expect, it } from 'vitest';
import { BRIEFINGS, FACTORS, getBriefing, getFactor } from '../../src/content/index.ts';
import { factorSchema } from '../../src/content/schema.ts';
import { drawBriefings, eligible } from '../../src/engine/briefings.ts';
import {
  composedScalePct,
  lastSettledOf,
  pickFactors,
  SEED_COOLDOWN,
  scaleEffects,
} from '../../src/engine/compose.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { GameState, Memory } from '../../src/engine/types.ts';

/** New game where the first non-once matter has been ordered and the season ended. */
function settleOne(seed: number) {
  let s = newGame(seed);
  const p = s.pending.find((x) => x.composed && !getBriefing(x.briefingId).once)!;
  const b = getBriefing(p.briefingId);
  const opt = (p.options ?? b.options)[0]!;
  const delegate = s.characters.find((c) => opt.delegates.includes(c.office)) ?? s.characters[0]!;
  s = reduce(s, {
    type: 'order',
    order: { instanceId: p.instanceId, optionId: opt.id, delegateId: delegate.id },
  });
  const turn = s.turn;
  s = reduce(s, { type: 'endSeason' });
  return { s, seedId: p.briefingId, optionId: opt.id, delegateId: delegate.id, turn };
}

function drawAt(s: GameState, turn: number, rngSeed: number): GameState {
  const c = structuredClone(s);
  c.turn = turn;
  c.pending = [];
  c.status = { kind: 'playing' };
  drawBriefings(c, Rng.fromSeed(rngSeed));
  return c;
}

describe('composed matters', () => {
  it('(a) a settled seed is never drawn for the next 4 seasons', () => {
    const { s, seedId, turn } = settleOne(3);
    expect(lastSettledOf(s, seedId)?.turn).toBe(turn);
    for (let t = turn + 1; t <= turn + SEED_COOLDOWN; t++) {
      for (let r = 0; r < 50; r++) {
        const d = drawAt(s, t, r + 1);
        expect(d.pending.map((p) => p.briefingId)).not.toContain(seedId);
      }
    }
    // Control: after the cooldown it can come back.
    let back = 0;
    for (let r = 0; r < 300; r++)
      if (
        drawAt(s, turn + SEED_COOLDOWN * 2 + 1, r + 1).pending.some((p) => p.briefingId === seedId)
      )
        back++;
    expect(back).toBeGreaterThan(0);
  });

  it('(b) a returning seed carries how it was last settled', () => {
    const { s, seedId, optionId, delegateId, turn } = settleOne(3);
    let found: GameState['pending'][number] | undefined;
    for (let r = 0; r < 500 && !found; r++) {
      const d = drawAt(s, turn + 12, r + 1);
      found = d.pending.find((p) => p.briefingId === seedId);
    }
    expect(found?.composed?.lastSettled).toEqual({ turn, how: optionId, by: delegateId });
  });

  it('(c) hunger draws band factors more often than a fed state', () => {
    const base = newGame(5);
    const count = (food: number) => {
      const st = structuredClone(base);
      st.believed.food = food;
      st.believed.population = 60;
      let n = 0;
      for (let r = 0; r < 200; r++) {
        const seed = BRIEFINGS.find((b) => b.era === 'tribal' && eligible(st, b))!;
        const f = pickFactors(st, seed, Rng.fromSeed(r + 1));
        if (f.some((x) => getFactor(x.id)?.family === 'band')) n++;
      }
      return n;
    };
    // fed: no band factor is eligible at all; hungry: band factors are tripled
    expect(count(30)).toBeGreaterThan(count(200));
  });

  it('(d) an advisor with a 1-turn-old grudge is the subject of a people factor', () => {
    const st = newGame(5);
    st.turn = 6;
    const adv = st.characters[0]!;
    const memory: Memory = {
      id: 'mx',
      kind: 'rebuked',
      summary: 'x',
      turn: 5,
      weight: 3,
    };
    adv.memories = [memory];
    const seed = BRIEFINGS.find((b) => b.era === 'tribal' && eligible(st, b))!;
    let hits = 0;
    for (let r = 0; r < 100; r++) {
      const f = pickFactors(st, seed, Rng.fromSeed(r + 1));
      if (f.some((x) => x.id === 'people-grudge' && x.subjectId === adv.id)) hits++;
    }
    expect(hits).toBeGreaterThan(10);
  });

  it('factor picks do not advance the main rng', () => {
    const st = newGame(5);
    const rng = Rng.fromSeed(9);
    const before = rng.state();
    pickFactors(st, BRIEFINGS[0]!, rng);
    expect(rng.state()).toEqual(before);
  });

  it('(e) setMatterText sets text on a pending instance and refuses an unknown one', () => {
    const s = newGame(5);
    const id = s.pending[0]!.instanceId;
    const act = { title: 'T', opening: 'O', situation: 'S' };
    const ok = reduce(s, { type: 'setMatterText', instanceId: id, ...act });
    expect(ok.pending[0]!.composedText).toEqual(act);
    expect(reduce(s, { type: 'setMatterText', instanceId: 'nope', ...act })).toBe(s);
    expect(reduce(s, { type: 'setMatterText', instanceId: id, ...act, title: '' })).toBe(s);
    expect(
      reduce(s, { type: 'setMatterText', instanceId: id, ...act, opening: 'x'.repeat(601) }),
    ).toBe(s);
  });

  it('(f) scalePct 120 turns +5 into +6 and -5 into -6', () => {
    expect(scaleEffects({ resources: { food: 5 } }, 120).resources?.food).toBe(6);
    expect(scaleEffects({ resources: { food: -5 } }, 120).resources?.food).toBe(-6);
    expect(scaleEffects({ resources: { food: 5 }, rivalStrength: -5 }, 100)).toEqual({
      resources: { food: 5 },
      rivalStrength: -5,
    });
    const f = getFactor('band-hungry')!;
    expect(
      composedScalePct({
        briefingId: 'x',
        instanceId: 'i',
        turn: 0,
        composed: { seedId: 'x', factors: [{ id: f.id }] },
      }),
    ).toBe(f.scalePct);
  });

  it('(g) the content schema rejects scalePct 200', () => {
    const f = FACTORS[0]!;
    expect(factorSchema.safeParse({ ...f, scalePct: 200 }).success).toBe(false);
    expect(factorSchema.safeParse({ ...f, scalePct: 79 }).success).toBe(false);
    expect(factorSchema.safeParse({ ...f, scalePct: 125 }).success).toBe(true);
  });

  it('ships 15 factors, 3 per family', () => {
    expect(FACTORS).toHaveLength(15);
    for (const fam of ['place', 'band', 'people', 'outsiders', 'history'])
      expect(FACTORS.filter((f) => f.family === fam)).toHaveLength(3);
  });
});
