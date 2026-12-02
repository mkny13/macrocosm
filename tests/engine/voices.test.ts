import { describe, expect, it } from 'vitest';
import { VOICE_OF_FACTION, VOICES } from '../../src/content/index.ts';
import { CLAN_FACTIONS, newGame, reduce, upgradeSave } from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import type { ClanMemoryKind, GameState } from '../../src/engine/types.ts';
import { cohesionTerm, MOOD_MAX, pressureOn, voicesStep } from '../../src/engine/voices.ts';

function withEvent(
  s: GameState,
  kind: ClanMemoryKind,
  weight = 5,
  clanId: string | null = 'ash',
): GameState {
  const g = structuredClone(s);
  g.resolutions.push({
    turn: g.turn,
    instanceId: 'x',
    briefingId: 'x',
    orderedOptionId: 'x',
    executedOptionId: 'x',
    delegateId: 'x',
    misunderstood: false,
    diverted: false,
    outcome: 'success',
    reportedOutcome: 'success',
    lied: false,
    ...(clanId ? { clanId } : {}),
    trueEffects: { clan: { kind, weight } },
    reportedEffects: {},
    exposed: false,
  });
  return g;
}

const mood = (s: GameState, id: string) => s.voices[id]!.trueMood;

describe('voices of the people', () => {
  it('starts all at rest, true and believed', () => {
    const g = newGame(5);
    expect(Object.keys(g.voices).sort()).toEqual(VOICES.map((v) => v.id).sort());
    for (const v of Object.values(g.voices)) expect(v).toEqual({ trueMood: 0, believedMood: 0 });
  });

  it('drifts toward tagged events: marriage pleases mothers, feud thrills young hunters', () => {
    const m = withEvent(newGame(5), 'marriage');
    voicesStep(m, Rng.fromSeed(1));
    expect(mood(m, 'mothers')).toBe(1);
    expect(mood(m, 'young-hunters')).toBe(0);

    const f = withEvent(newGame(5), 'insult');
    voicesStep(f, Rng.fromSeed(1));
    expect(mood(f, 'young-hunters')).toBe(1);
    expect(mood(f, 'mothers')).toBe(-1);
    expect(mood(f, 'elders')).toBe(-1);
  });

  it('ignores negative weights and other seasons', () => {
    const g = withEvent(newGame(5), 'marriage', -3);
    voicesStep(g, Rng.fromSeed(1));
    expect(mood(g, 'mothers')).toBe(0);
    const old = withEvent(newGame(5), 'marriage');
    old.turn += 1;
    voicesStep(old, Rng.fromSeed(1));
    expect(mood(old, 'mothers')).toBe(0);
  });

  it('an empty meet (its clan effect never landed on a clan) stirs no voice', () => {
    const g = withEvent(newGame(5), 'insult', 3, null);
    voicesStep(g, Rng.fromSeed(1));
    for (const v of Object.values(g.voices)) expect(v.trueMood).toBe(0);
  });

  it('pressure is liked minus disliked tags', () => {
    expect(pressureOn('mothers', ['marriage', 'gift', 'raid'])).toBe(1);
    expect(pressureOn('nobody', ['marriage'])).toBe(0);
  });

  it('moods stay in range and unstirred ones settle toward 0', () => {
    const g = newGame(5);
    g.voices.mothers!.trueMood = MOOD_MAX;
    for (let i = 0; i < 3; i++)
      g.resolutions.push(...withEvent(g, 'marriage').resolutions.slice(-1));
    voicesStep(g, Rng.fromSeed(1));
    expect(mood(g, 'mothers')).toBe(MOOD_MAX);
    const h = newGame(5);
    h.voices.elders!.trueMood = -3;
    for (let i = 0; i < 40; i++) voicesStep(h, Rng.fromSeed(i));
    expect(mood(h, 'elders')).toBe(0);
  });

  it('adds a small cohesion term from the average true mood, to truth only', () => {
    const g = newGame(5);
    for (const v of Object.values(g.voices)) v.trueMood = 5;
    expect(cohesionTerm(g.voices)).toBe(2);
    const before = g.resources.cohesion;
    const believed = g.believed.cohesion;
    voicesStep(g, Rng.fromSeed(1));
    expect(g.resources.cohesion).toBe(before + 2);
    expect(g.believed.cohesion).toBe(believed);
    for (const v of Object.values(g.voices)) v.trueMood = -5;
    expect(cohesionTerm(g.voices)).toBe(-2);
    for (const v of Object.values(g.voices)) v.trueMood = 1;
    expect(cohesionTerm(g.voices)).toBe(0);
  });

  it('maps every faction backer onto a voice', () => {
    for (const f of CLAN_FACTIONS)
      expect(VOICES.map((v) => v.id)).toContain(VOICE_OF_FACTION[f.id]);
  });

  it('an old save without voices loads with default voices and plays', () => {
    const raw = JSON.parse(JSON.stringify(newGame(21)));
    delete raw.voices;
    const loaded = upgradeSave(raw);
    expect(loaded).not.toBeNull();
    expect(loaded!.voices.mothers).toEqual({ trueMood: 0, believedMood: 0 });
    let s = loaded!;
    for (let i = 0; i < 4 && s.status.kind === 'playing'; i++) s = reduce(s, { type: 'endSeason' });
    expect(s.turn).toBeGreaterThan(0);
  });

  it('is deterministic through endSeason', () => {
    const run = () => {
      let s = newGame(9);
      for (let i = 0; i < 6 && s.status.kind === 'playing'; i++)
        s = reduce(s, { type: 'endSeason' });
      return JSON.stringify(s.voices);
    };
    expect(run()).toBe(run());
  });
});
