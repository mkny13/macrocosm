import type {
  IntentId,
  OptionDef,
  PlaceDef,
  PlaceKind,
  PlaceTraits,
  PracticeKey,
  SetPieceDef,
  SetPieceOptionDef,
  SetPieceStepDef,
} from '../content/index.ts';

export type {
  IntentId,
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

export type BuildKind = 'granary' | 'shrine' | 'wall';

export interface SettlementBuild {
  kind: BuildKind;
  beatsLeft: number;
  delegateId?: string;
}

export interface SettlementBelieved {
  fields: number;
  herds: number;
  stores: number;
}

/** Where and when the band settled. Present only in the settled era (#399, #403). */
export interface Settlement {
  /** The turn the band settled; settled beats count from here. */
  sinceTurn: number;
  /** The place the band settled at. */
  placeId: string;
  /** Workable plots cleared around the settlement. */
  fields: number;
  /** Livestock head kept by the settlement. */
  herds: number;
  /** Surplus grain and provisions held in storage. */
  stores: number;
  /** Plots sown in the Sowing beat, awaiting Harvest. */
  sown?: number;
  /** Lasting builds currently under construction. */
  builds: SettlementBuild[];
  /** Completed lasting builds. */
  completed: BuildKind[];
  /** Steward-reported counts; synced to truth at the Harvest census. */
  believed?: SettlementBelieved;
  /** True when a bad-harvest event has blighted the coming harvest. */
  badHarvest?: boolean;
}

/** Political system chosen at settling (#402). Absent in tribal and old saves. */
export type Polity = 'elders' | 'hereditary' | 'shrine';

export interface HereditaryState {
  heirId: string;
  claimantId: string;
  claimantSupport: number;
}

export type TribalOffice = 'elder' | 'warleader' | 'huntmaster' | 'speaker';
export type ChiefdomOffice = 'steward' | 'priest' | 'envoy' | 'champion';

/** Offices a character can hold in the tribal or chiefdom era. */
export type Office = TribalOffice | ChiefdomOffice;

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

/** Quirks that color how advisors behave, speak, and react to ruler actions. */
export type Quirk = 'proud' | 'cautious' | 'pious' | 'greedy' | 'vengeful' | 'soft-hearted';

/** Kinds of memorable debts and grudges an advisor can form. */
export type MemoryKind =
  | 'rebuked'
  | 'praised'
  | 'rewarded'
  | 'passed_over'
  | 'credit_taken'
  | 'betrayed'
  | 'promised';

export interface Memory {
  id: string;
  kind: MemoryKind;
  targetId?: string;
  summary: string;
  turn: number;
  weight: number;
}

export type ClanMemoryKind = 'gift' | 'debt' | 'insult' | 'raid' | 'marriage' | 'join' | 'refusal';

/**
 * The hidden way the neighbours judge the band (#236): they warm to generosity or they respect
 * strength. Never shown before game over. Absent on old saves: treated as neutral, no scaling.
 */
export type NeighbourDoctrine = 'generosity' | 'strength';

/** A clan's memory of the band; the `Memory` shape with the clan kinds. */
export type ClanMemory = Omit<Memory, 'kind' | 'targetId'> & { kind: ClanMemoryKind };

export type ClanTemperament = 'proud' | 'wary' | 'generous' | 'grasping' | 'hot-headed';

/** Who a clan is: drawn per game by `initClans`. Engine-side truth, never shown directly. */
export interface ClanIdentity {
  name: string;
  chief: { name: string; motivator: Motivator };
  temperament: ClanTemperament;
  needs: string[];
  /** Place ids the clan roams. */
  range: string[];
}

/** What is true of a neighbouring clan. Never shown to the player. */
export interface ClanTruth {
  /** Absent in saves from before #253; those clans are the fixed `LEGACY_CLANS`. */
  identity?: ClanIdentity;
  placeId: string;
  size: number;
  /** -100..100. How the clan truly feels about the band. */
  feeling: number;
  memories: ClanMemory[];
  /** The season the band last sat down with this clan at a trading meet. */
  lastMeet?: number;
  /** 'free' (default, absent on old saves): roams and can be met. 'joined': its people are
   * part of the band and it no longer roams or sends meets. 'gone': it went to the Ash Clan
   * after a refused join request and is removed from play. */
  status?: 'free' | 'joined' | 'gone';
  /** Turn until which a broken clan cannot turn raider (#393). */
  brokenUntil?: number;
}

/** What the player has heard of a clan. */
export interface ClanBelief {
  placeId?: string;
  sizeGuess?: number;
  mood?: string;
  /** Turn the report arrived. */
  lastHeard: number;
  reporterId?: string;
  /** What the band remembers of dealings with this clan; what the chief was told or did. */
  remembered?: { kind: ClanMemoryKind; turn: number }[];
}

/** One voice of the people. `trueMood` is hidden truth (-5..5); the UI never reads it. */
export interface VoiceMood {
  trueMood: number;
  believedMood: number;
}
export type VoiceState = Record<string, VoiceMood>;

/** What an advisor last said about a voice: shaded by their honesty and motive, never the truth. */
export interface VoiceClaim {
  advisorId: string;
  /** The turn the claim was made. */
  season: number;
  claimedMood: number;
}
export type VoiceClaims = Record<string, VoiceClaim>;

export type ClanSetting = 'random' | 1 | 2 | 3 | 4;

export interface ClanState {
  /** The new-game choice, stored so saves replay. */
  setting: ClanSetting;
  truth: Record<string, ClanTruth>;
  /**
   * The clan that carries the raids (`rivalStrength` is mirrored into its size). Absent when no
   * clan raids (#273); then `rivalStrength` is 0. At most one raider at a time.
   */
  rivalId?: string;
  believed: Record<string, ClanBelief | undefined>;
  /** Clan ids the band has met. */
  met: string[];
  /** Turn each clan's last parley opened, for the per-clan cooldown (#238). */
  parleyed?: Record<string, number>;
}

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
  /** Council seat held; absent for a plain council member (a joined clan's chief when all seats are full). */
  office?: Office;
  /** Hidden from the player. The UI shows `perceived` instead. */
  traits: Traits;
  motivator: Motivator;
  /** Hidden domain talents outside their primary office. */
  talents: Office[];
  /** Quirks coloring how they behave and react. */
  quirks: Quirk[];
  /** Memories of debts and grudges held by this character. */
  memories: Memory[];
  /** What the player believes about this character's traits and discovered talents. */
  perceived: Traits & { talents: Office[]; quirks: Quirk[] };
  /**
   * Hidden leash, 0-100 (#392). Low = tight (waits for exact orders), high = loose (improvises).
   * Inferred from how the chief treats initiative; never shown or set by the player. Absent reads as 50.
   */
  rein?: number;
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
  /** The clan this character came from, if any (a joined clan's chief). A standing link to
   * their own people: they argue for the joined voice and for kin. Absent for home-grown
   * advisors. */
  clanId?: string;
  /** Current tasks held plus decaying recent burden. */
  load: number;
  /** 0-100 accumulated load fatigue. */
  fatigue: number;
  /** 0-100 hidden conscience strain from orders against their nature (#418). Absent = 0. */
  strain?: number;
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
  | { kind: 'faction'; id: string; name: string }
  | { kind: 'voice'; id: string; name: string };

export interface Candidate {
  id: string;
  name: string;
  office: Office;
  traits: Traits;
  motivator: Motivator;
  talents: Office[];
  quirks?: Quirk[];
  backer: CandidateBacker;
  /** 1-2 word impression descriptors concealing numeric traits. */
  impressions: string[];
  /** Joined clan loyalty link, carried through appointment. */
  clanId?: string;
  /** Pre-join clan memories carried into the seated character. */
  memories?: Memory[];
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

/** One thing the chief sees: true but rough (src/engine/observation.ts). */
export interface ObservedSight {
  /** Ordinal band index; higher is more. */
  band: number;
  /** Plain description of what is seen. */
  words: string;
  /** Representative count of tents / spears / baskets / figures to draw; a function of band only. */
  draw: number;
}

export type BuildStage = 'begun' | 'rising' | 'nearly-done';

export interface ObservedBuild {
  kind: BuildKind;
  stage: BuildStage;
}

/** Rough sight of the settlement's land, herds, stores, and buildings (#403, #550). */
export interface ObservedSettlement {
  fields: ObservedSight;
  /** Near-edge fields visible from the settlement; far fields remain reported only (#550). */
  nearFields: ObservedSight;
  herds: ObservedSight;
  stores: ObservedSight;
  /** Buildings currently under construction in the settlement (#550). */
  builds: ObservedBuild[];
  /** Completed lasting buildings standing in the settlement (#550). */
  completed: BuildKind[];
}

/** The chief's own sight of the camp (or the band on the road). Knowledge is not visible. */
export interface Observed {
  population: ObservedSight;
  warriors: ObservedSight;
  food: ObservedSight;
  cohesion: ObservedSight;
  /** Parties the chief saw leave and has not seen return (#295). Never where they truly are. */
  away: AwayParty[];
  /** Present only when settled in the chiefdom era (#403). */
  settlement?: ObservedSettlement;
}

/** A party the chief watched leave: figures led by an advisor. No count; no truth about outcome. */
export interface AwayParty {
  kind: 'hunt' | 'scout' | 'war' | 'other';
  leaderId: string;
  /** Where the order said they were going, when it named a place. */
  toPlaceId?: string;
}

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
  /** A clan memory with this weight (negative: less lands); moves the clan's true feeling. */
  clan?: { kind: ClanMemoryKind; weight: number };
  /** A memory added to the briefing's presenter when this effect applies. */
  presenterMemory?: { kind: MemoryKind; weight: number };
  /** A line appended to the delegate's outcome report when this effect plays out. */
  reportLine?: string;
}

/** One advisor's unasked comment on a briefing, recommending an option (or arguing against one). */
export interface Opinion {
  advisorId: string;
  optionId: string;
  /** How the advisor came to speak: honest counsel, personal agenda, or rival undercut. */
  kind?: 'honest' | 'agenda' | 'undercut';
  text: string;
}

export interface Pending {
  briefingId: string;
  /** Instance id unique per game, so the same briefing can recur. */
  instanceId: string;
  turn: number;
  options?: OptionDef[];
  candidates?: Candidate[];
  office?: Office;
  /** Seed plus factors this matter was composed from. Absent on hazard and appointment matters. */
  composed?: ComposedMatter;
  /** Model-written scene text, set only through the `setMatterText` action. */
  composedText?: { title: string; opening: string; situation: string };
  /** Second opinions from other advisors, fixed when the matter is drawn. Absent on old saves. */
  opinions?: Opinion[];
  /** The clan a clan seed was bound to when it was drawn (#236). */
  clanId?: string;
  /** The open thread this matter is, when its clock filled (#178). Briefing id is 'thread'. */
  threadId?: string;
  /** Model-written text for a thread matter (#179). */
  threadText?: { presenterId?: string; situation: string; ways: string[] };
  /** True when the thread broke into the season's talk early, as an interruption (#172). */
  interrupted?: boolean;
  /** A successful coup the chief must answer (#259). Briefing id is `coup-crisis`. True state, never shown. */
  crisis?: CoupCrisis;
  /** The chief is dead; the band acclaims a successor (#395). True state, never shown. */
  succession?: SuccessionMatter;
  /** A face-to-face meet with a clan's chief (#238). Briefing id is `parley-<clan>`. */
  parley?: { clanId: string; cause: ParleyCause; threadId?: string; emptyMeet?: boolean };
  /** A clan asking to join the band (#239). Briefing id is `clan-join-request`. */
  joinRequest?: { clanId: string };
  /** The council's debate and vote on settling down (#401). Briefing id is `settling-decision`. */
  settling?: SettlingMatter;
}

export type SettlingChoice = 'settle' | 'force' | 'drop';
export type SettlingSplitOutcome = 'none' | 'few' | 'faction' | 'bitter';

export interface SettlingStance {
  characterId: string;
  vote: 'for' | 'against';
  weight: number;
  reason: string;
}

export interface SettlingMatter {
  presenterId: string;
  stances: SettlingStance[];
  forWeight: number;
  againstWeight: number;
  passed: boolean;
}

export interface CoupCrisis {
  plotterId: string;
  /** Other advisors truly plotting with them. */
  plotIds: string[];
  /** Advisors truly at the chief's side (plotting 0, loyalty >= 50). */
  loyalIds: string[];
  /** A trusted advisor who turned: revealed in the log after the choice. */
  turnedId?: string;
}

export type CrisisChoice = 'fight' | 'bargain' | 'flee';

/** How a chief's reign ended. The knife stays the coup's. */
export type DeathCause = 'age' | 'illness' | 'wounds';

/** The chief's age and hidden health. Truth: the player never sees `health` exactly (#395). */
export interface ChiefState {
  age: number;
  /** 0-100 truth. */
  health: number;
  reignStart: number;
  /** Turn of the last set-piece wound, if any. */
  injuredAt?: number;
}

export interface Reign {
  name: string;
  from: number;
  to?: number;
  cause?: DeathCause;
}

/** The chief has died and the band must acclaim a successor (#395). Briefing id is `succession`. */
export interface SuccessionMatter {
  deadName: string;
  cause: DeathCause;
  candidates: { name: string; backerId?: string }[];
}

export type ParleyCause = 'thread' | 'asked' | 'ordered';

/** An interruption planned for this season: a thread that will break into the talk (#172). */
export interface Interruption {
  turn: number;
  threadId: string;
  /** The event line, as everyone at the fire sees it. */
  text: string;
}

export interface ComposedMatter {
  seedId: string;
  factors: { id: string; subjectId?: string; threadId?: string; clanId?: string }[];
  /** How this seed was last settled, when it comes back. `how` is an option id or 'own-way'. */
  lastSettled?: { turn: number; how: string; by: string };
}

export interface Order {
  instanceId: string;
  optionId: string;
  /** Character chosen to carry it out. */
  delegateId: string;
  /** Optional purpose the chief gave for this order (#417). */
  intent?: IntentId;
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
  /** A speaker's report on a clan that differed from the truth (shown on the game-over screen). */
  clanReport?: ClanReport;
  /** The clan a clan seed was about (#236). */
  clanId?: string;
  /** Own-way settlements: the listed option the words amounted to (#236). */
  nearestOptionId?: string;
  /** Set once this settlement has been given a thread by `openClanThreads`. */
  threadOpened?: boolean;
  /** Purpose the chief gave for this order, if any (#417). */
  intent?: IntentId;
  /** True when a competent, loose-reined advisor saved a failure via disciplined initiative (#417). */
  adaptedToIntent?: true;
}

/** What a clan was reported to be, and what it truly was. */
export interface ClanReportFacts {
  mood: string;
  size: number;
  placeId: string;
}

export interface ClanReport {
  clanId: string;
  truth: ClanReportFacts;
  told: ClanReportFacts;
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
  | 'threat'
  | 'inspection';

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
  /** Set on the report of a free-form order judged outside the engine (D-046). */
  judged?: true;
  /** Set when that judged order settled a whole matter in the chief's own way. */
  matter?: true;
  /** On a judged report: why the judge set the fortune roll aside, when it did (audit only). */
  bent?: string;
  /** The venture a judged report belongs to (#155). */
  venture?: string;
  /** Standing order report flag. */
  standing?: boolean;
  /** Set on the result of a trading meet, so the season summary lists it. */
  trade?: true;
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
  /** Turn the band physically stood here (truth revealed on arrival). Absent for reported-only places. */
  seenTurn?: number;
}

export interface WorldState {
  here: string;
  travel?: TravelState;
  places: Record<string, PlaceTruth>;
  believed: Record<string, PlaceBelief | undefined>;
  /** Place ids the band has visited, in visit order, most-recent last (capped). Absent on old saves. */
  trail?: string[];
  /** Place ids seized as hunting grounds in war (#393). Absent on old saves. */
  huntingGrounds?: string[];
}

export type TemperPhase = 'building' | 'peak' | 'respite';
export type Temperament = 'gentle' | 'steady' | 'relentless' | 'chaos';

export interface TemperState {
  tension: number;
  phase: TemperPhase;
  since: number;
  temperament: Temperament;
  chosen: boolean;
}

export interface GameState {
  version: 3;
  seed: number;
  gameId: number;
  /** Serialized pure-rand xoroshiro128plus state. */
  rng: number[];
  turn: number;
  era: Era;
  /** Where and when the band settled; absent in the tribal era (#399). */
  settlement?: Settlement;
  /** First political system chosen on settling; absent in tribal and old saves (#402). */
  polity?: Polity;
  /** Heir and rival claimant tracking under hereditary chiefdom (#402). */
  hereditary?: HereditaryState;
  tribeName: string;
  leaderName: string;
  /** The chief's age and hidden health. Absent only in saves older than #395 before migration. */
  chief?: ChiefState;
  /** Every reign so far, oldest first. */
  reigns?: Reign[];
  /** Ground truth. */
  resources: Resources;
  /** What the player has been told. Synced to truth by the yearly census. */
  believed: Resources;
  /** Known world geography: true places and reported beliefs. */
  world: WorldState;
  /** Neighbouring clans. UI reads only `believed` and `met`. */
  clans: ClanState;
  /** How the neighbours judge the band (#236). Hidden until game over. */
  neighbourDoctrine?: NeighbourDoctrine;
  /** Elders, young hunters, mothers (#233). Old saves get all-zero voices on load. */
  voices: VoiceState;
  /** Latest advisor claim per voice (#246). Old saves load with none. */
  claims: VoiceClaims;
  rivalStrength: number;
  characters: Character[];
  techs: string[];
  /** Hidden council-wide habit counters formed by how the chief leads (#413). Never shown directly. */
  habits?: CouncilHabits;
  /** Hidden pacing state for the temper of fortune (#412). Absent on old saves: reads as steady. */
  temper?: TemperState;
  /** Hidden organic-growth practice (D-020). Absent in old saves: treated as all zero. */
  practice?: Partial<Record<PracticeKey, number>>;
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
   * plans), carried into later talk and judgement so the world remembers. Absent until the first
   * record. Data only; the engine keeps it bounded and never reads meaning into it.
   */
  chronicle?: ChronicleEntry[];
  /**
   * Compressed memory of past talks, one entry per advisor per season (plus one rolled-up history
   * entry per advisor). Excluded from `hashState`; written only by the season-end compression step
   * in the talk layer (src/engine/memory.ts), never by `reduce`.
   */
  talkMemory?: TalkSeasonSummary[];
  /** Undertakings the chief invented in their own words, judged season by season (#155). */
  ventures?: Venture[];
  /** Open leads with clocks; a full clock comes back as a matter (#178). */
  threads?: Thread[];
  /** This season's interruption, waiting to break in (#172). */
  interruption?: Interruption;
  /** The season the last interruption broke in. */
  lastInterruption?: number;
  /** Active multi-step set piece (such as the Great Hunt), if one is currently in progress. */
  setPiece?: ActiveSetPiece;
  /** Turn each target was last inspected by the chief. Absent on old saves. */
  inspectedAt?: Partial<Record<InspectTarget, number>>;
  /** The hunters the chief saw ride out this season; they come home when it turns (#295). */
  huntParty?: { leaderId: string; turn: number };
  /** Turn of the most recent war expedition (#393). */
  war?: {
    clanId: string;
    objective: WarObjective;
    commanderId: string | 'chief';
    turn: number;
    deviations: number;
    /** What the war party actually did at each posture call, seen by the chief on its return (#394). */
    executed?: WarPosture[];
  };
  /** Adopted customs (#416, #431). Absent until the first custom is adopted. */
  customs?: string[];
  /** Turn of the most recent custom adoption (at most one per season). Absent until first adoption. */
  lastCustomTurn?: number;
  /** Earliest turn the settling decision can be raised again after being dropped (#401). */
  settlingCooldownUntil?: number;
  /** Active personal journey with a regent left behind (#551). Absent when at home. */
  journey?: JourneyState;
}

