import {
  type BriefingDef,
  getBriefing,
  getMotivator,
  getQuirkModifiers,
  getStandingDirective,
  type OptionDef,
  type StandingDirectiveDef,
} from '../content/index.ts';

import { presenterOf } from './briefings.ts';
import { byId, effectiveCompetence, OFFICE_DOMAIN, reinOf, sameSeat } from './characters.ts';
import { addRivalStrength, gatheringEffects, gatheringSuccessBonus } from './clans.ts';
import { composedScalePct, scaleEffects } from './compose.ts';
import { applyCustomAdoption } from './customs.ts';
import { addMemory, createMemory } from './debts.ts';
import { clamp, type Rng } from './rng.ts';
import { fill } from './text.ts';
import type {
  Character,
  Effects,
  GameState,
  IntentId,
  Motivator,
  Outcome,
  Pending,
  Quirk,
  Resolution,
  ResourceKey,
  Resources,
} from './types.ts';

// The delegation pipeline: the heart of the game.
//
//   order ──► 1. interpretation (may misunderstand → executes a different option)
//         ──► 2. motivator    (may divert the order to serve themselves)
//         ──► 3. execution    (competence vs difficulty → success/partial/failure)
//         ──► 4. report       (may lie about a bad result, out of fear or dishonesty)
//
// True effects change `resources`; reported effects change `believed`.
// Every probability is exposed in `odds()` so the UI, tests and tuning tools agree.

export interface Odds {
  understand: number;
  divert: number;
  success: number;
  partial: number;
  lieIfBad: number;
}

export function odds(
  c: Character,
  opt: OptionDef,
  briefing: BriefingDef,
  primaryOfficeVacant = false,
  bonusSuccess = 0,
  state?: GameState,
  optionCount = briefing.options.length,
): Odds {
  const comp = effectiveCompetence(c, opt.delegates, primaryOfficeVacant);
  const t = c.traits;
  const understand = optionCount > 1 ? clamp(30 + opt.clarity * 0.4 + comp * 0.4, 5, 98) : 100;
  const mDef = getMotivator(c.motivator);
  const tempted = opt.tempts.includes(c.motivator);
  const restless = t.ambition - t.loyalty;
  const qMods = getQuirkModifiers(c.quirks);
  const divert =
    mDef.canDivert && (tempted || restless > 20)
      ? clamp(
          (tempted ? 20 : 0) +
            restless / 2 +
            c.power / 5 -
            c.fear / 4 -
            c.favor / 10 +
            (qMods.divertBonus ?? 0),
          0,
          60,
        )
      : 0;
  const gatheringBonus =
    state && briefing.id === 'clan-gathering' && opt.id === 'host'
      ? gatheringSuccessBonus(state)
      : 0;
  const success = clamp(50 + comp - opt.difficulty + bonusSuccess + gatheringBonus, 5, 95);
  const partial = clamp(25, 0, 100 - success);
  const lieIfBad = clamp((100 - t.honesty) * 0.6 + c.fear * 0.4 - c.favor / 5, 0, 90);
  return { understand, divert, success, partial, lieIfBad };
}

const LEVEL: Outcome[] = ['failure', 'partial', 'success'];

const QUIRK_STRAIN_OFFENCE: Partial<Record<Quirk, Motivator>> = {
  pious: 'faith',
  greedy: 'wealth',
  proud: 'recognition',
  'soft-hearted': 'kin',
  cautious: 'glory',
};

function optionOffends(briefingId: string, optionId: string): Motivator[] {
  if (briefingId === 'scouts' && optionId.startsWith('scout:')) return ['kin'];
  try {
    return getBriefing(briefingId).options.find((o) => o.id === optionId)?.offends ?? [];
  } catch {
    return [];
  }
}

function hasRecentSameOffence(state: GameState, delegate: Character): boolean {
  for (const r of state.resolutions) {
    if (r.delegateId !== delegate.id) continue;
    if (state.turn - r.turn >= 4) continue;
    if (optionOffends(r.briefingId, r.executedOptionId).includes(delegate.motivator)) {
      return true;
    }
  }
  return false;
}

