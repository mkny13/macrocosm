import { describe, expect, it } from 'vitest';
import { getSetPiece } from '../../src/content/index.ts';
import { setPieceDefSchema } from '../../src/content/schema.ts';
import {
  canWageWar,
  gameStateSchema,
  newGame,
  observe,
  reduce,
  upgradeSave,
  WAR_MIN_WARRIORS,
} from '../../src/engine/index.ts';
import type { GameState, WarObjective } from '../../src/engine/types.ts';

function setupMetClan(seed = 7): { state: GameState; clanId: string; commanderId: string } {
  const s = structuredClone(newGame(seed));
  const clanId = Object.keys(s.clans.truth).sort()[0]!;
  if (!s.clans.met.includes(clanId)) s.clans.met.push(clanId);
  s.resources.warriors = Math.max(s.resources.warriors, WAR_MIN_WARRIORS + 5);
  s.believed.warriors = s.resources.warriors;
  const commanderId = s.characters.find((c) => c.alive)!.id;
  return { state: s, clanId, commanderId };
}

function playWar(
  state: GameState,
  clanId: string,
  objective: WarObjective,
  commanderId: string | 'chief',
  approach: 'hold' | 'feint' | 'strike' = 'strike',
  clash: 'hold' | 'feint' | 'strike' = 'strike',
): GameState {
  let s = reduce(state, { type: 'wageWar', clanId, objective, commanderId });
  if (s.setPiece?.defId !== 'war-party') return s;
  s = reduce(s, {
    type: 'setPieceChoice',
    stepIndex: 0,
    optionId: approach,
    roleCharacterId: commanderId,
  });
  s = reduce(s, {
    type: 'setPieceChoice',
    stepIndex: 1,
    optionId: clash,
    roleCharacterId: commanderId,
  });
  s = reduce(s, {
    type: 'setPieceChoice',
    stepIndex: 2,
    optionId: 'conclude',
  });
  return s;
}