export type JourneyTarget = { kind: 'place'; placeId: string } | { kind: 'clan'; clanId: string };

export type ScribeBias = 'flattering' | 'alarmist' | 'loyal';

export interface ScribeReport {
  asOfTurn: number;
  bias: ScribeBias;
  observed: Observed;
  summary: string;
}

export interface JourneyState {
  target: JourneyTarget;
  regentId: string;
  startedTurn: number;
  beatsLeft: number;
  scribeReport: ScribeReport;
  regentActions: string[];
  revealedClan?: {
    clanId: string;
    name: string;
    size: number;
    mood: string;
    placeId: string;
  };
}

export type WarObjective = 'raid' | 'grounds' | 'break';
export type WarPosture = 'hold' | 'feint' | 'strike';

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
  /** How a trading meet ended. */
  trade?: 'accepted' | 'walked' | 'lapsed';
}

/** A trading meet's table: what the chief offered and what the clan said back. Never the clan's truth. */
export interface Negotiation {
  offerId: string;
  /** Who stood beside the chief to read the clan, if anyone. */
  speakerId?: string;
  give: { resource: 'food' | 'knowledge'; amount: number };
  /** The reader's account of what the clan wants (honest or not). */
  reading: string;
  /** The huntmaster's word on the price of goods offered. */
  priceNote?: string;
  /** Pushes made (max 2); a push may sour the clan instead of raising the counter. */
  pushes: number;
  /** Pushes that actually raised the counter. */
  raised: number;
  /** The last push soured the clan. */
  stiffened?: boolean;
}