function applyOrderStrain(state: GameState, delegate: Character, executed: OptionDef): void {
  const m = delegate.motivator;
  const current = delegate.strain ?? 0;
  if ((executed.offends ?? []).includes(m)) {
    let gain = 20;
    if (delegate.quirks.some((q) => QUIRK_STRAIN_OFFENCE[q] === m)) gain += 10;
    if (hasRecentSameOffence(state, delegate)) gain += 10;
    delegate.strain = clamp(current + gain, 0, 100);
    return;
  }
  if ((executed.tempts ?? []).includes(m)) {
    delegate.strain = clamp(current - 5, 0, 100);
  }
}
export const downgrade = (o: Outcome): Outcome =>
  LEVEL[Math.max(0, LEVEL.indexOf(o) - 1)] as Outcome;

export function mergeEffects(a: Effects, b: Effects | undefined): Effects {
  if (!b) return a;
  const resources: Partial<Record<ResourceKey, number>> = { ...(a.resources ?? {}) };
  for (const [k, v] of Object.entries(b.resources ?? {}) as [ResourceKey, number][]) {
    resources[k] = (resources[k] ?? 0) + v;
  }
  return {
    resources,
    rivalStrength: (a.rivalStrength ?? 0) + (b.rivalStrength ?? 0),
    flags: [...(a.flags ?? []), ...(b.flags ?? [])],
    techs: [...(a.techs ?? []), ...(b.techs ?? [])],
    ...(a.clan || b.clan
      ? {
          clan: {
            kind: (a.clan ?? b.clan)!.kind,
            weight: (a.clan?.weight ?? 0) + (b.clan?.weight ?? 0),
          },
        }
      : {}),
    presenterMemory: b.presenterMemory ?? a.presenterMemory,
    delegate: {
      power: (a.delegate?.power ?? 0) + (b.delegate?.power ?? 0),
      loyalty: (a.delegate?.loyalty ?? 0) + (b.delegate?.loyalty ?? 0),
      favor: (a.delegate?.favor ?? 0) + (b.delegate?.favor ?? 0),
      ambition: (a.delegate?.ambition ?? 0) + (b.delegate?.ambition ?? 0),
    },
  };
}

const RESOURCE_CAP: Record<ResourceKey, number> = {
  food: 9999,
  population: 9999,
  warriors: 9999,
  cohesion: 100,
  knowledge: 9999,
};

export function applyResources(target: Resources, delta: Effects['resources']): void {
  for (const [k, v] of Object.entries(delta ?? {}) as [ResourceKey, number][]) {
    target[k] = clamp(target[k] + v, 0, RESOURCE_CAP[k]);
  }
}

/** Apply true effects to the world (techs, flags, rival, delegate stats). Mutates state. */
export function applyTrueEffects(state: GameState, delegate: Character, fx: Effects): void {
  applyResources(state.resources, fx.resources);
  addRivalStrength(state, fx.rivalStrength);
  for (const f of fx.flags ?? []) {
    if (f.startsWith('!')) state.flags = state.flags.filter((x) => x !== f.slice(1));
    else if (!state.flags.includes(f)) state.flags.push(f);
  }
  for (const t of fx.techs ?? []) if (!state.techs.includes(t)) state.techs.push(t);
  const d = fx.delegate;
  if (d) {
    delegate.power = clamp(delegate.power + (d.power ?? 0), 0, 100);
    delegate.traits.loyalty = clamp(delegate.traits.loyalty + (d.loyalty ?? 0), 0, 100);
    delegate.favor = clamp(delegate.favor + (d.favor ?? 0), -100, 100);
    delegate.traits.ambition = clamp(delegate.traits.ambition + (d.ambition ?? 0), 0, 100);
  }
}

/**
 * Success bonus that standing orders grant to a briefing order (`boostsBriefings`).
 * Only orders whose holder is alive and still in a permitted office (and, for
 * character-targeted directives, whose target still lives) count: orders left by a
 * departed advisor stay on `state.standing` until `resolveStanding` drops them.
 */
export function standingBriefingBonus(
  state: GameState,
  briefingId: string,
  optionId: string,
): number {
  let bonus = 0;
  for (const so of state.standing ?? []) {
    let d: StandingDirectiveDef;
    try {
      d = getStandingDirective(so.directiveId);
    } catch {
      continue; // ignore unknown directive
    }
    if (!d.boostsBriefings) continue;
    if (!d.boostsBriefings.ids.includes(briefingId) && !d.boostsBriefings.ids.includes(optionId))
      continue;
    const holder = byId(state, so.holderId);
    if (!holder?.alive || !holder.office || !d.offices.some((o) => sameSeat(holder.office, o)))
      continue;
    if (d.target === 'character') {
      const target = so.target ? byId(state, so.target) : undefined;
      if (!target?.alive) continue;
    }
    bonus += d.boostsBriefings.bonus;
  }
  return bonus;
}

