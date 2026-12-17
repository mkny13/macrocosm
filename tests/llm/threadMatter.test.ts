import { describe, expect, it, vi } from 'vitest';
import { type GameState, newGame, reduce } from '../../src/engine/index.ts';
import type { Sample } from '../../src/llm/sample.ts';
import {
  buildIgnoredPrompt,
  buildThreadMatterPrompt,
  ignoredThreads,
  judgeIgnored,
  needsThreadText,
  writeThreadMatters,
} from '../../src/llm/threadMatter.ts';

// Threads, model half (#179): the model phrases come-back matters; the engine decides.

function stub(text: string) {
  const fn = vi.fn(async () => ({ text, truncated: false }));
  return Object.assign(fn, { json: vi.fn(), limits: vi.fn() }) as unknown as Sample &
    ReturnType<typeof vi.fn>;
}

/** A game with one thread that has come back as a matter this season. */
function firedState(): GameState {
  let s = reduce(newGame(7), {
    type: 'openThread',
    title: 'The bride in the Ash camp',
    stakes: 'If no one fetches her, the Ash clan takes it as an insult.',
    size: 4,
    about: [newGame(7).characters[0]!.id],
  });
  s = { ...s, threads: [{ ...s.threads![0]!, clock: { filled: 4, size: 4 } }] };
  s = reduce(s, { type: 'endSeason' });
  // Hidden truth that must never reach this prompt.
  s.resources.food = 98765;
  return s;
}

const TRAIT_WORDS = ['competence', 'loyalty', 'honesty', 'ambition', 'skill', 'plotting'];

describe('thread matters written by the model', () => {
  it('the prompt carries the thread and believed numbers, never truth or traits', () => {
    const s = firedState();
    expect(needsThreadText(s)).toHaveLength(1);
    const prompt = buildThreadMatterPrompt(s);
    expect(prompt).toContain('The bride in the Ash camp');
    expect(prompt).toContain(`food ${s.believed.food}`);
    expect(prompt).not.toContain('98765');
    for (const w of TRAIT_WORDS) expect(prompt.toLowerCase()).not.toContain(w);
  });

  it("parses the stub provider's reply into threadText", async () => {
    const s = firedState();
    const p = needsThreadText(s)[0]!;
    const sample = stub(
      JSON.stringify([
        {
          instanceId: p.instanceId,
          presenterId: s.characters[1]!.id,
          situation: 'The Ash clan waits at the ford.',
          ways: ['Fetch her', 'Send gifts', 'Ignore them', 'A fourth too many'],
        },
      ]),
    );
    const actions = await writeThreadMatters(s, sample);
    let t = s;
    for (const a of actions) t = reduce(t, a);
    const written = t.pending.find((x) => x.instanceId === p.instanceId)!.threadText!;
    expect(written.situation).toBe('The Ash clan waits at the ford.');
    expect(written.presenterId).toBe(s.characters[1]!.id);
    expect(written.ways).toEqual(['Fetch her', 'Send gifts', 'Ignore them']);
  });

  it('with no provider or a bad reply nothing is written, so the UI falls back to title and stakes', async () => {
    const s = firedState();
    expect(await writeThreadMatters(s, null)).toEqual([]);
    expect(await writeThreadMatters(s, stub('not json'))).toEqual([]);
    expect(needsThreadText(s)[0]!.threadText).toBeUndefined();
  });
});

describe('ignored threads', () => {
  it('an escalation from the model applies after the season ends; with no model it simply ends', async () => {
    const s = firedState();
    const ignored = ignoredThreads(s, () => false);
    expect(ignored).toHaveLength(1);
    expect(buildIgnoredPrompt(s, ignored)).toContain('The bride in the Ash camp');
    expect(ignoredThreads(s, () => true)).toHaveLength(0);
    const id = ignored[0]!.id;
    const worse = await judgeIgnored(
      s,
      ignored,
      stub(
        JSON.stringify([
          { thread_id: id, end: 'escalate', stakes: 'Now they want blood.', size: 5 },
        ]),
      ),
    );
    let t = reduce(s, { type: 'endSeason' });
    expect(t.threads![0]!.status).toBe('resolved');
    for (const a of worse) t = reduce(t, a);
    expect(t.threads![0]).toMatchObject({
      status: 'open',
      stakes: 'Now they want blood.',
      escalations: 1,
    });
    expect(await judgeIgnored(s, ignored, null)).toEqual([]);
  });
});

describe('chiefdom-era calendar formatting in threadMatter (#531)', () => {
  it('formats current turn, opened turn, and chronicle with Sowing/Harvest in chiefdom era', () => {
    let s = newGame(7, { start: 'settling' });
    const since = s.settlement!.sinceTurn; // turn 16 -> Sowing of year 5
    s = reduce(s, {
      type: 'openThread',
      title: 'The irrigation ditch',
      stakes: 'Water for the terraces.',
      size: 2,
      about: [s.characters[0]!.id],
    });
    s = {
      ...s,
      turn: since + 1, // turn 17 -> Harvest of year 5
      chronicle: [{ turn: since, text: 'Stakes driven at the spring.' }],
      pending: [
        {
          instanceId: 'th-1',
          briefingId: 'thread',
          turn: since + 1,
          threadId: s.threads![0]!.id,
        },
      ],
    };
    const prompt = buildThreadMatterPrompt(s);
    expect(prompt).toContain('It is Harvest of year 5.');
    expect(prompt).toContain('Opened Sowing of year 5.');
    expect(prompt).toContain('- Sowing of year 5: Stakes driven at the spring.');
  });
});