export interface ActiveSetPiece {
  defId: string;
  stepIndex: number;
  choices: Record<number, SetPieceChoice>;
  resolution?: SetPieceResolution;
  /** The clan across the table, for a trading meet. */
  clanId?: string;
  negotiation?: Negotiation;
}

export type InspectTarget = 'stores' | 'warriors' | 'people' | 'sick';

export type Treatment = 'praise' | 'reward' | 'rebuke' | 'banish';

export interface DossierEntry {
  turn: number;
  text: string;
  kind?: LogKind;
}

export interface CouncilHabits {
  heeded: number;
  overruled: number;
  messengersPunished: number;
  initiativePraised: number;
}

export interface AdvisorDossier {
  reports: DossierEntry[];
  exposures: DossierEntry[];
  treatments: DossierEntry[];
  whispers: DossierEntry[];
  memories?: Memory[];
  /** Non-verbal demeanor clue when council candor is noticeably high or low (#413). */
  demeanor?: string;
  /** Non-verbal strain clue when advisor strain >= 30 (#418), in words only. */
  demeanour?: string;
}

export interface ChronicleEntry {
  turn: number;
  text: string;
  /** Characters the fact concerns. */
  about?: string[];
}

export interface TalkSeasonSummary {
  advisorId: string;
  /** Season of the talk; for a history entry, the newest season it covers. */
  turn: number;
  text: string;
  /** 'history' is the rolled-up paragraph of everything older than the detailed seasons. */
  kind?: 'season' | 'history';
}

