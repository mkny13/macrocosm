import { describe, expect, it } from 'vitest';
import { getSetPiece } from '../../src/content/index.ts';
import {
  setPieceDefSchema,
  setPieceOptionSchema,
  setPieceStepSchema,
} from '../../src/content/schema.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import { canTriggerSetPiece, triggerSetPiece } from '../../src/engine/setpiece.ts';
import type { Action } from '../../src/engine/types.ts';

describe('generic set-piece schema and Great Hunt content', () => {
  it('validates generic set-piece schema for options, steps, and defs', () => {
    const validOption = setPieceOptionSchema.parse({
      id: 'opt1',
      label: 'Stalk cautiously',
      clarity: 80,
      difficulty: 40,
      delegates: ['huntmaster'],
      riskyRole: false,
      success: { resources: { food: 50 } },
      partial: { resources: { food: 25 } },
      failure: { resources: { food: 0 } },
      outcomeText: 'Stalked successfully.',
    });
    expect(validOption.id).toBe('opt1');

    const validStep = setPieceStepSchema.parse({
      id: 'step1',
      title: 'Quarry Selection',
      prompt: 'Choose your prey.',
      options: [validOption],
    });
    expect(validStep.options.length).toBe(1);

    const validDef = setPieceDefSchema.parse({
      id: 'test-sp',
      title: 'Test Set Piece',
      era: 'tribal',
      when: { seasons: [1, 2] },
      steps: [validStep],
      resolutionSummary: 'Hunt finished.',
    });
    expect(validDef.id).toBe('test-sp');
  });

  it('authors the 3-step Great Hunt scene with correct structure', () => {
    const hunt = getSetPiece('the-great-hunt');
    expect(hunt).toBeDefined();
    expect(hunt.steps).toHaveLength(3);
    expect(hunt.steps[0]?.id).toBe('quarry');
    expect(hunt.steps[1]?.id).toBe('plan');
    expect(hunt.steps[2]?.id).toBe('resolution');

    // Options exist on each step
    expect(hunt.steps[0]?.options.length).toBeGreaterThanOrEqual(2);
    expect(hunt.steps[1]?.options.length).toBeGreaterThanOrEqual(2);
    expect(hunt.steps[2]?.options.length).toBeGreaterThanOrEqual(1);

    // Step 1 includes ground/quarry options
    const quarryIds = hunt.steps[0]?.options.map((o) => o.id);
    expect(quarryIds).toContain('gazelle');
    expect(quarryIds).toContain('aurochs');

    // Step 2 includes tactical plans
    const planIds = hunt.steps[1]?.options.map((o) => o.id);
    expect(planIds).toContain('ambush');
    expect(planIds).toContain('drive');
  });
});

