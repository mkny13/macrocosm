import { describe, expect, it } from 'vitest';
import { BRIEFINGS, getBriefing } from '../../src/content/index.ts';
import {
  attachOpinions,
  candor,
  dossierOf,
  fireClue,
  habitsOf,
  newGame,
  reduce,
  upgradeSave,
} from '../../src/engine/index.ts';
import type { GameState, Opinion, Pending } from '../../src/engine/types.ts';
import { buildBrief } from '../../src/llm/audience.ts';

function matterWithOpinions(
  state: GameState,
  opinions: Opinion[],
): { state: GameState; p: Pending } {
  const b = getBriefing(state.pending[0]?.briefingId ?? 'hunt-large-game');
  const p: Pending = {
    briefingId: b.id,
    instanceId: `test-matter-${state.nextId}`,
    turn: state.turn,
    opinions,
  };
  return {
    state: { ...state, pending: [p], orders: [] },
    p,
  };
}

describe('council habits (the council reads the chief)', () => {
  it('(a) following an honest opinion raises heeded; overruling all opinions raises overruled; agenda does not count', () => {
    const base = newGame(7);
    const b = getBriefing(base.pending[0]!.briefingId);
    const optA = b.options[0]!;
    const optB = b.options[1] ?? b.options[0]!;
    const advisor = base.characters.find((c) => c.alive)!;

    // Follow honest opinion -> heeded += 1
    const s1 = matterWithOpinions(base, [
      { advisorId: advisor.id, optionId: optA.id, kind: 'honest', text: 'Do A' },
    ]);
    const ordered1 = reduce(s1.state, {
      type: 'order',
      order: { instanceId: s1.p.instanceId, optionId: optA.id, delegateId: advisor.id },
    });
    const afterFollow = reduce(ordered1, { type: 'endSeason' });
    expect(habitsOf(afterFollow).heeded).toBe(1);
    expect(habitsOf(afterFollow).overruled).toBe(0);

    // Overrule all non-agenda opinions -> overruled += 1
    if (optA.id !== optB.id) {
      const s2 = matterWithOpinions(base, [
        { advisorId: advisor.id, optionId: optA.id, kind: 'undercut', text: 'Do A' },
      ]);
      const ordered2 = reduce(s2.state, {
        type: 'order',
        order: { instanceId: s2.p.instanceId, optionId: optB.id, delegateId: advisor.id },
      });
      const afterOverrule = reduce(ordered2, { type: 'endSeason' });
      expect(habitsOf(afterOverrule).overruled).toBe(1);
      expect(habitsOf(afterOverrule).heeded).toBe(0);
    }

    // Agenda-only opinion does not move heeded or overruled
    const s3 = matterWithOpinions(base, [
      { advisorId: advisor.id, optionId: optA.id, kind: 'agenda', text: 'Do A' },
    ]);
    const ordered3 = reduce(s3.state, {
      type: 'order',
      order: { instanceId: s3.p.instanceId, optionId: optB.id, delegateId: advisor.id },
    });
    const afterAgenda = reduce(ordered3, { type: 'endSeason' });
    expect(habitsOf(afterAgenda).heeded).toBe(0);
    expect(habitsOf(afterAgenda).overruled).toBe(0);
  });

  it('(b) rebuking an advisor who honestly reported a failure raises messengersPunished; rebuking one who lied does not', () => {
    const base = newGame(7);
    const advisor = base.characters.find((c) => c.alive)!;

    const honestFailState: GameState = {
      ...base,
      turn: 2,
      resolutions: [
        {
          turn: 1,
          instanceId: 'r1',
          briefingId: base.pending[0]!.briefingId,
          orderedOptionId: 'a',
          executedOptionId: 'a',
          delegateId: advisor.id,
          misunderstood: false,
          diverted: false,
          outcome: 'failure',
          reportedOutcome: 'failure',
          lied: false,
          trueEffects: {},
          reportedEffects: {},
          exposed: false,
        },
      ],
    };
    const afterHonestRebuke = reduce(honestFailState, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'rebuke',
    });
    expect(habitsOf(afterHonestRebuke).messengersPunished).toBe(1);

    const liedFailState: GameState = {
      ...honestFailState,
      resolutions: [{ ...honestFailState.resolutions[0]!, lied: true, reportedOutcome: 'success' }],
    };
    const afterLiedRebuke = reduce(liedFailState, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'rebuke',
    });
    expect(habitsOf(afterLiedRebuke).messengersPunished).toBe(0);
  });

  it('(c) counters decay by a quarter (floored) at the winter census', () => {
    // turn 3 is Winter (seasonOf(3) === 3), so endSeason runs census
    const base: GameState = {
      ...newGame(7),
      turn: 3,
      pending: [],
      orders: [],
      habits: {
        heeded: 8,
        overruled: 5,
        messengersPunished: 3,
        initiativePraised: 1,
      },
    };
    const afterWinter = reduce(base, { type: 'endSeason' });
    expect(habitsOf(afterWinter)).toEqual({
      heeded: 6,
      overruled: 3,
      messengersPunished: 2,
      initiativePraised: 0,
    });
  });

  it('(d) with candor at its floor, honest opinions appear less often across 500 seeded draws than at its ceiling', () => {
    const base = newGame(7);
    // Pick a briefing with >= 2 options and make all non-presenter living advisors honest & competent (not rivals, not high ambition)
    const presenter = base.characters[0]!;
    const others = base.characters.slice(1).map((c) => ({
      ...c,
      rivalId: null,
      traits: { ...c.traits, honesty: 80, ambition: 20, competence: 70 },
    }));
    const template: GameState = {
      ...base,
      characters: [presenter, ...others],
    };
    const lowState: GameState = {
      ...template,
      habits: { heeded: 0, overruled: 20, messengersPunished: 0, initiativePraised: 0 },
    };
    const highState: GameState = {
      ...template,
      habits: { heeded: 20, overruled: 0, messengersPunished: 0, initiativePraised: 0 },
    };
    expect(candor(lowState)).toBe(-30);
    expect(candor(highState)).toBe(30);

    const b = BRIEFINGS.find((x) => !x.appointment && x.options.length >= 2)!;
    let lowCount = 0;
    let highCount = 0;
    for (let i = 1; i <= 500; i++) {
      const pLow: Pending = { briefingId: b.id, instanceId: `m${i}`, turn: 0 };
      const pHigh: Pending = { briefingId: b.id, instanceId: `m${i}`, turn: 0 };
      attachOpinions({ ...lowState, nextId: i }, pLow, presenter);
      attachOpinions({ ...highState, nextId: i }, pHigh, presenter);
      lowCount += (pLow.opinions ?? []).filter((o) => o.kind === 'honest').length;
      highCount += (pHigh.opinions ?? []).filter((o) => o.kind === 'honest').length;
    }
    expect(lowCount).toBeLessThan(highCount);

    // Agenda opinions are unaffected by candor
    const ambitiousOthers = base.characters.slice(1).map((c) => ({
      ...c,
      rivalId: null,
      traits: { ...c.traits, ambition: 90, honesty: 20 },
    }));
    const agendaLow: GameState = { ...lowState, characters: [presenter, ...ambitiousOthers] };
    const agendaHigh: GameState = { ...highState, characters: [presenter, ...ambitiousOthers] };
    const bTempt = BRIEFINGS.find(
      (x) => !x.appointment && x.options.length >= 2 && x.options.some((o) => o.tempts.length > 0),
    )!;
    let agendaLowCount = 0;
    let agendaHighCount = 0;
    for (let i = 1; i <= 200; i++) {
      const pLow: Pending = { briefingId: bTempt.id, instanceId: `a${i}`, turn: 0 };
      const pHigh: Pending = { briefingId: bTempt.id, instanceId: `a${i}`, turn: 0 };
      attachOpinions({ ...agendaLow, nextId: i }, pLow, presenter);
      attachOpinions({ ...agendaHigh, nextId: i }, pHigh, presenter);
      agendaLowCount += (pLow.opinions ?? []).filter((o) => o.kind === 'agenda').length;
      agendaHighCount += (pHigh.opinions ?? []).filter((o) => o.kind === 'agenda').length;
    }
    expect(agendaLowCount).toBe(agendaHighCount);
  });

  it('(e) a save without habits loads cleanly', () => {
    const raw = JSON.parse(JSON.stringify(newGame(7))) as Record<string, unknown>;
    delete raw.habits;
    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(candor(loaded!)).toBe(0);
    expect(habitsOf(loaded!)).toEqual({
      heeded: 0,
      overruled: 0,
      messengersPunished: 0,
      initiativePraised: 0,
    });
  });

  it('(f) buildBrief includes a habit line only when a habit is strong, and never names counters or numbers', () => {
    const base = newGame(7);
    const advisor = base.characters.find((c) => c.alive)!;

    const neutralBrief = buildBrief(base, advisor);
    expect(neutralBrief).not.toContain('HOW THE COUNCIL READS THE CHIEF');

    const weakState: GameState = {
      ...base,
      habits: { heeded: 1, overruled: 0, messengersPunished: 0, initiativePraised: 0 },
    };
    expect(buildBrief(weakState, advisor)).not.toContain('HOW THE COUNCIL READS THE CHIEF');

    const cowedState: GameState = {
      ...base,
      habits: { heeded: 0, overruled: 6, messengersPunished: 0, initiativePraised: 0 },
    };
    const cowedBrief = buildBrief(cowedState, advisor);
    expect(cowedBrief).toContain('HOW THE COUNCIL READS THE CHIEF');
    expect(cowedBrief).not.toMatch(
      /messengersPunished|overruled|heeded\s*:?\s*\d|candor\s*:?\s*-?\d/i,
    );
  });

  it('provides non-verbal dossier demeanor and season-summary fire clue only when strong', () => {
    const base = newGame(7);
    const advisor = base.characters.find((c) => c.alive)!;
    expect(dossierOf(base, advisor.id).demeanor).toBeUndefined();
    expect(fireClue(base)).toBeUndefined();

    const cowedState: GameState = {
      ...base,
      habits: { heeded: 0, overruled: 6, messengersPunished: 0, initiativePraised: 0 },
    };
    expect(dossierOf(cowedState, advisor.id).demeanor).toBeTruthy();
    expect(fireClue(cowedState)).toBeTruthy();
  });

  it('praising an advisor after a recent diverted success raises initiativePraised', () => {
    const base = newGame(7);
    const advisor = base.characters.find((c) => c.alive)!;
    const state: GameState = {
      ...base,
      turn: 2,
      resolutions: [
        {
          turn: 1,
          instanceId: 'r1',
          briefingId: base.pending[0]!.briefingId,
          orderedOptionId: 'a',
          executedOptionId: 'b',
          delegateId: advisor.id,
          misunderstood: false,
          diverted: true,
          outcome: 'success',
          reportedOutcome: 'success',
          lied: false,
          trueEffects: {},
          reportedEffects: {},
          exposed: false,
        },
      ],
    };
    const afterPraise = reduce(state, {
      type: 'treat',
      characterId: advisor.id,
      treatment: 'praise',
    });
    expect(habitsOf(afterPraise).initiativePraised).toBe(1);
  });
});
