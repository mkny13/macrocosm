import { getMotivator, getQuirkModifiers, MEMORY_KINDS, POLITY_CONFIG } from '../content/index.ts';
import { byId, hasOffice, living } from './characters.ts';
import { startCrisis } from './crisis.ts';
import { addMemory, createMemory, getMemoryDecay } from './debts.ts';
import { removeCharacter } from './lifecycle.ts';
import { isHarvestBeat, log } from './log.ts';
import { applyResources } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import { whisperText } from './text.ts';
import type { Character, GameState, Memory } from './types.ts';

function applyStrainBreakingPoint(state: GameState, c: Character): void {
  if ((c.strain ?? 0) < 80) return;
  c.strain = 40;
  if (getMotivator(c.motivator).canPlot) {
    if (c.plotting === 0) c.plotting = 1;
    addMemory(
      c,
      createMemory(state, 'betrayed', {
        weight: 6,
        summary: 'You made me betray what I am.',
      }),
    );
    return;
  }
  if (c.quirks.includes('vengeful') || c.quirks.includes('proud')) {
    addMemory(
      c,
      createMemory(state, 'betrayed', {
        weight: 8,
        summary: 'You forced my hand against my own nature.',
      }),
    );
    c.traits.loyalty = clamp(c.traits.loyalty - 5, 0, 100);
    return;
  }
  applyResources(state.resources, { cohesion: -3 });
  applyResources(state.believed, { cohesion: -3 });
  log(
    state,
    'court',
    `${c.name} snaps before the fire over orders against their nature; the camp falls silent.`,
    c.id,
  );
}

/** Fixed court defence against a plotter's coup attempt. */
export function courtDefense(state: GameState, council: Character[], plotterId: string): number {
  const loyal = council.filter(
    (c) => c.id !== plotterId && c.alive && c.plotting === 0 && c.traits.loyalty >= 50,
  );
  return (
    30 +
    Math.floor(state.resources.cohesion / 4) +
    loyal.reduce((s, c) => s + Math.floor(c.power / 2), 0)
  );
}

function applyPassedOverRivals(state: GameState, council: Character[]): void {
  // Passed-over rivals lose favor when their rival is heavily loaded
  for (const c of council) {
    if (c.load === 0 && c.rivalId) {
      const rival = byId(state, c.rivalId);
      if (rival?.alive && rival.load >= 2) {
        c.favor = clamp(c.favor - 4, -100, 100);
        log(state, 'court', `${c.name} resents ${rival.name}'s favour with you.`, c.id);
      }
    }
  }
}

function updateFatigueAndRest(state: GameState, council: Character[]): void {
  // Fatigue accumulation, burnout, and rest recovery
  for (const c of council) {
    if (c.load > c.capacity) {
      const prevFatigue = c.fatigue;
      c.fatigue = clamp(c.fatigue + 25, 0, 100);
      c.idleSeasons = 0;
      if (c.fatigue >= 75 || (prevFatigue >= 25 && c.fatigue >= 50)) {
        c.burnout = true;
        c.traits.loyalty = clamp(c.traits.loyalty - 5, 0, 100);
        log(state, 'court', `${c.name} has burned out from exhaustion and strain.`, c.id);
      }
    } else if (c.load === 0) {
      c.fatigue = clamp(c.fatigue - 35, 0, 100);
      c.idleSeasons += 1;
      if (c.idleSeasons >= 2 || (c.idleSeasons >= 1 && c.fatigue === 0)) {
        if (c.burnout) {
          c.burnout = false;
          log(state, 'court', `${c.name} has rested and recovered from burnout.`, c.id);
        }
      }
    } else {
      c.idleSeasons = 0;
    }
    const strainDecay = c.load === 0 ? 15 : 5;
    c.strain = clamp((c.strain ?? 0) - strainDecay, 0, 100);
  }
}

function applyIdleDecay(council: Character[]): void {
  // Advisors idle for 3+ seasons lose skill and interest
  for (const c of council) {
    if (c.idleSeasons >= 3) {
      c.traits.competence = clamp(c.traits.competence - 1, 0, 100);
      c.traits.loyalty = clamp(c.traits.loyalty - 2, 0, 100);
    }
  }
}

function decayLoad(council: Character[]): void {
  // Decay load at season end
  for (const c of council) {
    c.load = Math.max(0, Math.floor(c.load / 2));
  }
}

function fadeMemories(state: GameState, council: Character[]): void {
  // Memories fade at the year-end count: Winter on the road, Harvest once settled.
  if (!isHarvestBeat(state)) return;
  for (const c of council.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const remaining: Memory[] = [];
    for (const m of c.memories) {
      m.weight -= getMemoryDecay(c, m, state.turn);
      if (m.weight > 0) remaining.push(m);
    }
    c.memories = remaining;
  }
}

function tallyRulerMemories(c: Character): { rulerDebt: number; rulerGrudge: number } {
  let rulerDebt = 0;
  let rulerGrudge = 0;
  for (const m of c.memories) {
    if (m.targetId) continue;
    if (MEMORY_KINDS[m.kind].polarity === 'debt') rulerDebt += m.weight;
    else rulerGrudge += m.weight;
  }
  return { rulerDebt, rulerGrudge };
}

