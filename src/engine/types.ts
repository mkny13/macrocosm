import type {
  OptionDef,
  PlaceDef,
  PlaceKind,
  PlaceTraits,
  SetPieceDef,
  SetPieceOptionDef,
  SetPieceStepDef,
} from '../content/index.ts';

export type {
  OptionDef,
  PlaceDef,
  PlaceKind,
  PlaceTraits,
  SetPieceDef,
  SetPieceOptionDef,
  SetPieceStepDef,
};

// Core game types. The engine is pure and deterministic: no Date, no Math.random,
// integers only, no iteration over unordered collections without sorting.
// UI and (future) LLM layers read this state; only engine functions change it.

export type Era = 'tribal' | 'chiefdom';

/** Offices a character can hold in the tribal era. Later eras add more. */
export type Office = 'elder' | 'warleader' | 'huntmaster' | 'speaker';

/** Hidden motivator driving how an advisor acts, what tempts them, and their loyalties. */
export type Motivator =
  | 'duty'
  | 'kin'
  | 'faith'
  | 'craft'
  | 'recognition'
  | 'glory'
  | 'wealth'
  | 'power'
  | 'tradition';

export interface Traits {
  /** 0-100. How well they execute and how well they understand orders. */
  competence: number;
  /** 0-100. Attachment to you personally. */
  loyalty: number;
  /** 0-100. Desire for more power. */
  ambition: number;
  /** 0-100. Willingness to report bad news truthfully. */
  honesty: number;
}

export interface Character {
  id: string;
  name: string;
  office: Office;
  /** Hidden from the player. The UI shows `perceived` instead. */
  traits: Traits;
  motivator: Motivator;
  /** Hidden domain talents outside their primary office. */
  talents: Office[];
  /** What the player believes about this character's traits and discovered talents. */
  perceived: Traits & { talents: Office[] };
  /** -100..100. How the player has treated them (praise, rewards vs rebukes). */
  favor: number;
  /** 0-100. How much they fear you. Suppresses plotting but encourages lying. */
  fear: number;
  /** 0-100. Influence accumulated through delegated responsibility. */
  power: number;
  /** id of the rival they resent most, if any. */
  rivalId: string | null;
  /** Turns of active plotting. >0 means a conspiracy is forming. */
  plotting: number;
  alive: boolean;
  /** Turn they joined the council. */
  since: number;
  /** Current tasks held plus decaying recent burden. */
  load: number;
  /** 0-100 accumulated strain. */
  fatigue: number;
  /** Hidden per-advisor threshold before strain builds (e.g. 2-3 matters/season). */
  capacity: number;
  /** Burnout flag resulting from sustained overload. */
  burnout: boolean;
  /** Consecutive seasons with 0 tasks. */
  idleSeasons: number;
  /** Accumulated domain experience. */
  experience: number;
}

export type CandidateBacker =
  | { kind: 'advisor'; id: string; name: string }
  | { kind: 'faction'; id: string; name: string };

export interface Candidate {
  id: string;
  name: string;
  office: Office;
  traits: Traits;
  motivator: Motivator;
  talents: Office[];
  backer: CandidateBacker;
  /** 1-2 word impression descriptors concealing numeric traits. */
  impressions: string[];
}

export interface Resources {
  food: number;
  population: number;
  warriors: number;
  /** 0-100. Social cohesion; at 0 the tribe scatters. */
  cohesion: number;
  knowledge: number;
}

export type ResourceKey = keyof Resources;

export type Outcome = 'success' | 'partial' | 'failure';

/** A single numeric change, keyed by resource. */
export type ResourceDelta = Partial<Record<ResourceKey, number>>;

export interface Effects {
  resources?: ResourceDelta;
  /** Change to the rival tribe's strength (hidden). */
  rivalStrength?: number;
  /** Flags set true (or false with a leading '!'). */
  flags?: string[];
  /** Tech ids granted. */
  techs?: string[];
  /** Adjust the delegate's own stats. */
  delegate?: { power?: number; loyalty?: number; favor?: number; ambition?: number };
}