/** Apply a memory to the briefing's presenter (e.g. when burying a pitch). */
function applyPresenterMemory(
  state: GameState,
  briefing: BriefingDef,
  pm: Effects['presenterMemory'],
): void {
  if (!pm) return;
  const presenter = presenterOf(state, briefing);
  if (!presenter) return;
  const briefingTitle = briefing.title ? fill(briefing.title, state, presenter) : 'my counsel';
  addMemory(
    presenter,
    createMemory(state, pm.kind, {
      weight: pm.weight,
      summary:
        pm.kind === 'passed_over' ? `You buried my counsel on "${briefingTitle}"` : undefined,
    }),
  );
}

/**
 * Resolve one order. Mutates `state` (resources, believed, delegate) and returns the record.
 * `forced` marks orders the council carried out on its own because the leader gave none.
 */
export function resolveOrder(
  state: GameState,
  rng: Rng,
  pending: Pending,
  optionId: string,
  delegate: Character,
  options?: OptionDef[],
  byRuler = true,
  intent?: IntentId,
): Resolution {
  const briefing = getBriefing(pending.briefingId);
  const opts = options ?? pending.options ?? briefing.options;
  const ordered = opts.find((o) => o.id === optionId);
  if (!ordered) throw new Error(`Option ${optionId} not in ${briefing.id}`);
  delegate.load += 1;
  delegate.idleSeasons = 0;
  const isPrimaryVacant = !state.characters.some(
    (c) => c.alive && sameSeat(c.office, ordered.delegates[0]),
  );
  const standingBonus = standingBriefingBonus(state, briefing.id, ordered.id);
  const p = odds(delegate, ordered, briefing, isPrimaryVacant, standingBonus, state, opts.length);

  // 1. Interpretation
  const misunderstood = !rng.chance(p.understand);
  const scoutOpts = ordered.id.startsWith('scout:')
    ? opts.filter((o) => o.id !== ordered.id && o.id.startsWith('scout:'))
    : [];
  const otherOpts = opts.filter((o) => o.id !== ordered.id);
  const intentOpts = intent ? otherOpts.filter((o) => o.serves?.includes(intent)) : [];
  const executed = misunderstood
    ? scoutOpts.length > 0
      ? rng.pick(scoutOpts)!
      : (rng.pick(intentOpts.length > 0 ? intentOpts : otherOpts) ?? ordered)
    : ordered;
  const isExecPrimaryVacant = !state.characters.some(
    (c) => c.alive && sameSeat(c.office, executed.delegates[0]),
  );
  const standingExecBonus = standingBriefingBonus(state, briefing.id, executed.id);
  const pe = misunderstood
    ? odds(delegate, executed, briefing, isExecPrimaryVacant, standingExecBonus, state, opts.length)
    : p;

  // 2. Agenda
  const diverted = rng.chance(pe.divert);

  // 3. Execution
  const roll = rng.int(1, 100);
  let outcome: Outcome =
    roll <= pe.success ? 'success' : roll <= pe.success + pe.partial ? 'partial' : 'failure';
  if (diverted) outcome = downgrade(outcome);
  let adaptedToIntent = false;
  if (intent && outcome === 'failure' && !diverted) {
    const execComp = effectiveCompetence(delegate, executed.delegates, isExecPrimaryVacant);
    const rein = reinOf(delegate);
    if (execComp >= 60 && rein >= 60) {
      const adaptChance = clamp(Math.floor((execComp + rein) / 4) - 20, 0, 30);
      if (rng.chance(adaptChance)) {
        outcome = 'partial';
        adaptedToIntent = true;
      }
    }
  }
  const scale = composedScalePct(pending);
  let trueFx: Effects = scaleEffects(executed[outcome], scale);
  if (briefing.id === 'clan-gathering') trueFx = gatheringEffects(state, trueFx);
  if (diverted) trueFx = mergeEffects(trueFx, executed.divert ?? { delegate: { power: 5 } });

  // 4. Report. Misunderstanding is honest: they report what they believe you asked.
  // Diversion is always concealed. Bad results may be dressed up as success.
  const bad = outcome !== 'success';
  const lied = bad && rng.chance(p.lieIfBad);
  const reportedOutcome: Outcome = lied ? 'success' : outcome;
  let reportedRaw = scaleEffects(executed[reportedOutcome], scale);
  if (briefing.id === 'clan-gathering') reportedRaw = gatheringEffects(state, reportedRaw);
  const reportedFx: Effects = {
    resources: reportedRaw.resources ?? {},
  };

  applyTrueEffects(state, delegate, trueFx);
  if (briefing.pitch?.custom && executed.id === 'back' && outcome === 'success') {
    applyCustomAdoption(state, briefing.pitch.custom);
  }
  applyResources(state.believed, reportedFx.resources);
  applyPresenterMemory(state, briefing, trueFx.presenterMemory);
  applyOrderStrain(state, delegate, executed);

  // Delegation itself confers influence.
  delegate.power = clamp(delegate.power + 2, 0, 100);

  // Hidden talent reveal when acting outside their office
  if (!(delegate.office && executed.delegates.some((o) => sameSeat(delegate.office, o)))) {
    for (const talent of delegate.talents) {
      if (executed.delegates.some((o) => sameSeat(talent, o))) {
        if (!delegate.perceived.talents.some((pt) => sameSeat(pt, talent))) {
          delegate.perceived.talents.push(talent);
          state.log.push({
            turn: state.turn,
            kind: 'court',
            text: `Who knew ${delegate.name} could ${OFFICE_DOMAIN[talent]}?`,
            characterId: delegate.id,
          });
        }
      }
    }
  }

  // In-domain success grants experience; stretch tasks (difficulty > competence) grant double.
  // Reaching milestones permanently increases traits.competence (capped at 95).
  const inDomain =
    delegate.office !== undefined && executed.delegates.some((o) => sameSeat(delegate.office, o));
  if (inDomain && outcome === 'success') {
    const isStretch = executed.difficulty > delegate.traits.competence;
    const expGain = isStretch ? 2 : 1;
    const oldMilestones = Math.floor(delegate.experience / 2);
    delegate.experience += expGain;
    const newMilestones = Math.floor(delegate.experience / 2);
    const compGain = newMilestones - oldMilestones;
    if (compGain > 0) {
      delegate.traits.competence = Math.min(95, delegate.traits.competence + compGain);
    }
  }

  // Backing costs: heavily backed advisor (load >= 2 or favor >= 20) failing publicly hurts cohesion and council favor
  if ((delegate.load >= 2 || delegate.favor >= 20) && outcome === 'failure') {
    applyResources(state.resources, { cohesion: -4 });
    applyResources(state.believed, { cohesion: -4 });
    for (const other of state.characters.filter((c) => c.alive && c.id !== delegate.id)) {
      other.favor = clamp(other.favor - 5, -100, 100);
    }
    state.log.push({
      turn: state.turn,
      kind: 'court',
      text: `${delegate.name}'s failure as your trusted advisor damages standing: cohesion falls and the council loses favor.`,
      characterId: delegate.id,
    });
  }

  // Your opinion of them follows what you were told.
  const shift = reportedOutcome === 'success' ? 4 : reportedOutcome === 'partial' ? 0 : -5;
  delegate.perceived.competence = clamp(delegate.perceived.competence + shift, 0, 100);

  // Memories of the ruler's choices form only when the ruler gave the order. When an advisor acted
  // alone, nobody was trusted or passed over. Gratitude follows the *reported* outcome, never the
  // true one, so the dossier cannot reveal an unexposed lie.
  if (byRuler) {
    // Passed-over holder of the same domain gains a grudge.
    const primaryOffice = executed.delegates[0];
    for (const other of state.characters) {
      if (!other.alive || other.id === delegate.id || !sameSeat(other.office, primaryOffice))
        continue;
      addMemory(
        other,
        createMemory(state, 'credit_taken', {
          targetId: delegate.id,
          targetName: delegate.name,
          summary: `${delegate.name} took credit for my domain`,
        }),
      );
    }

    if (reportedOutcome === 'success') {
      const briefingTitle = briefing.title ? fill(briefing.title, state, delegate) : 'our mission';
      addMemory(
        delegate,
        createMemory(state, 'praised', {
          summary: `You trusted my counsel on "${briefingTitle}"`,
          weight: 2,
        }),
      );
    }
  }

  return {
    turn: state.turn,
    instanceId: pending.instanceId,
    briefingId: briefing.id,
    orderedOptionId: ordered.id,
    executedOptionId: executed.id,
    delegateId: delegate.id,
    misunderstood,
    diverted,
    outcome,
    reportedOutcome,
    lied,
    trueEffects: trueFx,
    reportedEffects: reportedFx,
    exposed: false,
    ...(intent ? { intent } : {}),
    ...(adaptedToIntent ? { adaptedToIntent: true as const } : {}),
  };
}
