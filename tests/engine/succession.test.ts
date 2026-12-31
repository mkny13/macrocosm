import { describe, expect, it } from 'vitest';
import { byId, living } from '../../src/engine/characters.ts';
import {
  endSeason,
  type GameState,
  hashState,
  newGame,
  openSettlingMatter,
  reduce,
  settlingPending,
  successionPending,
  upgradeSave,
} from '../../src/engine/index.ts';
import { Rng } from '../../src/engine/rng.ts';
import { deathRoll } from '../../src/engine/succession.ts';

/** Play seasons (ending each) until a succession matter opens, forcing a frail old chief. */
function dyingState(seed: number): GameState {
  let s = newGame(seed);
  s.chief = { age: 70, health: 5, reignStart: 0 };
  for (let i = 0; i < 40 && !successionPending(s) && s.status.kind === 'playing'; i++) {
    s = reduce(s, { type: 'endSeason' });
  }
  return s;
}

describe('chief succession', () => {
  it('a new game rolls an age and hidden health', () => {
    const s = newGame(3);
    expect(s.chief!.age).toBeGreaterThanOrEqual(28);
    expect(s.chief!.age).toBeLessThanOrEqual(38);
    expect(s.chief!.health).toBeGreaterThanOrEqual(70);
    expect(s.chief!.health).toBeLessThanOrEqual(90);
    expect(s.reigns).toHaveLength(1);
    expect(s.reigns![0]!.name).toBe(s.leaderName);
  });

  it('(a) age goes up once per year, at the winter beat', () => {
    const s = newGame(5);
    s.chief!.health = 100;
    const start = s.chief!.age;
    const rng = Rng.fromState(s.rng);
    for (let i = 0; i < 8; i++) {
      s.pending = [];
      endSeason(s, rng);
      if (s.status.kind !== 'playing' || successionPending(s)) break;
    }
    if (s.status.kind === 'playing' && s.turn >= 8) expect(s.chief!.age).toBe(start + 2);
    expect(s.chief!.age).toBeGreaterThanOrEqual(start);
    expect(s.chief!.age).toBeLessThanOrEqual(start + 2);
  });

  it('(b) a frail old chief dies and a succession matter opens with 2-3 candidates', () => {
    const s = dyingState(11);
    const p = successionPending(s)!;
    expect(p.briefingId).toBe('succession');
    const c = p.succession!.candidates;
    expect(c.length).toBeGreaterThanOrEqual(2);
    expect(c.length).toBeLessThanOrEqual(3);
    const backers = c.map((x) => x.backerId).filter(Boolean);
    expect(new Set(backers).size).toBe(backers.length);
    expect(s.reigns![0]!.to).toBeDefined();
    expect(s.status.kind).toBe('playing');
  });

  it('(c) endSeason is rejected while the matter stands', () => {
    const s = dyingState(11);
    expect(reduce(s, { type: 'endSeason' })).toBe(s);
  });

  it('(d) answerSuccession installs the acclaimed candidate, deterministically', () => {
    const s = dyingState(11);
    const id = successionPending(s)!.instanceId;
    const a = reduce(s, { type: 'answerSuccession', instanceId: id, speakFor: 0 });
    const b = reduce(s, { type: 'answerSuccession', instanceId: id, speakFor: 0 });
    expect(hashState(a)).toBe(hashState(b));
    expect(a).not.toBe(s);
    const names = successionPending(s)!.succession!.candidates.map((x) => x.name);
    expect(names).toContain(a.leaderName);
    expect(a.leaderName).not.toBe(s.leaderName);
    expect(a.chief!.age).toBeGreaterThanOrEqual(20);
    expect(a.chief!.age).toBeLessThanOrEqual(32);
    expect(a.chief!.health).toBeGreaterThanOrEqual(80);
    expect(a.chief!.reignStart).toBe(s.turn);
    expect(a.reigns).toHaveLength(2);
    expect(successionPending(a)).toBeUndefined();
    expect(a.status.kind).toBe('playing');
    expect(reduce(a, { type: 'endSeason' })).not.toBe(a);
  });

  it('the household may stand aside', () => {
    const s = dyingState(12);
    const id = successionPending(s)!.instanceId;
    expect(reduce(s, { type: 'answerSuccession', instanceId: id, speakFor: null })).not.toBe(s);
  });

  it('(e) a bad instanceId or index returns the state unchanged', () => {
    const s = dyingState(11);
    const id = successionPending(s)!.instanceId;
    expect(reduce(s, { type: 'answerSuccession', instanceId: 'nope', speakFor: 0 })).toBe(s);
    expect(reduce(s, { type: 'answerSuccession', instanceId: id, speakFor: 9 })).toBe(s);
    expect(reduce(s, { type: 'answerSuccession', instanceId: id, speakFor: -1 })).toBe(s);
  });

  it('(f) an old save without chief loads through migration', () => {
    const s = newGame(7);
    const raw = JSON.parse(JSON.stringify(s));
    delete raw.chief;
    delete raw.reigns;
    const up = upgradeSave(raw)!;
    expect(up.chief).toEqual({ age: 34, health: 75, reignStart: 0 });
    expect(up.reigns).toEqual([{ name: s.leaderName, from: 0 }]);
    expect(up.rng).toEqual(s.rng);
  });
});