export type Action =
  | { type: 'order'; order: Order }
  | { type: 'cancelOrder'; instanceId: string }
  /** Records a short fact in the chronicle. */
  | { type: 'record'; text: string; about?: string[] }
  /** Starts, or drops, a venture the chief invented in talk (#155). */
  | { type: 'startVenture'; title: string; goal: string; holderId: string }
  | { type: 'dropVenture'; id: string }
  /** Open threads with clocks (#178). */
  | {
      type: 'openThread';
      title: string;
      stakes: string;
      size: number;
      about: string[];
      penalty?: JudgedEffects;
      clan?: string;
      /** The clan this lead is with; only a met clan is kept (#238). */
      clanId?: string;
    }
  /** Opens threads for clan seeds settled in an unresolved way. Player path only; bots never send it. */
  | { type: 'openClanThreads' }
  /** Offline way to settle a returned clan thread: send food and word. Costs food. */
  | { type: 'settleClanThread'; id: string }
  | { type: 'meetClan'; clanId: string }
  | { type: 'wageWar'; clanId: string; objective: WarObjective; commanderId: string | 'chief' }
  | { type: 'tickThread'; id: string; by: number }
  | { type: 'endThread'; id: string; outcome: ThreadEnd }
  /** The season's planned interruption breaks into the talk (#172). */
  | { type: 'interrupt' }
  /** Model-written text for a thread come back as a matter (#179). */
  | {
      type: 'setThreadText';
      instanceId: string;
      presenterId?: string;
      situation: string;
      ways: string[];
    }
  | { type: 'treat'; characterId: string; treatment: Treatment }
  /** Go and look at one thing near at hand: costs 1 attention, learns its exact truth (#292). */
  | { type: 'inspect'; target: InspectTarget }
  | { type: 'endSeason' }
  | { type: 'answerCrisis'; instanceId: string; choice: CrisisChoice }
  /** The old chief's household speaks for candidate `speakFor`, or stands aside (null). */
  | { type: 'answerSuccession'; instanceId: string; speakFor: number | null }
  | { type: 'answerSettling'; instanceId: string; choice: SettlingChoice; polity?: Polity }
  | { type: 'sowFields'; amount: number; delegateId?: string }
  | { type: 'orderBuild'; kind: BuildKind; delegateId: string }
  | { type: 'abandonSettlement' }
  | { type: 'startJourney'; target: JourneyTarget; regentId: string }
  | { type: 'returnHome' }
  | { type: 'setMatterText'; instanceId: string; title: string; opening: string; situation: string }
  | { type: 'acknowledgeTriumph' }
  | { type: 'appoint'; instanceId: string; candidateId: string }
  | { type: 'issueStanding'; directiveId: string; holderId: string; target?: string }
  | { type: 'revokeStanding'; id: string }
  | { type: 'adoptCustom'; id: string }
  | { type: 'revokeCustom'; id: string }
  | { type: 'setPieceChoice'; stepIndex: number; optionId: string; roleCharacterId?: string }
  | JudgedAction;

