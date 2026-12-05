import { describe, expect, it } from 'vitest';
import { getBriefing } from '../../src/content/index.ts';
import {
  acceptJoin,
  clanFits,
  clanName,
  fill,
  JOIN_FOOD_PER_PERSON,
  JOIN_POPULATION_CAP_PCT,
  JOIN_REQUEST_FIRST_SEASONS,
  JOIN_REQUEST_MIN_FEELING,
  joinRequestReady,
  moveClans,
  newGame,
  OFFICES,
  parleyAllowed,
  REFUSAL_AGE_SEASONS,
  REFUSAL_FEELING_WEIGHT,
  raiderStep,
  reduce,
  refusedClansDrift,
  refuseJoin,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { gameStateSchema } from '../../src/engine/saveSchema.ts';
import { endSeason } from '../../src/engine/season.ts';
import { voiceMarks, voicesStep } from '../../src/engine/voices.ts';
import { buildBrief, parleyChiefIds } from '../../src/llm/audience.ts';

function setupWarmHungryClan(seed = 42) {
  const state = newGame(seed, { clanCount: 2 });
  state.turn = 3; // Winter (season 3), past first two seasons
  const ids = Object.keys(state.clans.truth).sort();
  const clanId = ids.find((id) => id !== state.clans.rivalId) ?? ids[0]!;
  const truth = state.clans.truth[clanId]!;
  if (!state.clans.met.includes(clanId)) state.clans.met.push(clanId);
  truth.feeling = JOIN_REQUEST_MIN_FEELING + 15;
  truth.status = 'free';
  truth.size = 12;
  if (truth.identity) {
    truth.identity.needs = ['game'];
    truth.identity.chief.motivator = 'kin';
  }
  truth.memories.push(
    { id: 'cm-gift', kind: 'gift', summary: 'Shared meat in winter', turn: 1, weight: 8 },
    { id: 'cm-raid', kind: 'raid', summary: 'Raiders struck their camp', turn: 2, weight: -6 },
  );
  return { state, clanId };
}

describe('clan joining (#239)', () => {
  it('trigger fires only for a met, warm, needy, free clan after the first two seasons and is deterministic', () => {
    const { state, clanId } = setupWarmHungryClan(101);

    // Not in first two seasons
    state.turn = 1;
    expect(joinRequestReady(state, Rng.fromSeed(1))).toBeUndefined();
    state.turn = 3;

    // Not if unmet
    state.clans.met = state.clans.met.filter((id) => id !== clanId);
    expect(joinRequestReady(state, Rng.fromSeed(1))).toBeUndefined();
    state.clans.met.push(clanId);

    // Not if cold
    const savedFeeling = state.clans.truth[clanId]!.feeling;
    state.clans.truth[clanId]!.feeling = JOIN_REQUEST_MIN_FEELING - 1;
    expect(joinRequestReady(state, Rng.fromSeed(1))).toBeUndefined();
    state.clans.truth[clanId]!.feeling = savedFeeling;

    // Fires and is deterministic for a fixed seed
    const a = joinRequestReady(state, Rng.fromSeed(999));
    const b = joinRequestReady(state, Rng.fromSeed(999));
    expect(a).toEqual({ clanId });
    expect(b).toEqual(a);

    // At most one open request at a time
    state.pending.push({
      briefingId: 'clan-join-request',
      instanceId: 'b999',
      turn: state.turn,
      clanId,
      joinRequest: { clanId },
    });
    expect(joinRequestReady(state, Rng.fromSeed(999))).toBeUndefined();
  });

  it('does not re-ask while refusal memory is recent, but can ask again once it ages', () => {
    const { state, clanId } = setupWarmHungryClan(202);
    state.turn = JOIN_REQUEST_FIRST_SEASONS + 1;
    state.clans.truth[clanId]!.memories.push({
      id: 'cm-ref',
      kind: 'refusal',
      summary: 'Turned away',
      turn: state.turn - 1,
      weight: -REFUSAL_FEELING_WEIGHT,
    });
    expect(joinRequestReady(state, Rng.fromSeed(7))).toBeUndefined();

    state.turn += REFUSAL_AGE_SEASONS + 2;
    // Still needy in winter (season 3)
    state.turn = state.turn - (state.turn % 4) + 3;
    expect(joinRequestReady(state, Rng.fromSeed(7))).toEqual({ clanId });
  });

  it('accepting adds population (integer), warriors, food strain, joined voice, and newcomer council chief', () => {
    const { state, clanId } = setupWarmHungryClan(303);
    const beforePop = state.resources.population;
    const beforeWarriors = state.resources.warriors;
    const beforeFood = state.resources.food;
    const beforeChars = state.characters.length;
    const clanSize = state.clans.truth[clanId]!.size;

    acceptJoin(state, Rng.fromSeed(12), clanId);

    const expectedPopAdd = Math.min(
      clanSize,
      Math.floor((beforePop * JOIN_POPULATION_CAP_PCT) / 100),
    );
    expect(Number.isInteger(state.resources.population)).toBe(true);
    expect(state.resources.population).toBe(beforePop + expectedPopAdd);
    expect(state.resources.warriors).toBeGreaterThan(beforeWarriors);
    expect(state.resources.food).toBe(beforeFood - expectedPopAdd * JOIN_FOOD_PER_PERSON);
    expect(state.clans.truth[clanId]!.status).toBe('joined');
    expect(state.flags).toContain('clans-joined');

    // Dynamic voice added and visible in voiceMarks & drifted in voicesStep
    const voiceId = `joined:${clanId}`;
    expect(state.voices[voiceId]).toEqual({ trueMood: 0, believedMood: 0 });
    const marks = voiceMarks(state);
    const joinedMark = marks.find((m) => m.id === voiceId);
    expect(joinedMark?.name).toBe(clanName(state, clanId));
    state.voices[voiceId]!.trueMood = 2;
    voicesStep(state, Rng.fromSeed(5));
    expect(state.voices[voiceId]!.trueMood).toBeLessThanOrEqual(2);

    // Newcomer chief is put forward as a candidate (not yet seated), backed by the joined voice
    expect(state.characters.length).toBe(beforeChars);
    expect(state.characters.some((c) => c.clanId === clanId)).toBe(false);
    const appointPending = state.pending.find((p) => p.candidates && p.office);
    expect(appointPending).toBeDefined();
    const chiefCand = appointPending!.candidates!.find((c) => c.backer.kind === 'voice');
    expect(chiefCand).toBeDefined();
    expect(chiefCand!.backer).toEqual({
      kind: 'voice',
      id: voiceId,
      name: clanName(state, clanId),
    });
    expect(chiefCand!.name).toBe(state.clans.truth[clanId]!.identity!.chief.name);
    expect(['kin', 'power']).toContain(chiefCand!.motivator);
    expect(chiefCand!.clanId).toBe(clanId);
    expect(chiefCand!.memories?.length).toBeGreaterThanOrEqual(2);
    expect(OFFICES).toContain(chiefCand!.office);
    const matchingOpt = appointPending!.options?.find((o) => o.id === chiefCand!.id);
    expect(matchingOpt).toBeDefined();
    expect(matchingOpt!.label).toBe(`Appoint ${chiefCand!.name} (${chiefCand!.backer.name})`);
    const parsed = gameStateSchema.parse(state);
    const parsedAppoint = parsed.pending.find((p) => p.instanceId === appointPending!.instanceId);
    const parsedCand = parsedAppoint?.candidates?.find((c) => c.id === chiefCand!.id);
    expect(parsedCand).toBeDefined();
    expect(parsedCand!.backer.kind).toBe('voice');
    expect(parsedCand!.backer).toEqual(chiefCand!.backer);
    expect(parsedCand!.clanId).toBe(clanId);
    expect(parsedCand!.memories).toEqual(chiefCand!.memories);
  });

  it('appointing the joined-chief candidate seats them with clanId/memories and lifts the joined voice', () => {
    const { state, clanId } = setupWarmHungryClan(304);
    acceptJoin(state, Rng.fromSeed(12), clanId);

    const voiceId = `joined:${clanId}`;
    const beforeVoice = { ...state.voices[voiceId]! };
    const beforeChars = state.characters.length;
    const appointPending = state.pending.find((p) => p.candidates && p.office)!;
    const chiefCand = appointPending.candidates!.find((c) => c.backer.kind === 'voice')!;

    const next = reduce(state, {
      type: 'appoint',
      instanceId: appointPending.instanceId,
      candidateId: chiefCand.id,
    });

    expect(next.characters.length).toBe(beforeChars + 1);
    const chief = next.characters[next.characters.length - 1]!;
    expect(chief.name).toBe(chiefCand.name);
    expect(chief.office).toBe(appointPending.office);
    expect(chief.clanId).toBe(clanId);
    expect(chief.memories.length).toBeGreaterThanOrEqual(2);
    expect(next.voices[voiceId]!.trueMood).toBeGreaterThan(beforeVoice.trueMood);
    expect(next.voices[voiceId]!.believedMood).toBeGreaterThan(beforeVoice.believedMood);
  });

  it('if all council offices are filled, the newcomer sits with no office and no office is duplicated', () => {
    const { state, clanId } = setupWarmHungryClan(404);
    for (const office of OFFICES) {
      if (!state.characters.some((c) => c.alive && c.office === office)) {
        state.characters.push({
          ...state.characters[0]!,
          id: `c-fill-${office}`,
          office,
          alive: true,
        });
      }
    }
    const beforePop = state.resources.population;
    acceptJoin(state, Rng.fromSeed(15), clanId);
    const chief = state.characters[state.characters.length - 1]!;
    expect(chief.clanId).toBe(clanId);
    expect(chief.office).toBeUndefined();
    const held = state.characters.filter((c) => c.alive && c.office).map((c) => c.office);
    expect(new Set(held).size).toBe(held.length);
    expect(state.resources.population).toBeGreaterThan(beforePop);
    expect(state.voices[`joined:${clanId}`]).toBeDefined();
    expect(() => gameStateSchema.parse(state)).not.toThrow();
  });

  it('a joined clan no longer moves, sends meets, fits clan situations, or turns raider', () => {
    const { state, clanId } = setupWarmHungryClan(505);
    const startPlace = state.clans.truth[clanId]!.placeId;
    acceptJoin(state, Rng.fromSeed(21), clanId);

    for (let i = 0; i < 10; i++) {
      moveClans(state, Rng.fromSeed(i + 1));
    }
    expect(state.clans.truth[clanId]!.placeId).toBe(startPlace);
    expect(clanFits(state, clanId, 'warm')).toBe(false);
    expect(parleyAllowed(state, clanId)).toBe(false);

    delete state.clans.rivalId;
    state.clans.truth[clanId]!.feeling = -100;
    for (let i = 0; i < 10; i++) {
      raiderStep(state, Rng.fromSeed(i + 50));
    }
    expect(state.clans.rivalId).not.toBe(clanId);
  });

  it('refusing records the refusal memory, lowers feeling, adds no voice, and can raise rivalStrength', () => {
    const { state, clanId } = setupWarmHungryClan(606);
    const beforeFeeling = state.clans.truth[clanId]!.feeling;
    const beforeVoices = Object.keys(state.voices).length;
    const clanSize = state.clans.truth[clanId]!.size;
    const beforeRival = state.rivalStrength;

    refuseJoin(state, clanId);
    expect(state.clans.truth[clanId]!.memories.some((m) => m.kind === 'refusal')).toBe(true);
    expect(state.clans.truth[clanId]!.feeling).toBe(beforeFeeling - REFUSAL_FEELING_WEIGHT);
    expect(Object.keys(state.voices).length).toBe(beforeVoices);

    // Find a seed that triggers the drift roll
    let drifted = false;
    for (let s = 1; s < 100; s++) {
      const copy = structuredClone(state);
      refusedClansDrift(copy, Rng.fromSeed(s));
      if (copy.clans.truth[clanId]!.status === 'gone') {
        expect(copy.rivalStrength).toBeGreaterThanOrEqual(
          beforeRival > 0 ? beforeRival + clanSize : clanSize,
        );
        drifted = true;
        break;
      }
    }
    expect(drifted).toBe(true);
  });

  it('end-to-end via reduce order + endSeason resolves join request and passes saveSchema', () => {
    const { state, clanId } = setupWarmHungryClan(707);
    state.pending.push({
      briefingId: 'clan-join-request',
      instanceId: 'b-join',
      turn: state.turn,
      clanId,
      joinRequest: { clanId },
    });

    // Briefing text never leaks true feeling number
    const brief = getBriefing('clan-join-request');
    const renderedTitle = fill(brief.title, state, state.characters[0], clanId);
    const rendered = fill(brief.body, state, state.characters[0], clanId);
    expect(renderedTitle).toContain(clanName(state, clanId));
    expect(renderedTitle).not.toContain(String(state.clans.truth[clanId]!.feeling));
    expect(rendered).not.toContain(String(state.clans.truth[clanId]!.feeling));

    // LLM parley brief includes clan speaker id
    expect(parleyChiefIds(state)).toContain(`clan:${clanId}`);
    const llmBrief = buildBrief(state, state.characters);
    expect(llmBrief).toContain(`clan:${clanId}`);

    const ordered = reduce(state, {
      type: 'order',
      order: {
        instanceId: 'b-join',
        optionId: 'accept',
        delegateId: state.characters[0]!.id,
      },
    });
    endSeason(ordered, Rng.fromSeed(88));
    expect(ordered.clans.truth[clanId]!.status).toBe('joined');
    expect(() => gameStateSchema.parse(ordered)).not.toThrow();
  });
});