describe('engine set-piece triggering and progression', () => {
  it('triggers once per year in late summer or autumn under defined conditions', () => {
    const s = newGame(42);
    // Season 0 (Spring): should not trigger
    s.turn = 0;
    expect(canTriggerSetPiece(s, getSetPiece('the-great-hunt'))).toBe(false);

    // Season 1 (Late Summer): should trigger
    s.turn = 1;
    expect(canTriggerSetPiece(s, getSetPiece('the-great-hunt'))).toBe(true);

    const rng = Rng.fromSeed(42);
    triggerSetPiece(s, rng);
    expect(s.setPiece).toBeDefined();
    expect(s.setPiece?.defId).toBe('the-great-hunt');
    expect(s.setPiece?.stepIndex).toBe(0);

    // Should not trigger again in the same year (Autumn, turn 2)
    s.turn = 2;
    expect(canTriggerSetPiece(s, getSetPiece('the-great-hunt'))).toBe(false);
  });

  it('advances through steps deterministically and completes resolution', () => {
    const s = newGame(101);
    s.turn = 1;
    const rng = Rng.fromSeed(101);
    triggerSetPiece(s, rng);
    expect(s.setPiece).toBeDefined();

    // Step 0: Choose quarry (aurochs)
    const action0: Action = {
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: 'aurochs',
    };
    const s1 = reduce(s, action0);
    expect(s1.setPiece?.stepIndex).toBe(1);
    expect(s1.setPiece?.choices[0]?.optionId).toBe('aurochs');

    // Step 1: Choose plan (ambush) and chief personally takes risky role
    const action1: Action = {
      type: 'setPieceChoice',
      stepIndex: 1,
      optionId: 'ambush',
      roleCharacterId: 'chief',
    };
    const s2 = reduce(s1, action1);
    expect(s2.setPiece?.stepIndex).toBe(2);
    expect(s2.setPiece?.choices[1]?.optionId).toBe('ambush');
    expect(s2.setPiece?.choices[1]?.roleCharacterId).toBe('chief');
    expect(s2.setPiece?.resolution).toBeDefined();

    // Step 2: Conclude the set piece
    const action2: Action = {
      type: 'setPieceChoice',
      stepIndex: 2,
      optionId: 'conclude',
    };
    const s3 = reduce(s2, action2);
    expect(s3.setPiece).toBeUndefined();
  });

  it('rejects invalid actions without mutating state', () => {
    const s = newGame(202);
    s.turn = 1;
    triggerSetPiece(s, Rng.fromSeed(202));
    const snapshot = structuredClone(s);

    // Wrong step index
    const badStep: Action = {
      type: 'setPieceChoice',
      stepIndex: 1,
      optionId: 'aurochs',
    };
    expect(reduce(s, badStep)).toEqual(snapshot);

    // Nonexistent option
    const badOption: Action = {
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: 'nonexistent-mammoth',
    };
    expect(reduce(s, badOption)).toEqual(snapshot);

    // Invalid role character
    const badRole: Action = {
      type: 'setPieceChoice',
      stepIndex: 0,
      optionId: 'aurochs',
      roleCharacterId: 'dead-ghost-99',
    };
    expect(reduce(s, badRole)).toEqual(snapshot);
  });

  it('automatically resolves an unresolved set piece on endSeason without skipping outcomes', () => {
    const s = newGame(42);
    s.turn = 1;
    triggerSetPiece(s, Rng.fromSeed(42));
    expect(s.setPiece).toBeDefined();

    // Ending the season without manual setPieceChoice automatically resolves via hunters
    const afterEndSeason = reduce(s, { type: 'endSeason' });
    expect(afterEndSeason.setPiece).toBeUndefined();
    expect(afterEndSeason.turn).toBe(2);
    expect(
      afterEndSeason.log.some(
        (l) => l.text.toLowerCase().includes('hunt') || l.text.toLowerCase().includes('kill'),
      ),
    ).toBe(true);
  });

  it('chief personally taking risky role grants large cohesion boost on success and risks injury', () => {
    let sawSuccess = false;
    let sawInjuryOrPartial = false;

    for (let seed = 1; seed <= 50; seed++) {
      const s = newGame(seed);
      s.turn = 1;
      triggerSetPiece(s, Rng.fromSeed(seed));
      const s1 = reduce(s, { type: 'setPieceChoice', stepIndex: 0, optionId: 'aurochs' });
      const beforeCohesion = s1.resources.cohesion;
      const s2 = reduce(s1, {
        type: 'setPieceChoice',
        stepIndex: 1,
        optionId: 'drive',
        roleCharacterId: 'chief',
      });

      const res = s2.setPiece?.resolution;
      if (res?.outcome === 'success') {
        sawSuccess = true;
        expect(s2.resources.cohesion - beforeCohesion).toBeGreaterThanOrEqual(10);
      }
      if (res?.chiefInjured || res?.outcome !== 'success') {
        sawInjuryOrPartial = true;
        if (res?.chiefInjured) {
          expect(s2.flags).toContain('chief-injured');
        }
      }
      if (sawSuccess && sawInjuryOrPartial) break;
    }

    expect(sawSuccess).toBe(true);
    expect(sawInjuryOrPartial).toBe(true);
  });

  it('dishonest hunter reports can exaggerate kill size relative to true resources', () => {
    let sawLie = false;
    for (let seed = 1; seed <= 100; seed++) {
      const s = newGame(seed);
      s.turn = 1;
      const hunter = s.characters.find((c) => c.office === 'huntmaster');
      if (hunter) {
        hunter.traits.honesty = 5;
        hunter.fear = 70;
      }
      triggerSetPiece(s, Rng.fromSeed(seed));
      const s1 = reduce(s, { type: 'setPieceChoice', stepIndex: 0, optionId: 'gazelle' });
      const beforeTrueFood = s1.resources.food;
      const beforeBelievedFood = s1.believed.food;

      const s2 = reduce(s1, {
        type: 'setPieceChoice',
        stepIndex: 1,
        optionId: 'ambush',
        roleCharacterId: hunter?.id,
      });

      const res = s2.setPiece?.resolution;
      if (res?.lied) {
        sawLie = true;
        const trueGain = s2.resources.food - beforeTrueFood;
        const believedGain = s2.believed.food - beforeBelievedFood;
        expect(believedGain).toBeGreaterThan(trueGain);
        break;
      }
    }
    expect(sawLie).toBe(true);
  });
});