export type ThreadStatus = 'open' | 'fired' | 'resolved' | 'faded';
export type ThreadEnd = 'resolved' | 'faded' | { escalate: { stakes: string; size: number } };

/**
 * A lead the chief opened that will come back (#178): a spy sent, a feast promised, a watch set.
 * Its clock fills season by season; when full it returns as a matter. Ignoring that matter costs
 * the stored `penalty`. The chief sees only how close it is, in words, never the numbers.
 */
export interface Thread {
  id: string;
  title: string;
  stakes: string;
  about: string[];
  /** The clan this thread is about (#236). A clan id, never in `about`. */
  clan?: string;
  opened: number;
  clock: { filled: number; size: number };
  status: ThreadStatus;
  penalty: JudgedEffects;
  escalations: number;
  /** The met clan this lead is with; when it fires, the come-back is a parley (#238). */
  clanId?: string;
  /** Season its come-back matter was answered or ignored. It may still escalate just after. */
  ended?: number;
}

export type VentureStatus = 'active' | 'done' | 'failed' | 'dropped';

/**
 * An undertaking no content offered ("find the people across the river"), carried by one
 * advisor across seasons until it is done, fails, or is dropped (#155).
 */
export interface Venture {
  id: string;
  title: string;
  goal: string;
  holderId: string;
  since: number;
  /** 0-100; 100 means done. Truth: the chief never sees this number. */
  progress: number;
  status: VentureStatus;
  /** Season the status last changed. */
  ended?: number;
}

