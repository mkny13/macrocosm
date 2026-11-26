import { clamp, type Rng } from './rng.ts';
import type { Agenda, Character, GameState, Office, Traits } from './types.ts';

const ONSETS = [
  'K',
  'T',
  'M',
  'N',
  'S',
  'R',
  'B',
  'D',
  'G',
  'H',
  'V',
  'Z',
  'Ar',
  'Ul',
  'Esh',
  'Or',
];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'aa', 'ei', 'ou'];
const CODAS = ['', 'n', 'k', 'r', 'sh', 'th', 'l', 'm', 'ga', 'ra', 'ta'];

export function makeName(rng: Rng): string {
  const syl = () => rng.pick(ONSETS).toLowerCase() + rng.pick(VOWELS);
  const raw = syl() + (rng.chance(60) ? syl() : '') + rng.pick(CODAS);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export const OFFICE_TITLE: Record<Office, string> = {
  elder: 'Keeper of Lore',
  warleader: 'War Leader',
  huntmaster: 'Hunt Master',
  speaker: 'Speaker to Strangers',
};

export const AGENDA_HINT: Record<Agenda, string> = {
  glory: 'craves glory',
  wealth: 'hoards for their own hearth',
  tradition: 'clings to the old ways',
  power: 'wants a seat closer to yours',
};

const fuzz = (rng: Rng, v: number, spread: number) => clamp(v + rng.int(-spread, spread), 0, 100);

function rollTraits(rng: Rng): Traits {
  return {
    competence: rng.int(25, 85),
    loyalty: rng.int(30, 80),
    ambition: rng.int(15, 85),
    honesty: rng.int(20, 90),
  };
}

export function makeCharacter(
  rng: Rng,
  state: Pick<GameState, 'nextId' | 'turn'>,
  office: Office,
): Character {
  const traits = rollTraits(rng);
  const agenda = rng.pick<Agenda>(['glory', 'wealth', 'tradition', 'power']);
  return {
    id: `c${state.nextId}`,
    name: makeName(rng),
    office,
    traits,
    agenda,
    perceived: {
      competence: fuzz(rng, traits.competence, 20),
      loyalty: fuzz(rng, traits.loyalty, 25),
      ambition: fuzz(rng, traits.ambition, 25),
      honesty: fuzz(rng, traits.honesty, 25),
    },
    favor: 0,
    fear: 10,
    power: rng.int(10, 30),
    rivalId: null,
    plotting: 0,
    alive: true,
    since: state.turn,
    load: 0,
    fatigue: 0,
    capacity: rng.int(2, 3),
    burnout: false,
    idleSeasons: 0,
    experience: 0,
  };
}

/** Assign each character a rival: someone else whose ambition clashes with theirs. */
export function assignRivals(rng: Rng, chars: Character[]): void {
  const living = chars.filter((c) => c.alive);
  for (const c of living) {
    if (c.rivalId && living.some((o) => o.id === c.rivalId)) continue;
    const others = living.filter((o) => o.id !== c.id);
    c.rivalId = others.length > 0 && rng.chance(70) ? rng.pick(others).id : null;
  }
}

/** Effective competence for a task: reduced when acting outside their office, overloaded, fatigued, or burnt out. */
export function effectiveCompetence(c: Character, allowed: readonly Office[]): number {
  let comp = c.traits.competence;
  if (allowed[0] === c.office) {
    // natural fit
  } else if (allowed.includes(c.office)) {
    comp -= 10;
  } else {
    comp -= 25;
  }
  if (c.load > c.capacity) {
    comp -= (c.load - c.capacity) * 10;
  }
  if (c.fatigue > 50) {
    comp -= 10;
  }
  if (c.burnout) {
    comp -= 20;
  }
  return clamp(comp, 0, 100);
}

/** Describe an advisor's fatigue in words based on fatigue and burnout. */
export function describeFatigue(c: Character): string {
  if (c.burnout || c.fatigue >= 75) {
    return 'has not slept since the crossing; hollow-eyed with exhaustion';
  }
  if (c.fatigue >= 50) {
    return 'showing strain, eyes weary';
  }
  if (c.fatigue >= 25) {
    return 'bearing the pace steadily';
  }
  return 'alert and fresh';
}

export function living(state: GameState): Character[] {
  return state.characters.filter((c) => c.alive);
}

export function byId(state: GameState, id: string): Character | undefined {
  return state.characters.find((c) => c.id === id);
}

/** Describe a perceived 0-100 value in words, for the UI and future LLM prompts. */
export function describeLevel(value: number, words: [string, string, string, string]): string {
  if (value < 30) return words[0];
  if (value < 50) return words[1];
  if (value < 70) return words[2];
  return words[3];
}