export interface Pending {
  briefingId: string;
  /** Instance id unique per game, so the same briefing can recur. */
  instanceId: string;
  turn: number;
  options?: OptionDef[];
  candidates?: Candidate[];
  office?: Office;
}

export interface Order {
  instanceId: string;
  optionId: string;
  /** Character chosen to carry it out. */
  delegateId: string;
}

export interface StandingOrder {
  id: string;
  directiveId: string;
  holderId: string;
  since: number;
  target?: string;
}

/** What actually happened, recorded for the post-game reveal and tests. */
export interface Resolution {
  turn: number;
  instanceId: string;
  briefingId: string;
  orderedOptionId: string;
  executedOptionId: string;
  delegateId: string;
  misunderstood: boolean;
  diverted: boolean;
  outcome: Outcome;
  reportedOutcome: Outcome;
  lied: boolean;
  trueEffects: Effects;
  reportedEffects: Effects;
  /** Whether the truth has been uncovered (by census or informant). */
  exposed: boolean;
  /** Standing order flag. */
  standing?: boolean;
}

export type LogKind =
  | 'report'
  | 'season'
  | 'census'
  | 'whisper'
  | 'court'
  | 'coup'
  | 'era'
  | 'tech'
  | 'threat';

export interface LogEntry {
  turn: number;
  kind: LogKind;
  text: string;
  /** Character speaking or concerned, if any. */
  characterId?: string;
  /** Target character accused, warned against, or referenced, if any. */
  targetCharacterId?: string;
  /** Pre-arrival believed traits recorded for place arrival reports. */
  priorBelief?: PlaceTraits;
  /** Traits revealed upon arrival, recorded to preserve arrival snapshot. */
  revealedTraits?: PlaceTraits;
  /** Set on the report of a free-form order judged outside the engine (audiences). */
  judged?: true;
  /** Set when that judged order settled a whole matter in the chief's own way. */
  matter?: true;
  /** The venture a judged report or a venture's own news belongs to. */
  venture?: string;
  /** Standing order report flag. */
  standing?: boolean;
}

export type GameStatus =
  | { kind: 'playing' }
  | { kind: 'won'; reason: string }
  | { kind: 'lost'; reason: string };

export interface Triumph {
  id: string;
  turn: number;
}

export type PlaceTruth = PlaceDef & {
  baseGame?: number;
  seasonsStayed?: number;
};

export interface TravelState {
  to: string;
  seasonsLeft: number;
  /** The delegate chosen on the "Break camp?" order; default delegate for road hazards. */
  leaderId?: string;
  /** Turn the trip began; the departure season does not count as a season on the road. */
  startedTurn?: number;
}

export interface PlaceBelief {
  id: string;
  name: string;
  kind: PlaceKind;
  traits: PlaceTraits;
  reportedTurn?: number;
  turn?: number;
  reportedBy?: string;
  lied?: boolean;
  diverted?: boolean;
  exposed?: boolean;
}

export interface WorldState {
  here: string;
  travel?: TravelState;
  places: Record<string, PlaceTruth>;
  believed: Record<string, PlaceBelief | undefined>;
}

export interface GameState {
  version: 3;
  seed: number;
  /** Serialized pure-rand xoroshiro128plus state. */
  rng: number[];
  turn: number;
  era: Era;
  tribeName: string;
  leaderName: string;
  /** Ground truth. */
  resources: Resources;
  /** What the player has been told. Synced to truth by the yearly census. */
  believed: Resources;
  /** Known world geography: true places and reported beliefs. */
  world: WorldState;
  rivalStrength: number;
  characters: Character[];
  techs: string[];
  flags: string[];
  pending: Pending[];
  orders: Order[];
  /** Attention points left this season for treating council members. */
  attention: number;
  resolutions: Resolution[];
  log: LogEntry[];
  status: GameStatus;
  nextId: number;
  triumphs: Triumph[];
  activeTriumph: string | null;
  standing?: StandingOrder[];
  /**
   * The chronicle: short facts established in talk or by verdicts (promises, names, grudges,
   * plans), carried into every later talk so the world remembers (D-043). Data only; the engine
   * keeps it bounded but never reads meaning into it.
   */
  chronicle?: ChronicleEntry[];
  /** Undertakings the chief invented in their own words, judged season by season (D-044). */
  ventures?: Venture[];
  /** Active multi-step set piece (such as the Great Hunt), if one is currently in progress. */
  setPiece?: ActiveSetPiece;
}

