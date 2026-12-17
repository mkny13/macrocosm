import { describe, expect, it, vi } from 'vitest';
import * as content from '../../src/content/index.ts';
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
  it('names the bound clan in the plain clan seed title and text', () => {
    const s = composedState();
    const p = s.pending[0]!;
    p.clanId = 'heron';
    p.composed = { seedId: 'clan-shared-grounds', factors: [] };
    for (const other of s.pending.slice(1)) delete other.composed;

    const prompt = buildComposePrompt(s);
    expect(prompt).toContain('Plain card title: The ground we share with the Heron Folk');
    expect(prompt).toMatch(/Plain card text: .*the Heron Folk hunt where we hunt/);
    expect(prompt).not.toContain('a neighbouring clan');
  });

  it('names the bound clan in a prior settlement and option labels', () => {
    const s = composedState();
    const p = s.pending[0]!;
    const seed = getBriefing('clan-shared-grounds');
    const option = { ...seed.options[0]!, label: 'Share the hunt with {clan}.' };
    const originalGetBriefing = getBriefing;
    const getBriefingSpy = vi
      .spyOn(content, 'getBriefing')
      .mockImplementation((id) =>
        id === seed.id ? { ...seed, options: [option] } : originalGetBriefing(id),
      );
    p.clanId = 'heron';
    p.composed = {
      seedId: seed.id,
      factors: [],
      lastSettled: { turn: 0, how: option.id, by: s.characters[0]!.id },
    };
    for (const other of s.pending.slice(1)) delete other.composed;

    try {
      const prompt = buildComposePrompt(s);
      expect(prompt).toContain('the chief settled this way: "Share the hunt with the Heron Folk."');
      expect(prompt).toContain(
        'The ways the band knows (the scene must not offer or rank these): "Share the hunt with the Heron Folk."',
      );
      expect(prompt).not.toContain('a neighbouring clan');
    } finally {
      getBriefingSpy.mockRestore();
    }
  });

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

  it('(f) parses a valid JSON array even when trailing [brackets] appear in prose', async () => {
    const s = composedState();
    const actions = await composeMatters(s, stub(`${reply(s)} [note: short]`));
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
  });

  it('(g) parses a JSON array containing brackets inside string values', async () => {
    const s = composedState();
    const ids = s.pending.filter((p) => p.composed).map((p) => p.instanceId);
    const text = JSON.stringify(
      ids.map((id) => ({
        instanceId: id,
        title: `T [bracket] ${id}`,
        opening: `O ${id}`,
        situation: `S ${id}`,
      })),
    );
    const actions = await composeMatters(s, stub(`${text} [note: short]`));
    expect(actions).toHaveLength(2);
    expect(actions.every((a) => a.type === 'setMatterText')).toBe(true);
  });

  it('formats current turn and lastSettled turn with Sowing/Harvest in chiefdom era', () => {
    const s = newGame(7, { start: 'settling' });
    const since = s.settlement!.sinceTurn; // turn 16 -> Sowing of year 5
    s.turn = since + 1; // turn 17 -> Harvest of year 5
    const seed = newGame(7).pending[0]!;
    s.pending = [
      {
        ...seed,
        composed: {
          seedId: seed.briefingId,
          factors: [{ id: 'band-hungry' }],
          lastSettled: {
            turn: since,
            how: getBriefing(seed.briefingId).options[0]!.id,
            by: s.characters[0]!.id,
          },
        },
      },
    ];
    const prompt = buildComposePrompt(s);
    expect(prompt).toContain('It is Harvest of year 5.');
    expect(prompt).toContain('Sowing of year 5 the chief settled this way');
  });
});