function updatePlottingDrift(
  state: GameState,
  rng: Rng,
  c: Character,
  rulerDebt: number,
  rulerGrudge: number,
  plotDiscontentModifier: number | undefined,
): void {
  const mDef = getMotivator(c.motivator);
  const priestSchemes = state.polity === 'shrine' && c.office === 'priest';
  if (!mDef.canPlot && !priestSchemes) {
    c.plotting = 0;
    return;
  }
  const discontent =
    c.traits.ambition +
    c.power / 2 -
    c.traits.loyalty -
    c.fear / 2 -
    c.favor / 4 +
    (rulerGrudge - rulerDebt) * 2 +
    (plotDiscontentModifier ?? 0) +
    (priestSchemes ? POLITY_CONFIG.shrine.priestDiscontentBonus : 0);
  if (c.plotting === 0) {
    if (discontent > 30 && rng.chance(Math.min(25, (discontent - 30) / 2))) c.plotting = 1;
  } else if (discontent < 15 && rng.chance(50)) {
    c.plotting = 0;
  } else {
    c.plotting++;
  }
}

function updateLoyaltyAndPlotting(
  state: GameState,
  rng: Rng,
  council: Character[],
  heavyLoad: boolean,
): void {
  for (const c of council) {
    const qMods = getQuirkModifiers(c.quirks);
    const { rulerDebt, rulerGrudge } = tallyRulerMemories(c);
    const memoryLoyaltyShift = Math.floor((rulerDebt - rulerGrudge) * 1.5);
    const target = clamp(50 + c.favor / 2 + memoryLoyaltyShift, 0, 100);
    c.traits.loyalty = clamp(c.traits.loyalty + Math.sign(target - c.traits.loyalty), 0, 100);
    const fearDecayBonus = rulerDebt >= 5 ? 1 : 0;
    c.fear = clamp(c.fear - 2 - fearDecayBonus + (heavyLoad ? 2 : 0), 0, 100);
    if (c.power > 20) c.power = clamp(c.power - 1, 0, 100);
    c.favor = clamp(c.favor - Math.sign(c.favor) * 2, -100, 100);
    if (c.power > 50 && rng.chance(30)) c.traits.ambition = clamp(c.traits.ambition + 1, 0, 100);

    updatePlottingDrift(state, rng, c, rulerDebt, rulerGrudge, qMods.plotDiscontentModifier);
  }
}

function applyStrainBreakingPoints(state: GameState, council: Character[]): void {
  // Strain breaking points: deterministic by priority, no rng draw.
  for (const c of council) {
    applyStrainBreakingPoint(state, c);
  }
}

function emitInformantWhispers(state: GameState, rng: Rng, council: Character[]): void {
  // Whispers: true warnings from the loyal and honest, false ones from ambitious rivals.
  for (const plotter of council.filter((c) => c.plotting > 0)) {
    for (const informant of council) {
      if (informant.id === plotter.id || informant.plotting > 0) continue;
      if (informant.traits.honesty >= 50 && informant.traits.loyalty >= 50 && rng.chance(35)) {
        log(
          state,
          'whisper',
          `${informant.name} whispers: "${plotter.name} meets with armed men after dark."`,
          informant.id,
          plotter.id,
        );
        break;
      }
    }
  }
}

function emitRivalWhispers(state: GameState, rng: Rng, council: Character[]): void {
  for (const c of council) {
    // A grudge makes its target a rival in all but name, even without a designated rivalId.
    const isRivalGrudge = (m: Memory) => m.kind === 'credit_taken' || m.kind === 'passed_over';
    const designated = c.rivalId ? byId(state, c.rivalId) : undefined;
    const grudgeTarget = c.memories
      .filter((m) => m.targetId && isRivalGrudge(m) && byId(state, m.targetId)?.alive)
      .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
      .map((m) => byId(state, m.targetId!))[0];
    const rival = designated?.alive ? designated : grudgeTarget;
    if (!rival?.alive || rival.plotting > 0) continue;
    const qMods = getQuirkModifiers(c.quirks);
    const rivalGrudge = c.memories.find((m) => m.targetId === rival.id && isRivalGrudge(m));
    if (c.traits.ambition < 60 && !rivalGrudge) continue;
    let chance = c.traits.ambition >= 60 ? 8 : 4;
    if (rivalGrudge) chance = Math.round((chance + 12) * qMods.falseAccusationMultiplier);
    if (rng.chance(clamp(chance, 1, 80))) {
      log(state, 'whisper', whisperText(c, rival, rivalGrudge), c.id, rival.id);
    }
  }
}

function resolveCoups(state: GameState, rng: Rng, council: Character[]): void {
  // Coups.
  for (const plotter of council.filter((c) => c.plotting >= 4 && c.alive)) {
    const defense = courtDefense(state, council, plotter.id);
    const shrineThreat = state.polity === 'shrine' && plotter.office === 'priest';
    const attack =
      plotter.power + rng.int(0, 30) + (hasOffice(plotter, 'warleader') || shrineThreat ? 10 : 0);
    if (attack > defense) {
      // The coup breaks, but the reign does not end: the chief answers it (#259).
      startCrisis(state, rng, plotter, council);
      return;
    }
    removeCharacter(state, rng, plotter, 'coup', council);
  }
}

export function court(state: GameState, rng: Rng): void {
  const council = living(state);
  const heavyLoad = council.some((c) => c.load >= 3);

  applyPassedOverRivals(state, council);
  updateFatigueAndRest(state, council);
  applyIdleDecay(council);
  decayLoad(council);
  fadeMemories(state, council);
  updateLoyaltyAndPlotting(state, rng, council, heavyLoad);
  applyStrainBreakingPoints(state, council);
  emitInformantWhispers(state, rng, council);
  emitRivalWhispers(state, rng, council);
  resolveCoups(state, rng, council);
}
