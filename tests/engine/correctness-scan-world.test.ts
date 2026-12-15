import { describe, expect, it } from 'vitest';
import { getSetPiece } from '../../src/content/index.ts';
import {
  acceptJoin,
  clanContactStep,
  makeCharacter,
  newGame,
  refusedClansDrift,
  refuseJoin,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { resolveSetPiece } from '../../src/engine/setpiece.ts';
import { endThread } from '../../src/engine/threads.ts';
import { meetCandidates } from '../../src/engine/trading.ts';

describe('Correctness scan 3/4: world systems (#429)', () => {
  it('acceptJoin should join a clan created by initClans (whose status is undefined, defaulting to free) (#487)', () => {
    const state = newGame(42, { clanCount: 2 });
    const clanId = Object.keys(state.clans.truth)[0]!;
    expect(state.clans.truth[clanId]!.status).toBeUndefined();

    acceptJoin(state, Rng.fromSeed(42), clanId);

    expect(state.clans.truth[clanId]!.status).toBe('joined');
  });

  it('refuseJoin should record a refusal memory on a clan created by initClans (status undefined) (#487)', () => {
    const state = newGame(42, { clanCount: 2 });
    const clanId = Object.keys(state.clans.truth)[0]!;
    const beforeMemories = state.clans.truth[clanId]!.memories.length;

    refuseJoin(state, clanId);

    expect(state.clans.truth[clanId]!.memories.length).toBe(beforeMemories + 1);
    expect(state.clans.truth[clanId]!.memories.at(-1)?.kind).toBe('refusal');
  });

  it('refusedClansDrift should drift a recently-refused clan created by initClans (status undefined) to gone (#487)', () => {
    const state = newGame(42, { clanCount: 2 });
    const clanId = Object.keys(state.clans.truth).find((id) => id !== state.clans.rivalId)!;
    const t = state.clans.truth[clanId]!;
    expect(state.clans.rivalId).toBeTruthy();
    expect(t.status).toBeUndefined();
    t.memories.push({
      id: 'ref-487',
      kind: 'refusal',
      summary: 'Refused',
      turn: state.turn,
      weight: 8,
    });

    let drifted = false;
    for (let s = 1; s < 50; s++) {
      const copy = structuredClone(state);
      refusedClansDrift(copy, Rng.fromSeed(s));
      if (copy.clans.truth[clanId]!.status === 'gone') {
        drifted = true;
        break;
      }
    }
    expect(drifted).toBe(true);
  });

  it('refusedClansDrift should not leave state.clans.rivalId pointing to a clan with status gone (#488)', () => {
    const state = newGame(42, { clanCount: 2 });
    delete state.clans.rivalId;
    state.rivalStrength = 0;
    const clanId = Object.keys(state.clans.truth)[0]!;
    const t = state.clans.truth[clanId]!;
    t.status = 'free';
    t.memories.push({
      id: 'ref-1',
      kind: 'refusal',
      summary: 'Refused',
      turn: state.turn,
      weight: 8,
    });

    // Pick a seed where rng.chance(33) fires on the first clan
    let drifted = false;
    for (let s = 1; s < 50; s++) {
      const copy = structuredClone(state);
      refusedClansDrift(copy, Rng.fromSeed(s));
      if (copy.clans.rivalId === clanId || copy.clans.truth[clanId]!.status === 'gone') {
        drifted = true;
        expect(copy.clans.rivalId).toBe(clanId);
        expect(copy.clans.truth[clanId]!.status).not.toBe('gone');
        break;
      }
    }
    expect(drifted).toBe(true);
  });

  it('clanContactStep should not meet or refresh a clan whose status is gone (#489)', () => {
    const state = newGame(42, { clanCount: 2 });
    const goneId = Object.keys(state.clans.truth)[0]!;
    const gone = state.clans.truth[goneId]!;
    gone.status = 'gone';
    gone.placeId = state.world.here;
    state.clans.met = state.clans.met.filter((id) => id !== goneId);

    clanContactStep(state, Rng.fromSeed(42));

    expect(state.clans.met).not.toContain(goneId);
    expect(state.clans.believed[goneId]).toBeUndefined();
  });

  it('clanContactStep should not meet or refresh a clan whose status is joined (#489)', () => {
    const state = newGame(42, { clanCount: 2 });
    const joinedId = Object.keys(state.clans.truth)[0]!;
    const joined = state.clans.truth[joinedId]!;
    joined.status = 'joined';
    joined.placeId = state.world.here;
    state.clans.met = state.clans.met.filter((id) => id !== joinedId);

    clanContactStep(state, Rng.fromSeed(42));

    expect(state.clans.met).not.toContain(joinedId);
    expect(state.clans.believed[joinedId]).toBeUndefined();
  });

  it('clanContactStep speaker should not refresh beliefs of met gone or joined clans (#489)', () => {
    const state = newGame(42, { clanCount: 2 });
    const rng = Rng.fromSeed(42 + 77);
    const speaker = makeCharacter(rng, state, 'speaker');
    speaker.alive = true;
    state.nextId += 1;
    state.characters.push(speaker);

    for (const status of ['gone', 'joined'] as const) {
      const clone = structuredClone(state);
      const clanId = Object.keys(clone.clans.truth)[0]!;
      const t = clone.clans.truth[clanId]!;
      t.status = status;
      t.placeId = clone.world.here;
      clone.clans.met = [clanId];
      clone.clans.believed = {};
      clone.turn = 3;

      clanContactStep(clone, Rng.fromSeed(42));

      expect(clone.clans.met).toContain(clanId);
      expect(clone.clans.believed[clanId]?.lastHeard).not.toBe(3);
      expect(clone.clans.believed[clanId]).toBeUndefined();
    }
  });

  it('meetCandidates should exclude joined and gone clans from trading meets (#490)', () => {
    const state = newGame(42, { clanCount: 2 });
    const [clanA, clanB] = Object.keys(state.clans.truth);
    state.clans.met = [clanA!, clanB!];
    state.clans.truth[clanA!]!.placeId = state.world.here;
    state.clans.truth[clanA!]!.feeling = 50;
    state.clans.truth[clanA!]!.status = 'joined';
    state.clans.truth[clanB!]!.placeId = state.world.here;
    state.clans.truth[clanB!]!.feeling = 50;
    state.clans.truth[clanB!]!.status = 'gone';

    const def = getSetPiece('trading-meet')!;
    const candidates = meetCandidates(state, def);

    expect(candidates).toEqual([]);
  });

  it('endThread(state, id, "resolved") should set thread.ended so immediate escalation is allowed (#491)', () => {
    const state = newGame(42, { clanCount: 2 });
    state.turn = 3;
    state.threads = [
      {
        id: 't1',
        title: 'Unpaid debt',
        stakes: 'They expect meat.',
        about: [],
        opened: 1,
        clock: { filled: 4, size: 4 },
        status: 'fired',
        penalty: { resources: { food: -5 } },
        escalations: 0,
      },
    ];

    expect(endThread(state, 't1', 'resolved')).toBe(true);
    expect(state.threads[0]!.ended).toBe(3);
  });

  it.fails('resolveSetPiece should not record a hunter lie without a resolution entry when the chief leads the hunt (#492)', () => {
    const state = newGame(42, { clanCount: 2 });
    const hunter = state.characters.find((c) => c.office === 'huntmaster')!;
    hunter.traits.honesty = 0;
    hunter.fear = 100;

    const def = getSetPiece('the-great-hunt')!;
    const active = {
      defId: def.id,
      stepIndex: 2,
      choices: {
        0: { optionId: 'aurochs', roleCharacterId: 'chief' },
        1: { optionId: 'stalk', roleCharacterId: 'chief' },
      },
    };

    let sawChiefLie = false;
    for (let s = 1; s < 100; s++) {
      const copy = structuredClone(state);
      const res = resolveSetPiece(copy, Rng.fromSeed(s), def, active);
      if (res.outcome !== 'success' && res.lied) {
        sawChiefLie = true;
        expect(copy.resolutions.some((r) => r.briefingId === def.id && r.lied)).toBe(true);
        break;
      }
    }
    expect(sawChiefLie).toBe(true);
  });
});
