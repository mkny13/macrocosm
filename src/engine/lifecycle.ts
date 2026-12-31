import { getQuirkModifiers } from '../content/index.ts';
import {
  assignRivals,
  CLAN_FACTIONS,
  createCharacter,
  generateCandidates,
  living,
  OFFICE_TITLE,
  officeTitle,
  rollQuirks,
} from './characters.ts';
import { addMemory, createMemory } from './debts.ts';
import { log } from './log.ts';
import { applyResources } from './resolve.ts';
import { clamp, type Rng } from './rng.ts';
import type { Candidate, Character, GameState, Office, OptionDef, Pending } from './types.ts';
import { MOOD_MAX, MOOD_MIN } from './voices.ts';

export function reassignDeadBackers(state: GameState, rng: Rng, deceasedId?: string): void {
  const livingAdvisors = living(state).filter((c) => c.id !== deceasedId);
  for (const p of state.pending) {
    if (!p.candidates) continue;
    let changed = false;
    for (const cand of p.candidates) {
      const isDeadAdvisor =
        cand.backer.kind === 'advisor' &&
        (cand.backer.id === deceasedId ||
          !state.characters.some((c) => c.id === cand.backer.id && c.alive));
      if (isDeadAdvisor) {
        const usedAdvisorIds = new Set(
          p.candidates
            .filter(
              (c) =>
                c.backer.kind === 'advisor' &&
                c.backer.id !== deceasedId &&
                state.characters.some((a) => a.id === c.backer.id && a.alive),
            )
            .map((c) => c.backer.id),
        );
        const unusedLiving = livingAdvisors.filter((a) => !usedAdvisorIds.has(a.id));

        const usedFactionIds = new Set(
          p.candidates.filter((c) => c.backer.kind === 'faction').map((c) => c.backer.id),
        );
        const unusedFactions = CLAN_FACTIONS.filter((f) => !usedFactionIds.has(f.id));

        if (unusedLiving.length > 0) {
          const adv = rng.pick(unusedLiving);
          cand.backer = { kind: 'advisor', id: adv.id, name: adv.name };
        } else if (unusedFactions.length > 0) {
          const fac = rng.pick(unusedFactions);
          cand.backer = { kind: 'faction', id: fac.id, name: fac.name };
        } else if (livingAdvisors.length > 0) {
          const adv = rng.pick(livingAdvisors);
          cand.backer = { kind: 'advisor', id: adv.id, name: adv.name };
        } else {
          const fac = rng.pick([...CLAN_FACTIONS]);
          cand.backer = { kind: 'faction', id: fac.id, name: fac.name };
        }
        changed = true;
      }
    }
    if (changed && p.options) {
      for (const opt of p.options) {
        const cand = p.candidates.find((c) => c.id === opt.id);
        if (cand) {
          opt.label = `Appoint ${cand.name} (${cand.backer.name})`;
        }
      }
    }
  }
}

export function createAppointmentPending(state: GameState, rng: Rng, office: Office): void {
  if (state.pending.some((p) => p.office === office || p.briefingId === `appoint-${office}`))
    return;

  const count = rng.pick([2, 3]);
  const candidates = generateCandidates(rng, state, office, count);
  const options: OptionDef[] = candidates.map((cand) => ({
    id: cand.id,
    label: `Appoint ${cand.name} (${cand.backer.name})`,
    clarity: 100,
    difficulty: 0,
    delegates: [office],
    tempts: [],
    offends: [],
    success: {},
    partial: {},
    failure: {},
    done: `appointed ${cand.name} as ${OFFICE_TITLE[office]}`,
  }));

  state.pending.push({
    briefingId: `appoint-${office}`,
    instanceId: `b${state.nextId++}`,
    turn: state.turn,
    options,
    candidates,
    office,
  });
}

function applyChosenBackerEffect(state: GameState, cand: Candidate): void {
  const backerFavorShift = 8;
  if (cand.backer.kind === 'advisor') {
    const backerAdv = state.characters.find((c) => c.alive && c.id === cand.backer.id);
    if (backerAdv) {
      backerAdv.favor = clamp(backerAdv.favor + backerFavorShift, -100, 100);
    }
  } else if (cand.backer.kind === 'faction') {
    applyResources(state.resources, { cohesion: 5 });
    applyResources(state.believed, { cohesion: 5 });
  } else if (cand.backer.kind === 'voice') {
    const voice = state.voices[cand.backer.id];
    if (voice) {
      voice.trueMood = clamp(voice.trueMood + 1, MOOD_MIN, MOOD_MAX);
      voice.believedMood = clamp(voice.believedMood + 1, MOOD_MIN, MOOD_MAX);
    }
  }
}