/** Effects a judge may set on a free-form order. The engine caps every number. */
export interface JudgedEffects {
  resources?: ResourceDelta;
  rivalStrength?: number;
  delegate?: { power?: number; loyalty?: number; favor?: number };
}

/**
 * The outcome of a free-form order, decided outside the engine (by a language model, D-046) and
 * applied within hard limits. `trueEffects` change the world; `reportedEffects` change what the
 * chief believes; `report` is what the advisor says.
 */
export interface JudgedAction {
  type: 'judged';
  characterId: string;
  /** A pending matter this order settles in the chief's own way, in place of its options. */
  matterId?: string;
  /** A venture this verdict is one season's step of (#155). */
  ventureId?: string;
  /** Venture only: change in progress (capped at VENTURE_STEP each way). */
  progress?: number;
  /** Venture only: the judge says it is finished one way or the other. */
  ventureEnd?: 'done' | 'failed';
  /** A spoken order to scout this place (#166): unless it failed, it reaches the chief's map. */
  scoutPlaceId?: string;
  order: string;
  outcome: Outcome;
  trueEffects: JudgedEffects;
  reportedEffects: JudgedEffects;
  report: string;
  /** Why the judge set the fortune roll aside, when it did. Kept for audit; never shown in play. */
  bent?: string;
  /**
   * Own-words settlement of a clan matter (not a parley): the listed option the chief's words
   * amount to (#236). The engine applies that option's clan memory and unresolved tail.
   */
  nearestOptionId?: string;
  /** Parley only (#238): what the clan comes to remember. Applied to the parley's own clan. */
  clan?: { kind: ClanMemoryKind; weight: number };
  /** Parley only: a clan thread the meet ends, or one it opens (tagged to the parley's clan). */
  endThreadId?: string;
  /** Parley only (#262): the chief rose to leave without speaking with the other chief. */
  left?: boolean;
}