describe('war by objective, commander, and leash (#393)', () => {
  it('validates war-party set piece against zod schema', () => {
    const def = getSetPiece('war-party');
    expect(def).toBeDefined();
    expect(() => setPieceDefSchema.parse(def)).not.toThrow();
    expect(def.steps).toHaveLength(3);
    expect(def.steps[0]?.id).toBe('approach');
    expect(def.steps[1]?.id).toBe('clash');
    expect(def.steps[2]?.id).toBe('resolution');
  });

  it('wageWar on an unmet clan or invalid state is a no-op', () => {
    const base = structuredClone(newGame(7));
    const unmetId = Object.keys(base.clans.truth).find((id) => !base.clans.met.includes(id))!;
    const cmdId = base.characters.find((c) => c.alive)!.id;

    expect(canWageWar(base, unmetId, cmdId)).toBe(false);
    expect(
      reduce(base, { type: 'wageWar', clanId: unmetId, objective: 'raid', commanderId: cmdId }),
    ).toBe(base);

    const { state, clanId, commanderId } = setupMetClan(7);

    // Too few warriors
    const lowWarriors = structuredClone(state);
    lowWarriors.resources.warriors = WAR_MIN_WARRIORS - 1;
    expect(reduce(lowWarriors, { type: 'wageWar', clanId, objective: 'raid', commanderId })).toBe(
      lowWarriors,
    );

    // Travelling
    const travelling = structuredClone(state);
    travelling.world.travel = { to: 'river-ford', seasonsLeft: 1 };
    expect(reduce(travelling, { type: 'wageWar', clanId, objective: 'raid', commanderId })).toBe(
      travelling,
    );

    // Dead commander
    const deadCmd = structuredClone(state);
    deadCmd.characters.find((c) => c.id === commanderId)!.alive = false;
    expect(reduce(deadCmd, { type: 'wageWar', clanId, objective: 'raid', commanderId })).toBe(
      deadCmd,
    );

    // Already waged war this year
    const afterWar = playWar(state, clanId, 'raid', commanderId);
    expect(afterWar.war).toBeDefined();
    expect(reduce(afterWar, { type: 'wageWar', clanId, objective: 'raid', commanderId })).toBe(
      afterWar,
    );
  });

  it('shows the commander war party away in observe() while the set piece runs', () => {
    const { state, clanId, commanderId } = setupMetClan(7);
    const s1 = reduce(state, { type: 'wageWar', clanId, objective: 'raid', commanderId });
    expect(s1.setPiece?.defId).toBe('war-party');
    expect(observe(s1).away).toContainEqual({ kind: 'war', leaderId: commanderId });
    const s2 = playWar(state, clanId, 'raid', commanderId);
    expect(s2.setPiece).toBeUndefined();
    expect(observe(s2).away.some((p) => p.kind === 'war')).toBe(false);
  });

  it('a tight-rein commander never deviates', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      state.characters.find((c) => c.id === commanderId)!.rein = 0;
      const after = playWar(state, clanId, 'raid', commanderId);
      expect(after.war?.deviations).toBe(0);
    }
  });

  it('a loose-rein commander deviates at least sometimes over 200 seeds', () => {
    let deviationsTotal = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.rein = 95;
      cmd.traits.ambition = 90;
      const after = playWar(state, clanId, 'raid', commanderId, 'hold', 'hold');
      deviationsTotal += after.war?.deviations ?? 0;
    }
    expect(deviationsTotal).toBeGreaterThan(0);
  });

  it('chief commander never deviates', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const { state, clanId } = setupMetClan(seed);
      const after = playWar(state, clanId, 'raid', 'chief');
      expect(after.war?.deviations).toBe(0);
    }
  });

  it('raid gains food on success, drops clan feeling, and records raid memory', () => {
    let won = false;
    for (let seed = 1; seed <= 100; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.competence = 100;
      cmd.rein = 0;
      const beforeFood = state.resources.food;
      const beforeFeeling = state.clans.truth[clanId]!.feeling;
      const after = playWar(state, clanId, 'raid', commanderId);
      if (after.resources.food > beforeFood) {
        won = true;
        expect(after.clans.truth[clanId]!.feeling).toBeLessThan(beforeFeeling);
        expect(after.clans.truth[clanId]!.memories.some((m) => m.kind === 'raid')).toBe(true);
        break;
      }
    }
    expect(won).toBe(true);
  });

  it('grounds reveals the clan place and drops feeling sharply', () => {
    let won = false;
    for (let seed = 1; seed <= 100; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.competence = 100;
      cmd.rein = 0;
      const targetPlace = state.clans.truth[clanId]!.placeId;
      delete state.world.believed[targetPlace];
      const beforeFeeling = state.clans.truth[clanId]!.feeling;
      const after = playWar(state, clanId, 'grounds', commanderId);
      if (after.world.believed[targetPlace]) {
        won = true;
        expect(after.clans.truth[clanId]!.feeling).toBeLessThan(beforeFeeling - 10);
        break;
      }
    }
    expect(won).toBe(true);
  });

  it('breaking the raider cuts clan size, rivalStrength, and clears rivalId', () => {
    let brokeRaider = false;
    for (let seed = 1; seed <= 100; seed++) {
      const { state, commanderId } = setupMetClan(seed);
      const raiderId = state.clans.rivalId ?? Object.keys(state.clans.truth)[0]!;
      state.clans.rivalId = raiderId;
      state.rivalStrength = 30;
      if (!state.clans.met.includes(raiderId)) state.clans.met.push(raiderId);
      const beforeSize = state.clans.truth[raiderId]!.size;
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.competence = 100;
      cmd.rein = 0;
      const after = playWar(state, raiderId, 'break', commanderId);
      if (!after.clans.rivalId) {
        brokeRaider = true;
        expect(after.rivalStrength).toBe(0);
        expect(after.clans.truth[raiderId]!.size).toBeLessThan(beforeSize);
        break;
      }
    }
    expect(brokeRaider).toBe(true);
  });

  it('a winning advisor commander gains power and favor', () => {
    let rose = false;
    for (let seed = 1; seed <= 100; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.competence = 100;
      cmd.rein = 0;
      cmd.power = 20;
      cmd.favor = 10;
      const after = playWar(state, clanId, 'raid', commanderId);
      const afterCmd = after.characters.find((c) => c.id === commanderId)!;
      if (afterCmd.power > 20 && afterCmd.favor > 10) {
        rose = true;
        break;
      }
    }
    expect(rose).toBe(true);
  });

  it('war report goes through honesty and never leaks resources truth when lying', () => {
    let liedOnce = false;
    for (let seed = 1; seed <= 150; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.honesty = 0;
      cmd.traits.competence = 5;
      cmd.fear = 80;
      cmd.rein = 0;
      const beforeLogLen = state.log.length;
      const after = playWar(state, clanId, 'raid', commanderId);
      const res = after.resolutions.find((r) => r.briefingId === 'war-party');
      if (res?.lied) {
        liedOnce = true;
        expect(after.believed).not.toEqual(after.resources);
        const newLogs = after.log
          .slice(beforeLogLen)
          .map((l) => l.text)
          .join(' ');
        // Exact resources truth must not appear in log text for a lying commander
        expect(newLogs).not.toContain(String(after.resources.food));
        expect(newLogs).not.toContain(String(after.resources.warriors));
        break;
      }
    }
    expect(liedOnce).toBe(true);
  });

  it('old saves without war field still load and validate', () => {
    const s = JSON.parse(JSON.stringify(newGame(7))) as GameState;
    delete s.war;
    delete s.world.huntingGrounds;
    expect(gameStateSchema.safeParse(s).success).toBe(true);
    const loaded = upgradeSave(s);
    expect(loaded).not.toBeNull();
    expect(loaded!.war).toBeUndefined();
    expect(loaded!.world.huntingGrounds).toBeUndefined();
    const clanId = Object.keys(loaded!.clans.truth).sort()[0]!;
    if (!loaded!.clans.met.includes(clanId)) loaded!.clans.met.push(clanId);
    loaded!.resources.warriors = Math.max(loaded!.resources.warriors, WAR_MIN_WARRIORS + 5);
    const commanderId = loaded!.characters.find((c) => c.alive)!.id;
    expect(canWageWar(loaded!, clanId, commanderId)).toBe(true);
    const after = reduce(loaded!, {
      type: 'wageWar',
      clanId,
      objective: 'raid',
      commanderId,
    });
    expect(after.war).toBeDefined();
  });

  it('saves with populated war and hunting grounds round-trip through upgradeSave', () => {
    let won = false;
    for (let seed = 1; seed <= 100 && !won; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.competence = 100;
      cmd.rein = 0;
      const after = playWar(state, clanId, 'grounds', commanderId);
      if (!after.war || !after.world.huntingGrounds?.length) continue;
      won = true;
      const cloned = JSON.parse(JSON.stringify(after)) as GameState;
      expect(gameStateSchema.safeParse(cloned).success).toBe(true);
      const upgraded = upgradeSave(cloned);
      expect(upgraded).not.toBeNull();
      expect(upgraded!.war?.clanId).toBe(after.war.clanId);
      expect(upgraded!.war?.objective).toBe(after.war.objective);
      expect(upgraded!.war?.commanderId).toBe(after.war.commanderId);
      expect(upgraded!.war?.turn).toBe(after.war.turn);
      expect(upgraded!.war?.deviations).toBe(after.war.deviations);
      expect(upgraded!.world.huntingGrounds).toEqual(after.world.huntingGrounds);
    }
    expect(won).toBe(true);
  });

  it('upgradeSave rejects an invalid war objective', () => {
    const s = JSON.parse(JSON.stringify(newGame(7))) as GameState;
    s.war = {
      clanId: 'x',
      objective: 'invalid' as unknown as WarObjective,
      commanderId: 'y',
      turn: 1,
      deviations: 0,
    };
    expect(gameStateSchema.safeParse(s).success).toBe(false);
    expect(upgradeSave(s)).toBeNull();
  });

  it('grounds removes the place from clan range and gives the band a hunting ground even if already known', () => {
    let won = false;
    for (let seed = 1; seed <= 100; seed++) {
      const { state, clanId, commanderId } = setupMetClan(seed);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.competence = 100;
      cmd.rein = 0;
      const targetPlace = state.clans.truth[clanId]!.placeId;
      // Pre-reveal the place so revealPlace alone cannot count as acquiring a ground
      const truthPlace = state.world.places[targetPlace]!;
      state.world.believed[targetPlace] = {
        id: truthPlace.id,
        name: truthPlace.name,
        kind: truthPlace.kind,
        traits: { ...truthPlace.traits },
        reportedTurn: 0,
        turn: 0,
      };
      const beforeRangeLen = state.clans.truth[clanId]!.identity!.range.length;
      const beforeFeeling = state.clans.truth[clanId]!.feeling;
      const after = playWar(state, clanId, 'grounds', commanderId);
      if (after.clans.truth[clanId]!.feeling < beforeFeeling - 10) {
        won = true;
        expect(after.clans.truth[clanId]!.identity!.range).not.toContain(targetPlace);
        expect(after.clans.truth[clanId]!.identity!.range.length).toBe(beforeRangeLen - 1);
        expect(after.clans.truth[clanId]!.placeId).not.toBe(targetPlace);
        expect(after.world.huntingGrounds).toContain(targetPlace);
        // Holding the hunting ground yields more food on endSeason than without it
        const withoutGround = structuredClone(after);
        delete withoutGround.world.huntingGrounds;
        const nextWith = reduce(after, { type: 'endSeason' });
        const nextWithout = reduce(withoutGround, { type: 'endSeason' });
        expect(nextWith.resources.food).toBeGreaterThan(nextWithout.resources.food);
        break;
      }
    }
    expect(won).toBe(true);
  });

  it('a broken hostile raider does not immediately return as raider on the next endSeason', () => {
    let tested = false;
    for (let seed = 1; seed <= 50; seed++) {
      const { state, commanderId } = setupMetClan(seed);
      const raiderId = state.clans.rivalId ?? Object.keys(state.clans.truth).sort()[0]!;
      state.clans.rivalId = raiderId;
      state.rivalStrength = 12;
      state.clans.truth[raiderId]!.feeling = -80;
      if (!state.clans.met.includes(raiderId)) state.clans.met.push(raiderId);
      const cmd = state.characters.find((c) => c.id === commanderId)!;
      cmd.traits.competence = 100;
      cmd.rein = 0;
      const after = playWar(state, raiderId, 'break', commanderId);
      if (!after.clans.rivalId) {
        tested = true;
        let next = after;
        for (let i = 0; i < 4; i++) {
          next = reduce(next, { type: 'endSeason' });
          expect(next.clans.rivalId).not.toBe(raiderId);
        }
        break;
      }
    }
    expect(tested).toBe(true);
  });
});
