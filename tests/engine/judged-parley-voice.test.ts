import { describe, expect, it } from 'vitest';
import { newGame, PARLEY_CLAN_CAP, reduce } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { ClanMemoryKind } from '../../src/engine/types.ts';
import { seasonTags, voicesStep } from '../../src/engine/voices.ts';
import type { FreeOrder } from '../../src/llm/audience.ts';
import { parseJudgement } from '../../src/llm/judge.ts';

function spokenParley(kind: ClanMemoryKind, weight: number) {
  let state = newGame(7, { clanCount: 4 });
  state.clans.truth.heron = { placeId: state.world.here, size: 10, feeling: 0, memories: [] };
  state.clans.met = ['heron'];
  state = reduce(state, { type: 'meetClan', clanId: 'heron' });
  const pending = state.pending.find((p) => p.parley)!;
  const order: FreeOrder = {
    id: 'fo9',
    turn: state.turn,
    advisorId: state.characters[0]!.id,
    matterId: pending.instanceId,
    ownCourse: true,
    instructions: 'Speak to the clan.',
  };
  const [action] = parseJudgement(
    [{ order_id: order.id, outcome: 'success', report: 'It is done.', clan: { kind, weight } }],
    [order],
    state,
  );
  return { state: reduce(state, action!), pending, advisorId: order.advisorId };
}

describe('spoken parley verdicts stir the voices', () => {
  it.each([
    { kind: 'marriage', tag: 'marriage', mothers: 1, elders: 0, hunters: 0 },
    { kind: 'gift', tag: 'gift', mothers: 1, elders: 1, hunters: -1 },
    { kind: 'insult', tag: 'feud', mothers: -1, elders: -1, hunters: 1 },
    { kind: 'raid', tag: 'raid', mothers: -1, elders: 0, hunters: 1 },
  ] as const)(
    '$kind records the event and stirs $tag',
    ({ kind, tag, mothers, elders, hunters }) => {
      const { state, pending, advisorId } = spokenParley(kind, 4);
      expect(state.clans.truth.heron!.memories.at(-1)).toMatchObject({ kind, weight: 4 });
      expect(state.resolutions).toContainEqual(
        expect.objectContaining({
          turn: state.turn,
          instanceId: pending.instanceId,
          briefingId: pending.briefingId,
          delegateId: advisorId,
          clanId: 'heron',
          trueEffects: { clan: { kind, weight: 4 } },
        }),
      );
      expect(seasonTags(state)).toEqual([tag]);
      voicesStep(state, Rng.fromSeed(1));
      expect(state.voices.mothers!.trueMood).toBe(mothers);
      expect(state.voices.elders!.trueMood).toBe(elders);
      expect(state.voices['young-hunters']!.trueMood).toBe(hunters);
    },
  );

  it('uses the magnitude of a negative marriage weight, capped like its memory', () => {
    const { state } = spokenParley('marriage', -99);
    expect(state.clans.truth.heron!.memories.at(-1)).toMatchObject({
      kind: 'marriage',
      weight: PARLEY_CLAN_CAP,
    });
    expect(state.resolutions.at(-1)?.trueEffects.clan).toEqual({
      kind: 'marriage',
      weight: PARLEY_CLAN_CAP,
    });
    expect(seasonTags(state)).toEqual(['marriage']);
    voicesStep(state, Rng.fromSeed(1));
    expect(state.voices.mothers!.trueMood).toBe(1);
  });

  it('does not record a resolution or stir voices for a zero-weight effect', () => {
    const { state } = spokenParley('marriage', 0);
    expect(state.clans.truth.heron!.memories).toEqual([]);
    expect(state.resolutions).toEqual([]);
    expect(seasonTags(state)).toEqual([]);
    voicesStep(state, Rng.fromSeed(1));
    expect(state.voices.mothers!.trueMood).toBe(0);
  });
});
