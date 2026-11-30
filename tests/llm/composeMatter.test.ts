import { describe, expect, it, vi } from 'vitest';
import { getBriefing, getFactor } from '../../src/content/index.ts';
import { type GameState, newGame, reduce } from '../../src/engine/index.ts';
import { buildComposePrompt, composeMatters, needsText } from '../../src/llm/composeMatter.ts';
import type { Sample } from '../../src/llm/sample.ts';

// Slice 1b (#183): the model writes composed scenes; it phrases, the engine decides.

function composedState(): GameState {
  const s = newGame(7);
  const [a, b] = s.pending;
  a!.composed = { seedId: a!.briefingId, factors: [{ id: 'place-hard-winter' }] };
  b!.composed = {
    seedId: b!.briefingId,
    factors: [{ id: 'band-hungry' }, { id: 'place-high-summer' }],
    lastSettled: {
      turn: 0,
      how: getBriefing(b!.briefingId).options[0]!.id,
      by: s.characters[0]!.id,
    },
  };
  for (const p of s.pending.slice(2)) delete p.composed;
  // Hidden truth that must never reach the model.
  s.resources.food = 98765;
  s.resources.cohesion = 54321;
  return s;
}

function stub(text: string | (() => never)) {
  const fn = vi.fn(async () => {
    if (typeof text === 'function') text();
    return { text: text as string, truncated: false };
  });
  return Object.assign(fn, { json: vi.fn(), limits: vi.fn() }) as unknown as Sample &
    ReturnType<typeof vi.fn>;
}

const reply = (s: GameState, ids = s.pending.filter((p) => p.composed).map((p) => p.instanceId)) =>
  JSON.stringify(
    ids.map((id) => ({
      instanceId: id,
      title: `T ${id}`,
      opening: `O ${id}`,
      situation: `S ${id}`,
    })),
  );

describe('composeMatters', () => {
  it('(a) the prompt names every matter, factor and last settlement, and leaks no truth or traits', () => {
    const s = composedState();
    const prompt = buildComposePrompt(s);
    const composed = s.pending.filter((p) => p.composed);
    expect(composed.length).toBe(2);
    for (const p of composed) {
      expect(prompt).toContain(p.instanceId);
      for (const f of p.composed!.factors) expect(prompt).toContain(getFactor(f.id)!.text);
    }
    const b = s.pending[1]!;
    const opt = getBriefing(b.briefingId).options[0]!;
    expect(prompt).toContain('Last settled');
    expect(prompt).toContain(s.characters[0]!.name);
    expect(prompt).toContain(opt.label.slice(0, 20));
    for (const w of ['honesty', 'ambition', 'loyalty', 'competence', 'motivator', 'plotting'])
      expect(prompt.toLowerCase()).not.toContain(w);
    expect(prompt).not.toContain('98765');
    expect(prompt).not.toContain('54321');
    expect(prompt).toContain(`food ${s.believed.food}`);
  });

  it('(b) a good reply becomes setMatterText actions that set composedText', async () => {
    const s = composedState();
    const actions = await composeMatters(s, stub(reply(s)));
    expect(actions).toHaveLength(2);
    expect(actions.every((a) => a.type === 'setMatterText')).toBe(true);
    let next = s;
    for (const a of actions) next = reduce(next, a);
    for (const p of next.pending.filter((x) => x.composed)) {
      expect(p.composedText).toEqual({
        title: `T ${p.instanceId}`,
        opening: `O ${p.instanceId}`,
        situation: `S ${p.instanceId}`,
      });
    }
    expect(needsText(next)).toHaveLength(0);
  });

  it('(c) drops an instanceId that is not pending', async () => {
    const s = composedState();
    const ids = [...s.pending.filter((p) => p.composed).map((p) => p.instanceId), 'ghost-1'];
    const actions = await composeMatters(s, stub(reply(s, ids)));
    expect(actions).toHaveLength(2);
    expect(JSON.stringify(actions)).not.toContain('ghost-1');
  });

  it('(d) bad JSON, a throw, or no model returns [] and leaves state unchanged', async () => {
    const s = composedState();
    const before = JSON.stringify(s);
    expect(await composeMatters(s, stub('not json at all'))).toEqual([]);
    expect(await composeMatters(s, stub('[{"instanceId": 5}]'))).toEqual([]);
    expect(
      await composeMatters(
        s,
        stub(() => {
          throw new Error('boom');
        }),
      ),
    ).toEqual([]);
    expect(await composeMatters(s, null)).toEqual([]);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('(e) calls sample exactly once for a season with two composed matters', async () => {
    const s = composedState();
    const sample = stub(reply(s));
    await composeMatters(s, sample);
    expect(sample).toHaveBeenCalledTimes(1);
  });
});
