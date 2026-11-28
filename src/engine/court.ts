import { getMotivator } from '../content/index.ts';
import { byId, living } from './characters.ts';
import { createAppointmentPending, log, reassignDeadBackers } from './log.ts';
import { clamp, type Rng } from './rng.ts';
import type { GameState } from './types.ts';

export function court(state: GameState, rng: Rng): void {
  const council = living(state);

  const heavyLoad = council.some((c) => c.load >= 3);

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
  }

  // Advisors idle for 3+ seasons lose skill and interest
  for (const c of council) {
    if (c.idleSeasons >= 3) {
      c.traits.competence = clamp(c.traits.competence - 1, 0, 100);
      c.traits.loyalty = clamp(c.traits.loyalty - 2, 0, 100);
    }
  }

  // Decay load at season end
  for (const c of council) {
    c.load = Math.max(0, Math.floor(c.load / 2));
  }

  for (const c of council) {
    const target = 50 + c.favor / 2;
    c.traits.loyalty = clamp(c.traits.loyalty + Math.sign(target - c.traits.loyalty), 0, 100);
    c.fear = clamp(c.fear - 2 + (heavyLoad ? 2 : 0), 0, 100);
    if (c.power > 20) c.power = clamp(c.power - 1, 0, 100);
    c.favor = clamp(c.favor - Math.sign(c.favor) * 2, -100, 100);
    if (c.power > 50 && rng.chance(30)) c.traits.ambition = clamp(c.traits.ambition + 1, 0, 100);

    const mDef = getMotivator(c.motivator);
    if (!mDef.canPlot) {
      c.plotting = 0;
    } else {
      const discontent =
        c.traits.ambition + c.power / 2 - c.traits.loyalty - c.fear / 2 - c.favor / 4;
      if (c.plotting === 0) {
        if (discontent > 30 && rng.chance(Math.min(25, (discontent - 30) / 2))) c.plotting = 1;
      } else if (discontent < 15 && rng.chance(50)) {
        c.plotting = 0;
      } else {
        c.plotting++;
      }
    }
  }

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
  for (const c of council) {
    const rival = c.rivalId ? byId(state, c.rivalId) : undefined;
    if (!rival?.alive || rival.plotting > 0 || c.traits.ambition < 60) continue;
    if (rng.chance(8))
      log(
        state,
        'whisper',
        `${c.name} whispers: "Watch ${rival.name}. They speak against you."`,
        c.id,
        rival.id,
      );
  }

  // Coups.
  for (const plotter of council.filter((c) => c.plotting >= 4 && c.alive)) {
    const loyal = council.filter(
      (c) => c.id !== plotter.id && c.alive && c.plotting === 0 && c.traits.loyalty >= 50,
    );
    const defense =
      30 +
      Math.floor(state.resources.cohesion / 4) +
      loyal.reduce((s, c) => s + Math.floor(c.power / 2), 0);
    const attack = plotter.power + rng.int(0, 30) + (plotter.office === 'warleader' ? 10 : 0);
    if (attack > defense) {
      state.status = {
        kind: 'lost',
        reason: `${plotter.name} seized power. Your council did not save you.`,
      };
      log(
        state,
        'coup',
        `${plotter.name} and their followers come for you in the night. You are overthrown.`,
        plotter.id,
      );
      return;
    }
    plotter.alive = false;
    plotter.plotting = 0;
    reassignDeadBackers(state, rng, plotter.id);
    for (const c of council) c.fear = clamp(c.fear + 10, 0, 100);
    log(
      state,
      'coup',
      `${plotter.name} tried to seize power and failed. They are dead.`,
      plotter.id,
    );
    createAppointmentPending(state, rng, plotter.office);
  }
}