function applyAppointmentBackerEffects(state: GameState, p: Pending, cand: Candidate): void {
  const rivalFavorShift = -8;
  applyChosenBackerEffect(state, cand);

  const penalized = new Set<string>();
  for (const other of p.candidates ?? []) {
    if (other.id === cand.id) continue;
    if (other.backer.kind === 'advisor') {
      if (cand.backer.kind === 'advisor' && other.backer.id === cand.backer.id) continue;
      if (!penalized.has(other.backer.id)) {
        penalized.add(other.backer.id);
        const rivalAdv = state.characters.find((c) => c.alive && c.id === other.backer.id);
        if (rivalAdv) {
          rivalAdv.favor = clamp(rivalAdv.favor + rivalFavorShift, -100, 100);
        }
      }
    } else if (other.backer.kind === 'faction') {
      applyResources(state.resources, { cohesion: -2 });
      applyResources(state.believed, { cohesion: -2 });
    }
  }
}

export function appointCandidate(state: GameState, rng: Rng, p: Pending, cand: Candidate): void {
  const loyaltyBonus = 8;

  const quirks = cand.quirks ?? rollQuirks(rng);
  const fresh: Character = {
    ...createCharacter(rng, state, p.office!, {
      name: cand.name,
      traits: cand.traits,
      motivator: cand.motivator,
      talents: cand.talents,
      quirks,
      memories: cand.memories ?? [],
      clanId: cand.clanId,
      loyaltyBonus,
    }),
    alive: true,
  };

  applyAppointmentBackerEffects(state, p, cand);

  state.characters.push(fresh);
  assignRivals(rng, state.characters);

  log(
    state,
    'court',
    `${fresh.name} joins your council as ${officeTitle(fresh.office)}, backed by ${cand.backer.name}.`,
    fresh.id,
  );

  state.pending = state.pending.filter((x) => x.instanceId !== p.instanceId);
  state.orders = state.orders.filter((o) => o.instanceId !== p.instanceId);
}

/** Removes an advisor who walked away in a split, freeing their office for a new appointment. */
export function departCharacter(state: GameState, rng: Rng, c: Character): void {
  c.alive = false;
  c.plotting = 0;
  reassignDeadBackers(state, rng, c.id);
  state.orders = state.orders.filter((o) => o.delegateId !== c.id);
  if (c.office) createAppointmentPending(state, rng, c.office);
}

export function removeCharacter(
  state: GameState,
  rng: Rng,
  c: Character,
  cause: 'banished' | 'coup',
  council?: Character[],
): void {
  if (cause === 'banished') {
    const others = living(state).filter((o) => o.id !== c.id);
    c.alive = false;
    c.plotting = 0;
    reassignDeadBackers(state, rng, c.id);
    for (const o of others) {
      const oMods = getQuirkModifiers(o.quirks);
      o.fear = clamp(o.fear + 8 + (oMods.witnessBanishFearBonus ?? 0), 0, 100);
      if (oMods.witnessBanishLoyaltyLoss) {
        o.traits.loyalty = clamp(o.traits.loyalty - oMods.witnessBanishLoyaltyLoss, 0, 100);
      }
      if (oMods.witnessBanishGrudge) {
        addMemory(
          o,
          createMemory(state, 'betrayed', { summary: 'You cast an advisor into exile', weight: 3 }),
        );
      }
      if (o.rivalId === c.id) o.favor = clamp(o.favor + 5, -100, 100);
    }
    state.orders = state.orders.filter((o) => o.delegateId !== c.id);
    log(state, 'court', `You banish ${c.name}. The council watches in silence.`, c.id);
    // A powerful exile may not go quietly.
    if (rng.chance(c.power - 40)) {
      applyResources(state.resources, { warriors: -3, cohesion: -10 });
      applyResources(state.believed, { warriors: -3, cohesion: -10 });
      log(
        state,
        'coup',
        `${c.name} refuses exile. Warriors loyal to them fight before fleeing.`,
        c.id,
      );
    }
    if (c.office) createAppointmentPending(state, rng, c.office);
  } else {
    const fearTargets = council ?? living(state);
    c.alive = false;
    c.plotting = 0;
    reassignDeadBackers(state, rng, c.id);
    for (const o of fearTargets) o.fear = clamp(o.fear + 10, 0, 100);
    log(state, 'coup', `${c.name} tried to seize power and failed. They are dead.`, c.id);
    if (c.office) createAppointmentPending(state, rng, c.office);
  }
}
