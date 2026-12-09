import { describe, expect, it } from 'vitest';
import { GROWTH_RULES, getBriefing } from '../../src/content/index.ts';
import { drawWeightOf } from '../../src/engine/briefings.ts';
import { newGame } from '../../src/engine/game.ts';
import { accruePractice, organicDiscoveries, practiceOf } from '../../src/engine/growth.ts';
import { gameStateSchema as saveSchema } from '../../src/engine/saveSchema.ts';
import type { GameState, Office, Outcome } from '../../src/engine/types.ts';

function addResolution(state: GameState, office: Office, outcome: Outcome): void {
  let c = state.characters.find((x) => x.alive && x.office === office);
  if (!c) {
    c = state.characters.find((x) => x.alive)!;
    c.office = office;
  }
  addResolutionFor(state, c.id, outcome);
}

function addResolutionFor(state: GameState, delegateId: string, outcome: Outcome): void {
  state.resolutions.push({
    turn: state.turn,
    instanceId: `t${state.resolutions.length}`,
    briefingId: 'x',
    orderedOptionId: 'a',
    executedOptionId: 'a',
    delegateId,
    misunderstood: false,
    diverted: false,
    outcome,
    reportedOutcome: outcome,
    lied: false,
    trueEffects: {},
    reportedEffects: {},
    exposed: false,
  });
}

const rule = (tech: string) => GROWTH_RULES.find((r) => r.tech === tech)!;

describe('organic growth', () => {
  it('has at least 3 rules', () => {
    expect(GROWTH_RULES.length).toBeGreaterThanOrEqual(3);
  });

  it('(a) successful orders raise the delegate track; failures do not', () => {
    const s = newGame(1);
    addResolution(s, 'huntmaster', 'success');
    addResolution(s, 'huntmaster', 'success');
    addResolution(s, 'warleader', 'failure');
    addResolution(s, 'elder', 'partial');
    accruePractice(s);
    expect(practiceOf(s, 'hunting')).toBe(2);
    expect(practiceOf(s, 'war')).toBe(0);
    expect(practiceOf(s, 'lore')).toBe(0);
  });

  it('(a2) a season camped by water adds river practice, a dry one does not', () => {
    const s = newGame(1);
    const here = s.world.places[s.world.here]!;
    here.traits.water = 80;
    accruePractice(s);
    expect(practiceOf(s, 'river')).toBe(1);
    here.traits.water = 30;
    accruePractice(s);
    expect(practiceOf(s, 'river')).toBe(1);
  });

  it('(b) at discoverAt the tech is added once with its log line', () => {
    const s = newGame(1);
    const r = rule('oral-law');
    s.practice = { [r.practice]: r.discoverAt };
    organicDiscoveries(s);
    organicDiscoveries(s);
    expect(s.techs.filter((t) => t === 'oral-law')).toHaveLength(1);
    expect(s.log.filter((l) => l.text === r.text)).toHaveLength(1);
  });

  it('(c) no discovery when prerequisites are missing', () => {
    const s = newGame(1);
    const withReq = GROWTH_RULES.find((r) => r.tech === 'bronze' || r.tech === 'agriculture');
    expect(withReq).toBeDefined();
    s.practice = { [withReq!.practice]: withReq!.discoverAt + 5 };
    organicDiscoveries(s);
    expect(s.techs).not.toContain(withReq!.tech);
  });

  it('(d) an old save without practice loads and plays', () => {
    const s = newGame(1);
    expect(s.practice).toBeUndefined();
    const json = JSON.parse(JSON.stringify(s));
    expect(saveSchema.safeParse(json).success).toBe(true);
    expect(practiceOf(s, 'hunting')).toBe(0);
    accruePractice(s);
    organicDiscoveries(s);
  });

  it('(e) pitch draw weight doubles at pitchBoostAt', () => {
    const s = newGame(1);
    s.turn = 2;
    const r = rule('foraging-lore');
    const pitch = getBriefing('pitch-foraging-lore');
    const base = drawWeightOf(s, pitch);
    s.practice = { [r.practice]: r.pitchBoostAt - 1 };
    expect(drawWeightOf(s, pitch)).toBe(base);
    s.practice = { [r.practice]: r.pitchBoostAt };
    expect(drawWeightOf(s, pitch)).toBe(base * 2);
  });

  it('(f) same seed gives same result', () => {
    const run = () => {
      const s = newGame(7);
      addResolution(s, 'elder', 'success');
      s.practice = { lore: rule('oral-law').discoverAt - 1 };
      accruePractice(s);
      organicDiscoveries(s);
      return JSON.stringify([s.practice, s.techs, s.log.length]);
    };
    expect(run()).toBe(run());
  });
});
