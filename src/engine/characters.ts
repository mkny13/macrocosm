import {
  ALL_QUIRKS,
  NON_THREATENING_MOTIVATORS,
  THREATENING_MOTIVATORS,
} from '../content/index.ts';
import { clamp, Rng } from './rng.ts';
import type {
  Candidate,
  CandidateBacker,
  Character,
  ChiefdomOffice,
  Era,
  GameState,
  Memory,
  Motivator,
  Office,
  Quirk,
  Traits,
  TribalOffice,
} from './types.ts';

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

/** Title for a council seat, or a plain councillor when the member holds no office. */
export function officeTitle(office: Office | undefined): string {
  return office ? OFFICE_TITLE[office] : 'Councillor';
}

export const OFFICE_TITLE: Record<Office, string> = {
  elder: 'Keeper of Lore',
  warleader: 'War Leader',
  huntmaster: 'Hunt Master',
  speaker: 'Speaker to Strangers',
  priest: 'Priest',
  champion: 'Champion',
  steward: 'Steward',
  envoy: 'Envoy',
};

export const OFFICE_DOMAIN: Record<Office, string> = {
  elder: 'guide our lore',
  warleader: 'lead in war',
  huntmaster: 'lead the hunt',
  speaker: 'treat with strangers',
  priest: 'keep the shrine and omens',
  champion: 'lead in war',
  steward: 'tend stores and fields',
  envoy: 'treat with neighbours',
};

export const CHIEFDOM_OFFICES: ChiefdomOffice[] = ['priest', 'champion', 'steward', 'envoy'];

export const TRIBAL_TO_CHIEFDOM: Record<TribalOffice, ChiefdomOffice> = {
  elder: 'priest',
  warleader: 'champion',
  huntmaster: 'steward',
  speaker: 'envoy',
};

export const CHIEFDOM_TO_TRIBAL: Record<ChiefdomOffice, TribalOffice> = {
  priest: 'elder',
  champion: 'warleader',
  steward: 'huntmaster',
  envoy: 'speaker',
};

export function tribalOfficeOf(office: Office): TribalOffice {
  return office in CHIEFDOM_TO_TRIBAL
    ? CHIEFDOM_TO_TRIBAL[office as ChiefdomOffice]
    : (office as TribalOffice);
}

export function hasOffice(c: Character | undefined, tribal: TribalOffice): boolean {
  if (!c?.office) return false;
  return c.office === tribal || c.office === TRIBAL_TO_CHIEFDOM[tribal];
}

export function sameSeat(a: Office | undefined, b: Office | undefined): boolean {
  return a !== undefined && b !== undefined && tribalOfficeOf(a) === tribalOfficeOf(b);
}

export function officeForEra(tribal: TribalOffice, era: Era): Office {
  return era === 'chiefdom' ? TRIBAL_TO_CHIEFDOM[tribal] : tribal;
}

