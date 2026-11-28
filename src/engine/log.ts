import { CLAN_FACTIONS, generateCandidates, living, OFFICE_TITLE } from './characters.ts';
import type { Rng } from './rng.ts';
import type { GameState, LogEntry, LogKind, Office, OptionDef } from './types.ts';

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const ATTENTION_PER_SEASON = 2;
export const BRIEFINGS_PER_SEASON = 2;
export const MAX_TURNS = 80;
export const WIN_POPULATION = 110;
export const TRIUMPH_GATHERING = 'gathering-of-clans';

export const seasonOf = (turn: number) => turn % 4;
export const yearOf = (turn: number) => Math.floor(turn / 4) + 1;

export function log(
  state: GameState,
  kind: LogKind,
  text: string,
  characterId?: string,
  targetCharacterId?: string,
): void {
  const entry: LogEntry = { turn: state.turn, kind, text };
  if (characterId) entry.characterId = characterId;
  if (targetCharacterId) entry.targetCharacterId = targetCharacterId;
  state.log.push(entry);
}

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