export type VentureStatus = 'active' | 'done' | 'failed' | 'dropped';

/**
 * An undertaking no content offered ("find the people across the river"), carried by one
 * advisor across seasons until it is done, fails, or is dropped (D-044).
 */
export interface Venture {
  id: string;
  title: string;
  goal: string;
  holderId: string;
  since: number;
  /** 0-100; 100 means done. */
  progress: number;
  status: VentureStatus;
  /** Season the status last changed. */
  ended?: number;
}

export interface ChronicleEntry {
  turn: number;
  text: string;
  /** Characters the fact concerns. */
  about?: string[];
}

export interface SetPieceChoice {
  optionId: string;
  roleCharacterId?: string;
}

export interface SetPieceResolution {
  outcome: Outcome;
  reportedOutcome: Outcome;
  trueEffects: Effects;
  reportedEffects: Effects;
  misunderstood: boolean;
  diverted: boolean;
  lied: boolean;
  chiefInjured?: boolean;
}

export interface ActiveSetPiece {
  defId: string;
  stepIndex: number;
  choices: Record<number, SetPieceChoice>;
  resolution?: SetPieceResolution;
}

export type Treatment = 'praise' | 'reward' | 'rebuke' | 'banish';

export interface DossierEntry {
  turn: number;
  text: string;
  kind?: LogKind;
}

export interface AdvisorDossier {
  reports: DossierEntry[];
  exposures: DossierEntry[];
  treatments: DossierEntry[];
  whispers: DossierEntry[];
}

export type Action =
  | { type: 'order'; order: Order }
  /** Withdraws the order given on a matter (the chief will settle it another way). */
  | { type: 'cancelOrder'; instanceId: string }
  /** Starts, or drops, a venture the chief invented (D-044). */
  | { type: 'startVenture'; title: string; goal: string; holderId: string }
  | { type: 'dropVenture'; id: string }
  /** Records a short fact in the chronicle (D-043). */
  | { type: 'record'; text: string; about?: string[] }
  | { type: 'treat'; characterId: string; treatment: Treatment }
  | { type: 'endSeason' }
  | { type: 'acknowledgeTriumph' }
  | { type: 'appoint'; instanceId: string; candidateId: string }
  | { type: 'issueStanding'; directiveId: string; holderId: string; target?: string }
  | { type: 'revokeStanding'; id: string }
  | { type: 'setPieceChoice'; stepIndex: number; optionId: string; roleCharacterId?: string }
  | JudgedAction;

/** Effects a judge may set on a free-form order. The engine caps every number. */
export interface JudgedEffects {
  resources?: ResourceDelta;
  rivalStrength?: number;
  delegate?: { power?: number; loyalty?: number; favor?: number };
}

/**
 * The outcome of a free-form order, decided outside the engine (by a language model in an
 * audience) and applied here within hard limits. `trueEffects` change the world;
 * `reportedEffects` change what the chief believes; `report` is what the advisor says.
 */
export interface JudgedAction {
  type: 'judged';
  characterId: string;
  /**
   * A pending matter this order settles in the chief's own way, in place of its options. The
   * matter closes; its limits are the widest its own options reach (see JUDGED_CAP).
   */
  matterId?: string;
  /** A venture this verdict is one season's step of (D-044). */
  ventureId?: string;
  /** Venture only: change in progress (capped at VENTURE_STEP each way). */
  progress?: number;
  /** Venture only: the judge says it is finished one way or the other. */
  ventureEnd?: 'done' | 'failed';
  order: string;
  outcome: Outcome;
  trueEffects: JudgedEffects;
  reportedEffects: JudgedEffects;
  report: string;
}