function settledHereditaryState(seed: number): GameState {
  const s = newGame(seed);
  s.turn = 16;
  s.resources.population = 75;
  s.believed.population = 75;
  s.world.here = 'cane-spring';
  s.world.travel = undefined;
  openSettlingMatter(s, Rng.fromSeed(seed));
  const p = settlingPending(s)!;
  p.settling!.passed = true;
  return reduce(s, {
    type: 'answerSettling',
    instanceId: p.instanceId,
    choice: 'settle',
    polity: 'hereditary',
  });
}

function triggerDeathRoll(state: GameState): GameState {
  const s = structuredClone(state);
  s.chief = { age: 80, health: 0, reignStart: s.chief?.reignStart ?? 0 };
  for (let i = 0; i < 40 && !successionPending(s); i++) {
    s.turn += 1;
    deathRoll(s);
  }
  return s;
}

describe('hereditary succession (#566)', () => {
  it('removes the winning heir from the council and chooses a new heir without opening an office vacancy', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = triggerDeathRoll(settledHereditaryState(seed));
      const matter = successionPending(s);
      if (!matter) continue;
      const previousHeirId = s.hereditary!.heirId;
      const previousHeir = byId(s, previousHeirId)!;
      expect(previousHeir.office).toBeUndefined();
      const heirIdx = matter.succession!.candidates.findIndex((c) => c.backerId === previousHeirId);
      if (heirIdx < 0) continue;

      const after = reduce(s, {
        type: 'answerSuccession',
        instanceId: matter.instanceId,
        speakFor: heirIdx,
      });
      if (after.leaderName !== previousHeir.name) continue;

      expect(living(after).some((c) => c.id === previousHeirId)).toBe(false);
      expect(living(after).some((c) => c.name === after.leaderName)).toBe(false);
      expect(after.pending.some((p) => p.briefingId.startsWith('appoint-'))).toBe(false);
      expect(after.hereditary).toBeDefined();
      expect(after.hereditary!.heirId).not.toBe(previousHeirId);
      const newHeir = byId(after, after.hereditary!.heirId);
      expect(newHeir?.alive).toBe(true);
      expect(newHeir?.name).not.toBe(after.leaderName);
      return;
    }
    throw new Error('no seed produced a winning hereditary heir');
  });

  it('never offers a dead person or the reigning chief across two consecutive hereditary successions', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s1 = triggerDeathRoll(settledHereditaryState(seed));
      const m1 = successionPending(s1);
      if (!m1) continue;
      const previousHeirId = s1.hereditary!.heirId;
      const previousHeir = byId(s1, previousHeirId)!;
      const heirIdx1 = m1.succession!.candidates.findIndex((c) => c.backerId === previousHeirId);
      if (heirIdx1 < 0) continue;

      for (const cand of m1.succession!.candidates) {
        expect(cand.name).not.toBe(s1.leaderName);
        if (cand.backerId) {
          const backer = byId(s1, cand.backerId);
          expect(backer?.alive).toBe(true);
          expect(backer?.name).not.toBe(s1.leaderName);
        }
      }

      const after1 = reduce(s1, {
        type: 'answerSuccession',
        instanceId: m1.instanceId,
        speakFor: heirIdx1,
      });
      if (after1.leaderName !== previousHeir.name) continue;

      const s2 = triggerDeathRoll(after1);
      const m2 = successionPending(s2);
      expect(m2).toBeDefined();
      for (const cand of m2!.succession!.candidates) {
        expect(cand.name).not.toBe(after1.leaderName);
        if (cand.backerId) {
          const backer = byId(s2, cand.backerId);
          expect(backer?.alive).toBe(true);
          expect(backer?.name).not.toBe(after1.leaderName);
        }
      }
      return;
    }
    throw new Error('no seed produced two consecutive hereditary successions');
  });
});
