import { getMotivator, getStandingDirective, type StandingDirectiveDef } from '../content/index.ts';
import { byId, effectiveCompetence, sameSeat } from './characters.ts';
import { applyClanEffect } from './clans.ts';
import { applyResources, applyTrueEffects, downgrade, mergeEffects } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import { deltaText, fill } from './text.ts';
import type {
  Character,
  Effects,
  GameState,
  LogEntry,
  Outcome,
  Resolution,
  StandingOrder,
} from './types.ts';

/**
 * Resolve active standing orders for the season.
 * Mutates `state` (resources, believed, characters, log, resolutions) and removes dead/invalid orders.
 * Generic engine only: content data driven, with no directiveId branches.
 */
export function resolveStanding(state: GameState, rng: Rng): void {
  if (!state.standing || state.standing.length === 0) return;

  const remaining: StandingOrder[] = [];

  for (const order of state.standing) {
    let directive: StandingDirectiveDef;
    try {
      directive = getStandingDirective(order.directiveId);
    } catch {
      state.log.push({
        turn: state.turn,
        kind: 'court',
        text: `Standing order ${order.id} was dropped: unknown directive "${order.directiveId}".`,
      });
      continue;
    }

    const holder = byId(state, order.holderId);
    if (!holder?.alive) {
      state.log.push({
        turn: state.turn,
        kind: 'court',
        text: `Standing order "${directive.label}" ended: ${holder?.name ?? 'The holder'} is no longer living.`,
        characterId: holder?.id,
      });
      continue;
    }

    if (!holder.office || !directive.offices.some((o) => sameSeat(holder.office, o))) {
      state.log.push({
        turn: state.turn,
        kind: 'court',
        text: `Standing order "${directive.label}" ended: ${holder.name} no longer holds the required office.`,
        characterId: holder.id,
      });
      continue;
    }

    let target: Character | undefined;
    if (directive.target === 'character') {
      target = order.target ? byId(state, order.target) : undefined;
      if (!target?.alive) {
        state.log.push({
          turn: state.turn,
          kind: 'court',
          text: `Standing order "${directive.label}" ended: the target is no longer living.`,
          characterId: holder.id,
          targetCharacterId: order.target,
        });
        continue;
      }
    }

    remaining.push(order);

    // 1. Add loadCost to holder's load
    holder.load += directive.loadCost;
    holder.idleSeasons = 0;

    // 2. Compute odds
    const comp = effectiveCompetence(holder, directive.offices, false);
    const t = holder.traits;
    const mDef = getMotivator(holder.motivator);
    const restless = t.ambition - t.loyalty;
    const divertOdds =
      mDef.canDivert && restless > 20
        ? clamp(restless / 2 + holder.power / 5 - holder.fear / 4 - holder.favor / 10, 0, 60)
        : 0;
    const successOdds = clamp(50 + comp - directive.difficulty, 5, 95);
    const partialOdds = clamp(25, 0, 100 - successOdds);
    const lieOdds = clamp((100 - t.honesty) * 0.6 + holder.fear * 0.4 - holder.favor / 5, 0, 90);

    // 3. Roll outcome
    const diverted = rng.chance(divertOdds);
    const roll = rng.int(1, 100);
    let outcome: Outcome =
      roll <= successOdds ? 'success' : roll <= successOdds + partialOdds ? 'partial' : 'failure';
    if (diverted) outcome = downgrade(outcome);

    let trueFx: Effects = directive[outcome];
    if (diverted) {
      trueFx = mergeEffects(trueFx, { delegate: { power: 5 } });
    }

    // 4. Report and lie
    const bad = outcome !== 'success';
    const lied = bad && rng.chance(lieOdds);
    const reportedOutcome: Outcome = lied ? 'success' : outcome;
    const reportedFx: Effects = { resources: directive[reportedOutcome].resources ?? {} };

    // 5. Apply effects
    applyTrueEffects(state, holder, trueFx);
    applyResources(state.believed, reportedFx.resources);
    if (directive.target === 'clan' && order.target)
      applyClanEffect(
        state,
        order.target,
        trueFx.clan,
        true,
        lied ? (directive[reportedOutcome].clan ?? null) : undefined,
      );

    // Holding standing responsibility builds influence
    holder.power = clamp(holder.power + 1, 0, 100);

    // 6. Reveal target trait on success
    if (outcome === 'success' && directive.revealTargetTrait && target) {
      const traitKey = directive.revealTargetTrait;
      const trueVal = target.traits[traitKey];
      const percVal = target.perceived[traitKey];
      if (percVal < trueVal) {
        target.perceived[traitKey] = Math.min(trueVal, percVal + 1);
      } else if (percVal > trueVal) {
        target.perceived[traitKey] = Math.max(trueVal, percVal - 1);
      }
    }

    // 7. Push log and resolution records
    const template = directive.reportText[reportedOutcome];
    let text = fill(template, state, holder)
      .replaceAll('{holder}', holder.name)
      .replaceAll('{target}', target?.name ?? '');
    const delta = deltaText(reportedFx.resources);
    if (delta && !text.includes('(')) {
      text += delta;
    }

    const resolution: Resolution = {
      turn: state.turn,
      instanceId: `standing-${order.id}-${state.turn}`,
      briefingId: directive.id,
      orderedOptionId: directive.id,
      executedOptionId: directive.id,
      delegateId: holder.id,
      misunderstood: false,
      diverted,
      outcome,
      reportedOutcome,
      lied,
      trueEffects: trueFx,
      reportedEffects: reportedFx,
      exposed: false,
      standing: true,
    };
    state.resolutions.push(resolution);

    const logEntry: LogEntry = {
      turn: state.turn,
      kind: 'report',
      text,
      characterId: holder.id,
      targetCharacterId: target?.id,
      standing: true,
    };
    state.log.push(logEntry);
  }

  state.standing = remaining;
}