export const MOTIVATOR_HINT: Record<Motivator, string> = {
  duty: 'speaks often of duty and the common good',
  kin: 'speaks warmly of family hearths and blood ties',
  faith: 'watches for omens and the will of the spirits',
  craft: 'obsesses over technique and avoiding waste',
  recognition: 'brightens visibly when praised or noticed',
  glory: 'kindles at tales of daring and renown',
  wealth: 'keeps close count of skins and stores',
  power: 'measures the standing of every seat at the fire',
  tradition: 'cites the customs of the ancestors',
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

export const ALL_OFFICES: Office[] = ['elder', 'warleader', 'huntmaster', 'speaker'];

/**
 * Rolls 1-2 distinct quirks. Draws from a sub-stream seeded by the current rng state, so the main
 * stream is not advanced: adding quirks does not reshuffle every seeded game's briefings or dice.
 */
export function rollQuirks(source: Rng): Quirk[] {
  const [a = 0, b = 0] = source.state();
  const rng = Rng.fromSeed(Math.imul(a ^ 0x5bd1e995, 31) + b);
  const count = rng.pick([1, 2]);
  const available = [...ALL_QUIRKS];
  const picked: Quirk[] = [];
  for (let i = 0; i < count; i++) {
    const q = rng.pick(available.filter((item) => !picked.includes(item)));
    picked.push(q);
  }
  return picked;
}

export function makeCharacter(
  rng: Rng,
  state: Pick<GameState, 'nextId' | 'turn'>,
  office: Office | undefined,
): Character {
  const traits = rollTraits(rng);
  const nonThreatening = rng.chance(50);
  const motivator: Motivator = nonThreatening
    ? rng.pick([...NON_THREATENING_MOTIVATORS])
    : rng.pick([...THREATENING_MOTIVATORS]);
  const otherOffices = ALL_OFFICES.filter((o) => o !== office);
  const talent = rng.pick(otherOffices);
  const quirks = rollQuirks(rng);
  return {
    id: `c${state.nextId}`,
    name: makeName(rng),
    office,
    traits,
    motivator,
    talents: [talent],
    quirks,
    memories: [],
    perceived: {
      competence: fuzz(rng, traits.competence, 20),
      loyalty: fuzz(rng, traits.loyalty, 25),
      ambition: fuzz(rng, traits.ambition, 25),
      honesty: fuzz(rng, traits.honesty, 25),
      talents: [],
      quirks: [...quirks],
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
    strain: 0,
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

export const CLAN_FACTIONS: readonly { id: string; name: string }[] = [
  { id: 'elders', name: 'Clan Elders' },
  { id: 'hearth', name: 'Hearth Keepers' },
  { id: 'hunters', name: 'Hunters of the Ridge' },
  { id: 'warriors', name: 'Young Warriors' },
  { id: 'gatherers', name: 'Gatherers and Foragers' },
];

const IMPRESSION_WORDS: readonly string[] = [
  'steady',
  'watchful',
  'plain-spoken',
  'fierce',
  'cautious',
  'untested',
  'bold',
  'quiet',
  'devoted',
  'sharp-eyed',
  'seasoned',
  'defiant',
  'deliberate',
  'proud',
  'humble',
  'resolute',
  'tireless',
  'shrewd',
];

export function rollImpressions(rng: Rng, traits: Traits, _motivator?: Motivator): string[] {
  const pool: string[] = [];
  if (traits.competence >= 65) pool.push('seasoned', 'sharp-eyed', 'capable');
  else if (traits.competence <= 40) pool.push('untested', 'green', 'clumsy');
  else pool.push('steady', 'watchful');

  if (traits.loyalty >= 65) pool.push('devoted', 'steadfast', 'humble');
  else if (traits.loyalty <= 40) pool.push('restless', 'independent', 'distant');

  if (traits.ambition >= 65) pool.push('fierce', 'bold', 'proud');
  else if (traits.ambition <= 40) pool.push('quiet', 'deliberate', 'unassuming');

  if (traits.honesty >= 65) pool.push('plain-spoken', 'blunt', 'resolute');
  else if (traits.honesty <= 40) pool.push('guarded', 'shrewd', 'sly');

  const count = rng.pick([1, 2]);
  const picked: string[] = [];
  for (let i = 0; i < count; i++) {
    const word = rng.pick(pool.filter((w) => !picked.includes(w))) ?? rng.pick(IMPRESSION_WORDS);
    picked.push(word);
  }
  return picked;
}

export function generateCandidates(
  rng: Rng,
  state: Pick<GameState, 'characters' | 'nextId'>,
  office: Office,
  count: number = rng.pick([2, 3]),
): Candidate[] {
  const livingAdvisors = state.characters.filter((c) => c.alive);
  const possibleBackers: CandidateBacker[] = [
    ...livingAdvisors.map((adv) => ({ kind: 'advisor' as const, id: adv.id, name: adv.name })),
    ...CLAN_FACTIONS.map((fac) => ({ kind: 'faction' as const, id: fac.id, name: fac.name })),
  ];

  const availableBackers = [...possibleBackers];
  const candidates: Candidate[] = [];

  for (let i = 0; i < count; i++) {
    let backer: CandidateBacker;
    if (availableBackers.length > 0) {
      const idx = rng.int(0, availableBackers.length - 1);
      backer = availableBackers.splice(idx, 1)[0]!;
    } else {
      backer = rng.pick(possibleBackers);
    }

    const traits = rollTraits(rng);
    const nonThreatening = rng.chance(50);
    const motivator: Motivator = nonThreatening
      ? rng.pick([...NON_THREATENING_MOTIVATORS])
      : rng.pick([...THREATENING_MOTIVATORS]);
    const otherOffices = ALL_OFFICES.filter((o) => o !== office);
    const talent = rng.pick(otherOffices);
    const impressions = rollImpressions(rng, traits, motivator);
    const quirks = rollQuirks(rng);

    candidates.push({
      id: `cand-${state.nextId++}`,
      name: makeName(rng),
      office,
      traits,
      motivator,
      talents: [talent],
      quirks,
      backer,
      impressions,
    });
  }
  return candidates;
}

/** Effective competence for a task: reduced when acting outside their office (unless talented), overloaded, fatigued, or burnt out. */
export function effectiveCompetence(
  c: Character,
  allowed: readonly Office[],
  primaryOfficeVacant = false,
): number {
  let comp = c.traits.competence;
  const isTalented = c.talents.some((t) => allowed.some((a) => sameSeat(t, a)));
  if (primaryOfficeVacant) {
    comp -= 25;
  } else if (sameSeat(allowed[0], c.office)) {
    // natural fit
  } else if (isTalented) {
    // Hidden talent waives out-of-office competence penalty
  } else if (c.office && allowed.some((a) => sameSeat(c.office, a))) {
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
  if ((c.strain ?? 0) >= 50) {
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

const STRAIN_QUIET: Record<Motivator, string> = {
  faith: 'quietly troubled in spirit, glancing often toward the sacred stones',
  kin: 'tight-lipped when camp families are named, guarding a quiet ache',
  tradition: 'uneasy at the fire, muttering of old ways set aside',
  duty: 'stiff-jawed, carrying out orders with a heavy, silent reluctance',
  craft: 'restless and sharp-tongued when good work is wasted',
  recognition: 'bruised in pride, speaking less than their wont',
  glory: 'chafing at caution, restless for a bolder stroke',
  wealth: 'counting every lost skin with a sour, pinched look',
  power: 'watchful and cool, weighing what each slight costs them',
};

const STRAIN_STRONG: Record<Motivator, string> = {
  faith: 'torn in conscience, praying under their breath as though the spirits turn away',
  kin: 'hollow-eyed with grief and anger at what was asked of their own blood',
  tradition: 'bitterly estranged, scarcely able to look at the hearth they no longer know',
  duty: 'worn raw by orders that twist their sense of what they owe the band',
  craft: 'seething at the waste of honest labour, hands clenched at their sides',
  recognition: 'wounded and proud, nursing every slight behind a cold stare',
  glory: 'smouldering under restraint, spoiling to prove their worth by force',
  wealth: 'embittered by ruinous waste, watching the stores with dark resentment',
  power: 'cold and coiled, measuring how much longer they will endure being bent',
};

/** Describe an advisor's hidden strain in words only (never digits); empty below 30. */
export function describeStrain(c: Pick<Character, 'strain' | 'motivator'>): string {
  const strain = c.strain ?? 0;
  if (strain >= 60) return STRAIN_STRONG[c.motivator];
  if (strain >= 30) return STRAIN_QUIET[c.motivator];
  return '';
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

/**
 * Build a council character shared by appointment (#41) and a joined clan's chief (#239).
 * The perceived traits are fuzzed versions of the truth; the character starts with no load,
 * no plotting and a small amount of power. `clanId` marks a joined clan's chief as owing
 * their first loyalty to their own people.
 */
export function createCharacter(
  rng: Rng,
  state: Pick<GameState, 'nextId' | 'turn'>,
  office: Office | undefined,
  opts: {
    name: string;
    traits: Traits;
    motivator: Motivator;
    talents: Office[];
    quirks: Quirk[];
    memories: Memory[];
    clanId?: string;
    power?: number;
    loyaltyBonus?: number;
  },
): Character {
  const loyaltyBonus = opts.loyaltyBonus ?? 0;
  const fresh: Character = {
    id: `c${state.nextId++}`,
    name: opts.name,
    office,
    traits: { ...opts.traits, loyalty: clamp(opts.traits.loyalty + loyaltyBonus, 0, 100) },
    motivator: opts.motivator,
    talents: opts.talents,
    quirks: opts.quirks,
    memories: opts.memories,
    perceived: {
      competence: clamp(opts.traits.competence + rng.int(-20, 20), 0, 100),
      loyalty: clamp(opts.traits.loyalty + loyaltyBonus + rng.int(-25, 25), 0, 100),
      ambition: clamp(opts.traits.ambition + rng.int(-25, 25), 0, 100),
      honesty: clamp(opts.traits.honesty + rng.int(-25, 25), 0, 100),
      talents: [],
      quirks: [...opts.quirks],
    },
    favor: 0,
    fear: 10,
    power: opts.power ?? rng.int(10, 30),
    rivalId: null,
    plotting: 0,
    alive: true,
    since: state.turn,
    load: 0,
    fatigue: 0,
    strain: 0,
    capacity: rng.int(2, 3),
    burnout: false,
    idleSeasons: 0,
    experience: 0,
    ...(opts.clanId ? { clanId: opts.clanId } : {}),
  };
  return fresh;
}

/** What the chief did that an advisor reads as slack or tightness on the leash. */
export type ReinSignal = 'praise' | 'rebuke' | 'overrule' | 'reward';

const REIN_STEP: Record<ReinSignal, number> = { praise: 6, reward: 4, rebuke: -8, overrule: -5 };

/** Percent scaling of a step by quirk. A proud advisor takes more rope than you meant to give. */
const REIN_QUIRK_PCT: Partial<Record<Quirk, Partial<Record<ReinSignal, number>>>> = {
  proud: { praise: 150, reward: 150, rebuke: 50, overrule: 50 },
  cautious: { praise: 50, reward: 50, rebuke: 150, overrule: 150 },
};

/** Hidden leash, 0 (tight) to 100 (loose). Absent reads as 50. */
export function reinOf(c: Pick<Character, 'rein'>): number {
  return c.rein ?? 50;
}

/** Moves an advisor's hidden leash by what the chief just did. Pure: no Rng. */
export function nudgeRein(c: Character, signal: ReinSignal): void {
  let pct = 100;
  for (const q of c.quirks) pct = Math.trunc((pct * (REIN_QUIRK_PCT[q]?.[signal] ?? 100)) / 100);
  c.rein = clamp(reinOf(c) + Math.trunc((REIN_STEP[signal] * pct) / 100), 0, 100);
}

/** Percent chance (0-90) an advisor lies when reporting a non-success outcome. */
export function advisorLieOdds(c: Pick<Character, 'traits' | 'fear'>): number {
  return clamp(
    Math.round((100 - c.traits.honesty) * 0.7 + c.fear * 0.3 - c.traits.loyalty * 0.1),
    0,
    90,
  );
}
