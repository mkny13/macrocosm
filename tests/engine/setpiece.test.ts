import { describe, expect, it } from 'vitest';
import { getSetPiece, registerSetPiece, unregisterSetPiece } from '../../src/content/index.ts';
import {
  type SetPieceDef,
  setPieceDefSchema,
  setPieceOptionSchema,
  setPieceStepSchema,
} from '../../src/content/schema.ts';
import { newGame, reduce } from '../../src/engine/game.ts';
import { Rng } from '../../src/engine/rng.ts';
import {
  canTriggerSetPiece,
  getSetPieceStep,
  resolveSetPiece,
  triggerSetPiece,
} from '../../src/engine/setpiece.ts';
import type { Action } from '../../src/engine/types.ts';
import { randomBot } from '../../src/sim/bots.ts';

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
    let sawChiefInjured = false;

    for (let seed = 1; seed <= 100; seed++) {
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
      if (res?.chiefInjured) {
        sawChiefInjured = true;
        expect(s2.flags).toContain('chief-injured');
      }
      if (sawSuccess && sawChiefInjured) break;
    }

    expect(sawSuccess).toBe(true);
    expect(sawChiefInjured).toBe(true);
  });

  it('runs identical set-piece playthroughs deterministically given identical seeds', () => {
    const seed = 777;
    const runPlaythrough = () => {
      let s = newGame(seed);
      s.turn = 1;
      triggerSetPiece(s, Rng.fromSeed(seed));
      s = reduce(s, { type: 'setPieceChoice', stepIndex: 0, optionId: 'aurochs' });
      s = reduce(s, {
        type: 'setPieceChoice',
        stepIndex: 1,
        optionId: 'drive',
        roleCharacterId: 'chief',
      });
      s = reduce(s, { type: 'setPieceChoice', stepIndex: 2, optionId: 'conclude' });
      return s;
    };

    const sA = runPlaythrough();
    const sB = runPlaythrough();
    expect(sA).toEqual(sB);
  });

  it('property: set-piece progression maintains engine invariants across seeds', () => {
    for (let seed = 10; seed <= 40; seed++) {
      let s = newGame(seed);
      s.turn = 1;
      triggerSetPiece(s, Rng.fromSeed(seed));
      const snapshot = structuredClone(s);

      // Invalid step index returns unmodified state
      const invalid = reduce(s, { type: 'setPieceChoice', stepIndex: 99, optionId: 'none' });
      expect(invalid).toEqual(snapshot);

      // Play through with bots
      const rng = Rng.fromSeed(seed);
      const actions = randomBot(s, rng);
      for (const a of actions) {
        if (a.type === 'setPieceChoice') {
          s = reduce(s, a);
        }
      }
      expect(s.resources.food).toBeGreaterThanOrEqual(0);
      expect(s.resources.cohesion).toBeGreaterThanOrEqual(0);
    }
  });

  it('ending summer with banished huntmaster resolves hunt cleanly without throwing', () => {
    let s = newGame(42);
    // Banish huntmaster in spring
    const hm = s.characters.find((c) => c.office === 'huntmaster');
    expect(hm).toBeDefined();
    s = reduce(s, { type: 'treat', characterId: hm!.id, treatment: 'banish' });
    expect(s.characters.some((c) => c.office === 'huntmaster' && c.alive)).toBe(false);
    // End spring -> turn 1 (summer)
    s = reduce(s, { type: 'endSeason' });
    expect(s.turn).toBe(1);
    expect(s.setPiece?.defId).toBe('the-great-hunt');
    // End summer without appointing replacement or making setPieceChoice
    expect(() => {
      s = reduce(s, { type: 'endSeason' });
    }).not.toThrow();
    expect(s.setPiece).toBeUndefined();
    expect(s.turn).toBe(2);
  });

  it('randomBot does not throw when council is empty during set piece step 1', () => {
    let s = newGame(42);
    for (const c of s.characters) {
      s = reduce(s, { type: 'treat', characterId: c.id, treatment: 'banish' });
    }
    expect(s.characters.filter((c) => c.alive)).toHaveLength(0);
    s.turn = 1;
    triggerSetPiece(s, Rng.fromSeed(42));
    // Advance to step 1
    s = reduce(s, { type: 'setPieceChoice', stepIndex: 0, optionId: 'gazelle' });
    expect(s.setPiece?.stepIndex).toBe(1);
    // randomBot must not call rng.pick on empty council across any seed
    for (let seed = 1; seed <= 20; seed++) {
      const rng = Rng.fromSeed(seed);
      const actions = randomBot(s, rng);
      expect(actions.length).toBeGreaterThan(0);
      const step1Action = actions.find(
        (a): a is Extract<Action, { type: 'setPieceChoice' }> =>
          a.type === 'setPieceChoice' && a.stepIndex === 1,
      );
      expect(step1Action).toBeDefined();
      expect(step1Action?.roleCharacterId).toBe('chief');
    }
  });

  it('dishonest hunter lie report text does not reveal resistance or failure before boast', () => {
    let tested = false;
    for (let seed = 1; seed <= 50; seed++) {
      let s = newGame(seed);
      s.turn = 1;
      const hunter = s.characters.find((c) => c.office === 'huntmaster');
      if (hunter) {
        hunter.traits.honesty = 0;
        hunter.fear = 80;
      }
      triggerSetPiece(s, Rng.fromSeed(seed));
      s = reduce(s, { type: 'setPieceChoice', stepIndex: 0, optionId: 'gazelle' });
      s = reduce(s, {
        type: 'setPieceChoice',
        stepIndex: 1,
        optionId: 'ambush',
        roleCharacterId: hunter?.id,
      });
      const res = s.setPiece?.resolution;
      if (res?.lied) {
        tested = true;
        const reportLog = s.log.find((l) => l.kind === 'report' && l.turn === 1);
        expect(reportLog).toBeDefined();
        expect(reportLog!.text).not.toContain('met hard resistance');
        expect(reportLog!.text).not.toContain('failed to bring down');
        break;
      }
    }
    expect(tested).toBe(true);
  });

  it('agenda diversion downgrades outcome, modifies delegate power, and is recorded for census exposure', () => {
    let tested = false;
    for (let seed = 1; seed <= 100; seed++) {
      let s = newGame(seed);
      s.turn = 1;
      const hunter = s.characters.find((c) => c.office === 'huntmaster');
      if (hunter) {
        hunter.motivator = 'power';
        hunter.traits.ambition = 95;
        hunter.traits.loyalty = 10;
        hunter.power = 60;
      }
      triggerSetPiece(s, Rng.fromSeed(seed));
      s = reduce(s, { type: 'setPieceChoice', stepIndex: 0, optionId: 'gazelle' });
      const beforePower = hunter?.power ?? 0;
      s = reduce(s, {
        type: 'setPieceChoice',
        stepIndex: 1,
        optionId: 'ambush',
        roleCharacterId: hunter?.id,
      });
      const res = s.setPiece?.resolution;
      if (res?.diverted) {
        tested = true;
        expect(res.diverted).toBe(true);
        // Delegate gains power from diverted agenda
        const afterHunter = s.characters.find((c) => c.office === 'huntmaster');
        expect(afterHunter!.power).toBeGreaterThan(beforePower);
        // Must be recorded in state.resolutions for winter census exposure
        const spRes = s.resolutions.find((r) => r.briefingId === 'the-great-hunt');
        expect(spRes).toBeDefined();
        expect(spRes?.diverted).toBe(true);
        break;
      }
    }
    expect(tested).toBe(true);
  });

  it('changing believed local game trait from 0 to 100 derives different quarry options and hunter counsel', () => {
    const sLow = newGame(42);
    sLow.turn = 1;
    sLow.world.believed[sLow.world.here] = {
      ...sLow.world.believed[sLow.world.here]!,
      traits: {
        ...sLow.world.believed[sLow.world.here]!.traits,
        game: 0,
      },
    };
    const def = getSetPiece('the-great-hunt');
    const stepLow = getSetPieceStep(sLow, def, 0);
    expect(stepLow).toBeDefined();

    const sHigh = newGame(42);
    sHigh.turn = 1;
    sHigh.world.believed[sHigh.world.here] = {
      ...sHigh.world.believed[sHigh.world.here]!,
      traits: {
        ...sHigh.world.believed[sHigh.world.here]!.traits,
        game: 100,
      },
    };
    const stepHigh = getSetPieceStep(sHigh, def, 0);
    expect(stepHigh).toBeDefined();

    // Prompts / counsel should differ based on believed game
    expect(stepLow!.prompt).not.toEqual(stepHigh!.prompt);
    // Quarry options should differ (e.g. low game lacks aurochs, high game includes massive quarry)
    const lowOptionIds = stepLow!.options.map((o) => o.id);
    const highOptionIds = stepHigh!.options.map((o) => o.id);
    expect(lowOptionIds).not.toEqual(highOptionIds);
  });

  it('generic 1-step scene executes and resolves cleanly without assuming quarry/plan steps', () => {
    const customDef: SetPieceDef = {
      id: 'custom-scene',
      title: 'Custom Generic Scene',
      era: 'tribal',
      when: {},
      steps: [
        {
          id: 'single-step',
          title: 'Decide the Matter',
          prompt: 'A decision is needed.',
          options: [
            {
              id: 'choice-a',
              label: 'Take path A',
              clarity: 80,
              difficulty: 40,
              delegates: ['elder'],
              success: { resources: { food: 20 } },
              partial: { resources: { food: 10 } },
              failure: { resources: { food: 0 } },
            },
          ],
        },
      ],
    };

    const s = newGame(42);
    s.setPiece = {
      defId: 'custom-scene',
      stepIndex: 0,
      choices: {},
    };

    expect(() => {
      resolveSetPiece(s, Rng.fromSeed(42), customDef, s.setPiece!);
    }).not.toThrow();

    // Also test step progression via reduce
    registerSetPiece(customDef);
    try {
      const s1 = reduce(s, {
        type: 'setPieceChoice',
        stepIndex: 0,
        optionId: 'choice-a',
      });
      expect(s1.setPiece).toBeUndefined();
      expect(s1.resources.food).toBeGreaterThan(s.resources.food - 5);
    } finally {
      unregisterSetPiece('custom-scene');
    }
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

  it('chief-led hunt with a dishonest huntmaster does not lie, exaggerate food, or misattribute log', () => {
    let sawNonSuccess = false;
    for (let seed = 1; seed <= 100; seed++) {
      let s = newGame(seed);
      s.turn = 1;
      const hunter = s.characters.find((c) => c.office === 'huntmaster');
      if (hunter) {
        hunter.traits.honesty = 0;
        hunter.fear = 80;
      }
      triggerSetPiece(s, Rng.fromSeed(seed));
      s = reduce(s, { type: 'setPieceChoice', stepIndex: 0, optionId: 'gazelle' });
      s = reduce(s, {
        type: 'setPieceChoice',
        stepIndex: 1,
        optionId: 'ambush',
        roleCharacterId: 'chief',
      });

      const res = s.setPiece?.resolution;
      expect(res).toBeDefined();
      if (res && res.outcome !== 'success') {
        sawNonSuccess = true;
      }
      expect(res?.lied).toBe(false);
      expect(res?.reportedEffects).toEqual(res?.trueEffects);
      expect(
        s.resolutions.find((r) => r.briefingId === 'the-great-hunt' && r.lied),
      ).toBeUndefined();

      const reportLog = s.log.find((l) => l.kind === 'report' && l.turn === 1);
      expect(reportLog).toBeDefined();
      expect(reportLog!.text).not.toContain('boasts:');
      expect(reportLog!.characterId).toBeUndefined();
    }
    expect(sawNonSuccess).toBe(true);
  });

  it('non-huntmaster advisor-led hunt attributes any lie to the chosen delegate, never the huntmaster', () => {
    let testedHonestDelegate = false;
    let testedDishonestDelegate = false;

    for (let seed = 1; seed <= 100; seed++) {
      // 1. Honest non-huntmaster delegate must never lie even if huntmaster is dishonest
      let sHonest = newGame(seed);
      sHonest.turn = 1;
      const hunter1 = sHonest.characters.find((c) => c.office === 'huntmaster');
      const other1 = sHonest.characters.find((c) => c.office !== 'huntmaster' && c.alive);
      if (hunter1 && other1) {
        hunter1.traits.honesty = 0;
        hunter1.fear = 80;
        other1.traits.honesty = 100;
        other1.fear = 0;
        triggerSetPiece(sHonest, Rng.fromSeed(seed));
        sHonest = reduce(sHonest, { type: 'setPieceChoice', stepIndex: 0, optionId: 'gazelle' });
        sHonest = reduce(sHonest, {
          type: 'setPieceChoice',
          stepIndex: 1,
          optionId: 'ambush',
          roleCharacterId: other1.id,
        });
        const res1 = sHonest.setPiece?.resolution;
        if (res1 && res1.outcome !== 'success') {
          testedHonestDelegate = true;
          expect(res1.lied).toBe(false);
        }
      }

      // 2. Dishonest non-huntmaster delegate attributes lie, resolution, and boast to delegate
      let sDishonest = newGame(seed);
      sDishonest.turn = 1;
      const hunter2 = sDishonest.characters.find((c) => c.office === 'huntmaster');
      const other2 = sDishonest.characters.find((c) => c.office !== 'huntmaster' && c.alive);
      if (hunter2 && other2) {
        hunter2.traits.honesty = 100;
        hunter2.fear = 0;
        other2.traits.honesty = 0;
        other2.fear = 80;
        triggerSetPiece(sDishonest, Rng.fromSeed(seed));
        sDishonest = reduce(sDishonest, {
          type: 'setPieceChoice',
          stepIndex: 0,
          optionId: 'gazelle',
        });
        sDishonest = reduce(sDishonest, {
          type: 'setPieceChoice',
          stepIndex: 1,
          optionId: 'ambush',
          roleCharacterId: other2.id,
        });
        const res2 = sDishonest.setPiece?.resolution;
        if (res2?.lied) {
          testedDishonestDelegate = true;
          const spRes = sDishonest.resolutions.find((r) => r.briefingId === 'the-great-hunt');
          expect(spRes).toBeDefined();
          expect(spRes?.delegateId).toBe(other2.id);
          expect(spRes?.lied).toBe(true);

          const reportLog = sDishonest.log.find((l) => l.kind === 'report' && l.turn === 1);
          expect(reportLog).toBeDefined();
          expect(reportLog!.characterId).toBe(other2.id);
          expect(reportLog!.text).toContain(`${other2.name} boasts:`);
          expect(reportLog!.text).not.toContain(`${hunter2.name} boasts:`);
        }
      }

      if (testedHonestDelegate && testedDishonestDelegate) break;
    }

    expect(testedHonestDelegate).toBe(true);
    expect(testedDishonestDelegate).toBe(true);
  });
});
