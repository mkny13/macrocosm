import { z } from 'zod';

// Content is data, validated with zod. Designers (and agents) add briefings
// by editing src/content/*.ts; `tests/content.test.ts` validates everything.

const office = z.enum([
  'elder',
  'warleader',
  'huntmaster',
  'speaker',
  'steward',
  'priest',
  'envoy',
  'champion',
]);
export const quirkSchema = z.enum([
  'proud',
  'cautious',
  'pious',
  'greedy',
  'vengeful',
  'soft-hearted',
]);
export type Quirk = z.infer<typeof quirkSchema>;
const quirk = quirkSchema;

export const motivatorSchema = z.enum([
  'duty',
  'kin',
  'faith',
  'craft',
  'recognition',
  'glory',
  'wealth',
  'power',
  'tradition',
]);
export type Motivator = z.infer<typeof motivatorSchema>;
const motivator = motivatorSchema;

export const memoryKindSchema = z.enum([
  'rebuked',
  'praised',
  'rewarded',
  'passed_over',
  'credit_taken',
  'betrayed',
  'promised',
]);
export type MemoryKind = z.infer<typeof memoryKindSchema>;
export const intentIdSchema = z.enum([
  'feed-band',
  'keep-peace',
  'show-strength',
  'learn-more',
  'keep-old-ways',
  'protect-people',
]);
export type IntentId = z.infer<typeof intentIdSchema>;

const resourceKey = z.enum(['food', 'population', 'warriors', 'cohesion', 'knowledge']);
const pct = z.number().int().min(0).max(100);

/** How a met clan can fit a matter, read only from what the chief believes and remembers. */
export const CLAN_FITS = ['near', 'angry', 'warm', 'owes', 'you-owe', 'hungry', 'kin'] as const;
export const clanFitSchema = z.enum(CLAN_FITS);
export type ClanFit = z.infer<typeof clanFitSchema>;

export const effectsSchema = z
  .object({
    resources: z.partialRecord(resourceKey, z.number().int()).optional(),
    rivalStrength: z.number().int().optional(),
    flags: z.array(z.string().min(1)).optional(),
    techs: z.array(z.string().min(1)).optional(),
    delegate: z
      .object({
        power: z.number().int().optional(),
        loyalty: z.number().int().optional(),
        favor: z.number().int().optional(),
        ambition: z.number().int().optional(),
      })
      .strict()
      .optional(),
    /** What the clan this matter concerns comes to remember (moves its true feeling). */
    clan: z
      .object({
        kind: z.enum(['gift', 'debt', 'insult', 'raid', 'marriage', 'join', 'refusal']),
        weight: z.number().int(),
      })
      .strict()
      .optional(),
    /** Memory added to the briefing's presenter (e.g. burying a discovery pitch). */
    presenterMemory: z
      .object({
        kind: memoryKindSchema,
        weight: z.number().int(),
      })
      .strict()
      .optional(),
    /** A line appended to the delegate's outcome report when this effect plays out (e.g. a one-shot moment such as a final Gathering). */
    reportLine: z.string().min(1).optional(),
  })
  .strict();

export const conditionSchema = z
  .object({
    minTurn: z.number().int().optional(),
    maxTurn: z.number().int().optional(),
    seasons: z.array(z.number().int().min(0).max(3)).optional(),
    requiresFlags: z.array(z.string()).optional(),
    forbidsFlags: z.array(z.string()).optional(),
    requiresTechs: z.array(z.string()).optional(),
    forbidsTechs: z.array(z.string()).optional(),
    below: z.partialRecord(resourceKey, z.number().int()).optional(),
    above: z.partialRecord(resourceKey, z.number().int()).optional(),
    rivalAbove: z.number().int().optional(),
    /** Matches only while a clan is (true) or is not (false) raiding the band (#273). */
    hasRaider: z.boolean().optional(),
    /** Matches only while travelling a route whose hazards include this one. */
    hazard: z.string().min(1).optional(),
    /** Matches only once the band has met this clan. */
    clanMet: z.string().min(1).optional(),
    /** Matches only when at least this many met clans are warm, kin, or joined (#240). */
    minGatheringGuests: z.number().int().min(1).optional(),
  })
  .strict();

export const optionSchema = z
  .object({
    id: z.string().min(1),
    /** The order as the player gives it. */
    label: z.string().min(1),
    /** How easy the order is to understand correctly (0-100). */
    clarity: pct,
    /** How hard it is to carry out well (0-100). */
    difficulty: pct,
    /** Offices allowed to carry it out. First is the natural choice. */
    delegates: z.array(office).min(1),
    /** Motivators that will be tempted to bend this order to their own ends. */
    tempts: z.array(motivator).default([]),
    /** Motivators offended by carrying out this order (#418). */
    offends: z.array(motivator).default([]),
    /** Purposes this option serves when the chief gives an intent (#417). */
    serves: z.array(intentIdSchema).optional(),
    /** Optional condition for when this option is offered (#388). */
    when: conditionSchema.optional(),
    success: effectsSchema,
    partial: effectsSchema,
    failure: effectsSchema,
    /** Extra effects when the delegate diverts the order for their agenda. */
    divert: effectsSchema.optional(),
    /** Short past-tense phrase used in reports, e.g. "led the hunt north". */
    done: z.string().min(1),
    /**
     * Settling the matter this way leaves it unresolved with the clan (a refused marriage, an
     * unanswered insult, an unpaid debt): `openClanThreads` opens a thread. `{clan}` is the name.
     */
    opens: z
      .object({
        title: z.string().min(1),
        stakes: z.string().min(1),
        size: z.number().int().min(4).max(6),
      })
      .strict()
      .optional(),
  })
  .strict();

export const briefingSchema = z
  .object({
    id: z.string().min(1),
    era: z.enum(['tribal', 'chiefdom']),
    title: z.string().min(1),
    presenter: office,
    weight: z.number().int().min(1),
    /** Optional pacing tone for the temper of fortune (#412, #423). */
    tone: z.enum(['trial', 'respite']).optional(),
    once: z.boolean().default(false),
    when: conditionSchema.default({}),
    /** Template: {presenter} {tribe} {leader} {rival} are substituted. */
    body: z.string().min(1),
    options: z.array(optionSchema).min(2),
    routeOptions: z.boolean().default(false),
    scoutOptions: z.boolean().default(false),
    appointment: z.boolean().default(false),
    /** The clan this matter is about; its options' `clan` effects land on that clan. */
    clanId: z.string().min(1).optional(),
    /**
     * Offered only while some met clan fits; the draw binds one (`Pending.clanId`). `{clan}` in
     * the text and labels is that clan's name.
     */
    clanFit: clanFitSchema.optional(),
    /** A face-to-face meet with that clan's chief (#238). Never drawn at random. */
    parley: z.boolean().optional(),
    /** A coup the chief must answer (#259). Opened by the engine, never drawn at random. */
    crisis: z.boolean().optional(),
    /** A clan asks to join the band (#239). Opened by the engine at season end, never drawn at random. */
    joinRequest: z.boolean().optional(),
    /** A discovery or custom pitch (#381, #432): offered only while the tech/custom is available. */
    pitch: z
      .object({
        tech: z.string().min(1).optional(),
        custom: z.string().min(1).optional(),
      })
      .strict()
      .refine(
        (p) => (p.tech !== undefined) !== (p.custom !== undefined),
        'pitch must specify exactly one of tech or custom',
      )
      .optional(),
  })
  .strict();

/** An interruption line (#172): one sentence that names the thread breaking in. */
export const interruptionLineSchema = z
  .string()
  .min(20)
  .max(200)
  .refine((s) => s.split('{thread}').length === 2, 'names {thread} exactly once');

export const factorSchema = z
  .object({
    id: z.string().min(1),
    family: z.enum(['place', 'band', 'people', 'outsiders', 'neighbours', 'history']),
    /** One plain line: the offline fallback and the input to the model-written scene. */
    text: z.string().min(1),
    when: conditionSchema.default({}),
    weight: z.number().int().min(1),
    /** Binds a living advisor to the factor (grudge, debt, strain, plot, rival). */
    subject: z.enum(['grudge', 'debt', 'fatigued', 'plotting', 'rival']).optional(),
    /** Binds a met clan that fits (believed place, believed mood, remembered gifts and debts). */
    clan: clanFitSchema.optional(),
    /** Percent multiplier on the executed option's numeric effects. 100 = unchanged. */
    scalePct: z.number().int().min(80).max(125).optional(),
    /** If set, pairs only with these seed (briefing) ids. */
    seeds: z.array(z.string().min(1)).optional(),
    /**
     * Thread factors (#184): eligible only while an open thread is this close to coming back.
     * The factor binds that thread; `{thread}` in its text is the thread's title.
     */
    requiresOpenThread: z.enum(['stirring', 'close']).optional(),
  })
  .strict();
export type FactorDef = z.infer<typeof factorSchema>;
export type FactorInput = z.input<typeof factorSchema>;

export const techSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    era: z.enum(['tribal', 'chiefdom']),
    description: z.string().min(1),
    requires: z.array(z.string()).default([]),
  })
  .strict();

export const PRACTICE_KEYS = ['hunting', 'war', 'lore', 'talk', 'river'] as const;
export const practiceKeySchema = z.enum(PRACTICE_KEYS);

/** Organic growth rule (D-020): practice piles up; past pitchBoostAt pitches double, at discoverAt the tech arrives. */
export const growthRuleSchema = z
  .object({
    tech: z.string().min(1),
    practice: practiceKeySchema,
    pitchBoostAt: z.number().int().min(1),
    discoverAt: z.number().int().min(1),
    text: z.string().min(1),
  })
  .strict()
  .refine((r) => r.pitchBoostAt <= r.discoverAt, 'pitchBoostAt must not exceed discoverAt');
export type PracticeKey = z.infer<typeof practiceKeySchema>;
export type GrowthRuleDef = z.infer<typeof growthRuleSchema>;
export type GrowthRuleInput = z.input<typeof growthRuleSchema>;

export const placeKindSchema = z.enum([
  'valley',
  'river-ford',
  'hill-country',
  'spring',
  'coastal-plain',
  'forest-ridge',
  'steppe-edge',
  'lake-shore',
]);

export const placeTraitKey = z.enum(['game', 'water', 'shelter', 'danger']);
export type PlaceTraitKey = z.infer<typeof placeTraitKey>;

export const placeTraitsSchema = z
  .object({
    game: pct,
    water: pct,
    shelter: pct,
    danger: pct,
  })
  .strict();

export const traitDeltaSchema = z
  .object({
    game: z.number().int().optional(),
    water: z.number().int().optional(),
    shelter: z.number().int().optional(),
    danger: z.number().int().optional(),
  })
  .strict();

export const seasonalModifiersSchema = z.partialRecord(
  z.coerce.number().int().min(0).max(3),
  traitDeltaSchema,
);

export const placeDefSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    kind: placeKindSchema,
    description: z.string().min(1),
    traits: placeTraitsSchema,
    seasonalModifiers: seasonalModifiersSchema.optional(),
  })
  .strict();

const clanTemperament = z.enum(['proud', 'wary', 'generous', 'grasping', 'hot-headed']);
const clanNeed = z.enum(['game', 'water', 'marriages', 'allies']);

/** The pools a new game draws its neighbouring clans from. Names and chiefs must be unique. */
export const clanPoolsSchema = z
  .object({
    names: z.array(z.string().min(1)).min(10),
    chiefs: z.array(z.string().min(1)).min(12),
    temperaments: z.array(clanTemperament).min(1),
    motivators: z.array(motivator).min(1),
    needs: z.array(clanNeed).min(1),
    ranges: z.array(z.array(z.string().min(1)).min(3)).min(1),
  })
  .strict()
  .refine((p) => new Set(p.names).size === p.names.length, 'clan names must be unique')
  .refine((p) => new Set(p.chiefs).size === p.chiefs.length, 'chief names must be unique');

export const clanDefSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    chief: z.object({ name: z.string().min(1), motivator }).strict(),
    size: z.number().int().min(1).max(100),
    needs: z.array(clanNeed).min(1),
    range: z.array(z.string().min(1)).min(3),
    feeling: z.number().int().min(-100).max(100),
    temperament: clanTemperament,
  })
  .strict();

export const routeDefSchema = z
  .object({
    id: z.string().min(1),
    from: z.string().min(1),
    to: z.string().min(1),
    days: z.number().int().min(1),
    hazards: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const arrivalSchema = z
  .object({
    office: z.enum(['warleader', 'speaker']),
    era: z.enum(['tribal', 'chiefdom']).default('tribal'),
    title: z.string().min(1),
    when: conditionSchema.default({}),
    logText: z.string().min(1),
  })
  .strict();

export const environmentConditionSchema = z
  .object({
    seasons: z.array(z.number().int().min(0).max(3)).optional(),
    placeKinds: z.array(placeKindSchema).optional(),
    minPlaceTraits: z.partialRecord(placeTraitKey, z.number().int()).optional(),
    maxPlaceTraits: z.partialRecord(placeTraitKey, z.number().int()).optional(),
    requiresFlags: z.array(z.string()).optional(),
    forbidsFlags: z.array(z.string()).optional(),
    minResources: z.partialRecord(resourceKey, z.number().int()).optional(),
    maxResources: z.partialRecord(resourceKey, z.number().int()).optional(),
  })
  .strict();

export const environmentEffectsSchema = z
  .object({
    resources: z.partialRecord(resourceKey, z.number().int()).optional(),
    placeTraits: z.partialRecord(placeTraitKey, z.number().int()).optional(),
    flags: z.array(z.string().min(1)).optional(),
  })
  .strict();

export const environmentEventSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    weight: z.number().int().min(1),
    when: environmentConditionSchema.default({}),
    reporter: office.optional(),
    flavorText: z.string().min(1),
    effects: environmentEffectsSchema.default({}),
    followUpBriefingId: z.string().min(1).optional(),
  })
  .strict();

export const standingDirectiveSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    description: z.string().min(1),
    offices: z.array(office).min(1),
    difficulty: pct,
    loadCost: z.number().int().min(1),
    target: z.enum(['character', 'clan']).optional(),
    success: effectsSchema,
    partial: effectsSchema,
    failure: effectsSchema,
    boostsBriefings: z
      .object({
        ids: z.array(z.string().min(1)).min(1),
        bonus: z.number().int(),
      })
      .strict()
      .optional(),
    revealTargetTrait: z.enum(['loyalty', 'honesty', 'ambition', 'competence']).optional(),
    reportText: z
      .object({
        success: z.string().min(1),
        partial: z.string().min(1),
        failure: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export const introSlideBeatSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    body: z.string().min(1),
    /** Shown instead of title/body when no clan raids at the start (#273). */
    calm: z
      .object({ title: z.string().min(1), body: z.string().min(1) })
      .strict()
      .optional(),
  })
  .strict();

export const advisorGreetingBeatSchema = z
  .object({
    office: office,
    dialogue: z.string().min(1),
  })
  .strict();

export const coachedStepBeatSchema = z
  .object({
    id: z.string().min(1),
    target: z.string().min(1),
    title: z.string().min(1),
    instruction: z.string().min(1),
  })
  .strict();

export const introContentSchema = z
  .object({
    slides: z.array(introSlideBeatSchema).min(3).max(5),
    advisorGreetings: z.array(advisorGreetingBeatSchema).min(2),
    coachedSteps: z.array(coachedStepBeatSchema).min(3),
    voiceIntro: z.string().min(1),
  })
  .strict();

export const introBeatSchema = z.union([
  introSlideBeatSchema,
  advisorGreetingBeatSchema,
  coachedStepBeatSchema,
  introContentSchema,
]);

export const setPieceOptionSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    clarity: pct,
    difficulty: pct,
    delegates: z.array(z.string()).default([]),
    riskyRole: z.boolean().optional(),
    success: effectsSchema.default({}),
    partial: effectsSchema.default({}),
    failure: effectsSchema.default({}),
    outcomeText: z.string().min(1).optional(),
    /** A trading-meet offer: what it costs, how much a clan values it, and the needs it answers. */
    trade: z
      .object({
        kind: z.enum(['goods', 'rite', 'promise']),
        cost: z.number().int().min(0).default(0),
        value: z.number().int().min(1),
        fits: z.array(z.enum(['game', 'water', 'marriages', 'allies'])).min(1),
      })
      .strict()
      .optional(),
  })
  .strict();

export const setPieceStepSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    prompt: z.string().min(1),
    options: z.array(setPieceOptionSchema).default([]),
    /** `negotiation` steps are shaped by the clan across the table (docs/decisions trading-meet). */
    kind: z.enum(['standard', 'negotiation']).optional(),
  })
  .strict();

export const setPieceDefSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    era: z.enum(['tribal', 'chiefdom']),
    when: conditionSchema.default({}),
    steps: z.array(setPieceStepSchema).min(1),
    /** A meet with a met clan: starts when one is near, tolerable, and not seen for `cooldown` seasons. */
    clanMeet: z
      .object({ cooldown: z.number().int().min(1), minFeeling: z.number().int() })
      .strict()
      .optional(),
    /** Opened only by a player action (such as wageWar), never auto-triggered by season. */
    actionOnly: z.boolean().optional(),
    resolutionSummary: z.string().optional(),
  })
  .strict();

export type BriefingDef = z.infer<typeof briefingSchema>;
export type OptionDef = z.infer<typeof optionSchema>;
export type TechDef = z.infer<typeof techSchema>;
export type PlaceKind = z.infer<typeof placeKindSchema>;
export type PlaceTraits = z.infer<typeof placeTraitsSchema>;
export type TraitDelta = z.infer<typeof traitDeltaSchema>;
export type SeasonalModifiers = z.infer<typeof seasonalModifiersSchema>;
export type PlaceDef = z.infer<typeof placeDefSchema>;
export const voiceDefSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    likes: z.array(z.enum(['marriage', 'feud', 'gift', 'raid', 'hunt', 'tradition'])),
    dislikes: z.array(z.enum(['marriage', 'feud', 'gift', 'raid', 'hunt', 'tradition'])),
  })
  .strict()
  .refine(
    (v) => !v.likes.some((t) => v.dislikes.includes(t)),
    'a tag cannot be liked and disliked',
  );
export type VoiceDef = z.infer<typeof voiceDefSchema>;
export type ClanDef = z.infer<typeof clanDefSchema>;
export type ClanInput = z.input<typeof clanDefSchema>;
export type ClanPools = z.infer<typeof clanPoolsSchema>;
export type ClanPoolsInput = z.input<typeof clanPoolsSchema>;
export type RouteDef = z.infer<typeof routeDefSchema>;
export type BriefingInput = z.input<typeof briefingSchema>;
export type TechInput = z.input<typeof techSchema>;
export type PlaceInput = z.input<typeof placeDefSchema>;
export type RouteInput = z.input<typeof routeDefSchema>;
export type ConditionDef = z.infer<typeof conditionSchema>;
export type ArrivalDef = z.infer<typeof arrivalSchema>;
export type ConditionInput = z.input<typeof conditionSchema>;
export type ArrivalInput = z.input<typeof arrivalSchema>;
export type EnvironmentConditionDef = z.infer<typeof environmentConditionSchema>;
export type EnvironmentEffectsDef = z.infer<typeof environmentEffectsSchema>;
export type EnvironmentEventDef = z.infer<typeof environmentEventSchema>;
export type EnvironmentEventInput = z.input<typeof environmentEventSchema>;
export type StandingDirectiveDef = z.infer<typeof standingDirectiveSchema>;
export type StandingDirectiveInput = z.input<typeof standingDirectiveSchema>;
export type IntroSlideBeat = z.infer<typeof introSlideBeatSchema>;
export type AdvisorGreetingBeat = z.infer<typeof advisorGreetingBeatSchema>;
export type CoachedStepBeat = z.infer<typeof coachedStepBeatSchema>;
export type IntroContentDef = z.infer<typeof introContentSchema>;
export type IntroBeatDef = z.infer<typeof introBeatSchema>;
export type SetPieceOptionDef = z.infer<typeof setPieceOptionSchema>;
export type SetPieceStepDef = z.infer<typeof setPieceStepSchema>;
export type SetPieceDef = z.infer<typeof setPieceDefSchema>;
export type SetPieceOptionInput = z.input<typeof setPieceOptionSchema>;
export type SetPieceStepInput = z.input<typeof setPieceStepSchema>;
export type SetPieceInput = z.input<typeof setPieceDefSchema>;

// Going to look (docs/decisions/2026-12-01-eyes-and-growth.md): what each inspection targets,
// whose office answers for it, and how people take being looked at.
export const inspectionSchema = z.object({
  target: z.enum(['stores', 'warriors', 'people', 'sick']),
  /** The quantity set to truth in `believed`. */
  resource: z.enum(['food', 'warriors', 'population']),
  office,
  /** Used when nobody holds `office`. */
  fallbackOffice: office.optional(),
  label: z.string().min(1),
  /** {truth} and {told} are filled in; `matchText` is used when they agree. */
  differText: z.string().min(1),
  matchText: z.string().min(1),
  lift: z.object({ cohesion: z.number().int(), favor: z.number().int() }),
  sting: z.object({ favor: z.number().int(), favorHonest: z.number().int() }),
});
export const inspectionRulesSchema = z.object({
  /** A second look of the same thing within this many seasons stings instead of lifting. */
  windowSeasons: z.number().int().min(1),
  /** True honesty at or above this counts as "honest": they feel distrusted. */
  honestAt: pct,
  /** Chance a guilty advisor is caught; otherwise they cover up. */
  catchPct: pct,
  /** On a cover-up, this share of the gap between belief and truth stays. */
  coverUpKeepPct: pct,
  /** Perceived honesty lost when caught lying. */
  caughtHonestyHit: z.number().int(),
  /** Perceived loyalty lost when caught diverting. */
  caughtLoyaltyHit: z.number().int(),
});
export type InspectionDef = z.infer<typeof inspectionSchema>;
export type InspectionRules = z.infer<typeof inspectionRulesSchema>;
export type InspectionInput = z.input<typeof inspectionSchema>;

const memoryKindEnum = memoryKindSchema;

/** An advisor arc: a hidden motivator shift once remembered history and strain cross a bar. */
export const arcSchema = z
  .object({
    id: z.string().min(1),
    from: motivator,
    to: motivator,
    /** Memory kinds that count, and the combined weight they must reach. */
    memoryKinds: z.array(memoryKindEnum).min(1).optional(),
    minWeight: z.number().int().min(1).optional(),
    /** Burnout or accumulated strain (0-100) at or above this. */
    minFatigue: z.number().int().min(0).max(100).optional(),
    minFavor: z.number().int().min(-100).max(100).optional(),
    maxFavor: z.number().int().min(-100).max(100).optional(),
    /** Log line; `{name}`. Must not name the motive or show numbers. */
    hint: z
      .string()
      .min(1)
      .refine((h) => h.includes('{name}') && !/\d/.test(h)),
  })
  .refine((a) => a.from !== a.to, 'arc must change the motivator')
  .refine(
    (a) => (a.memoryKinds === undefined) === (a.minWeight === undefined),
    'memoryKinds and minWeight go together',
  )
  .refine(
    (a) => a.memoryKinds !== undefined || a.minFatigue !== undefined,
    'arc needs a memory or strain condition',
  );
export type ArcDef = z.infer<typeof arcSchema>;
export type ArcInput = z.input<typeof arcSchema>;

export const habitCluesSchema = z
  .object({
    demeanour: z.object({
      low: z.array(z.string().min(1)).min(1),
      high: z.array(z.string().min(1)).min(1),
    }),
    fire: z.object({
      overruled: z.array(z.string().min(1)).min(1),
      messengersPunished: z.array(z.string().min(1)).min(1),
      heeded: z.array(z.string().min(1)).min(1),
      initiativePraised: z.array(z.string().min(1)).min(1),
    }),
    brief: z.object({
      overruled: z.string().min(1),
      messengersPunished: z.string().min(1),
      heeded: z.string().min(1),
      initiativePraised: z.string().min(1),
    }),
  })
  .strict();
export type HabitCluesDef = z.infer<typeof habitCluesSchema>;

export const COUNSEL_PLACEHOLDERS = new Set(['label', 'labelLower', 'presenter']);

export const counselWhenSchema = z
  .object({
    office: office.optional(),
    motivator: motivator.optional(),
    quirks: z.array(quirk).min(1).optional(),
    season: z.number().int().min(0).max(3).optional(),
    hungry: z.boolean().optional(),
    hostileClan: z.boolean().optional(),
    rivalPresenter: z.boolean().optional(),
  })
  .strict();

export const counselLineSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(['honest', 'agenda', 'undercut']),
    text: z.string().min(1),
    when: counselWhenSchema.optional(),
  })
  .strict()
  .refine((l) => {
    for (const m of l.text.matchAll(/\{([^}]+)\}/g)) {
      if (!COUNSEL_PLACEHOLDERS.has(m[1] ?? '')) return false;
    }
    return true;
  }, 'counsel line uses an unknown placeholder (allowed: {label}, {labelLower}, {presenter})');

export type CounselWhenDef = z.infer<typeof counselWhenSchema>;
export type CounselLineDef = z.infer<typeof counselLineSchema>;
export type CounselLineInput = z.input<typeof counselLineSchema>;

export const customPathSchema = z.enum(['ancestors', 'hunt', 'hearth']);
export type CustomPath = z.infer<typeof customPathSchema>;

export const customSchema = z
  .object({
    id: z.string().min(1),
    path: customPathSchema,
    title: z.string().min(1),
    text: z.string().min(1),
    requires: z.string().min(1).optional(),
    minTurn: z.number().int().min(0).optional(),
    upkeep: z.partialRecord(resourceKey, z.number().int()),
    voices: z
      .object({
        elders: z.number().int().optional(),
        'young-hunters': z.number().int().optional(),
        mothers: z.number().int().optional(),
      })
      .strict(),
    approves: z.array(motivator),
    offends: z.array(motivator),
    revoke: z
      .object({
        cohesion: z.number().int().max(-1),
      })
      .strict(),
  })
  .strict();

export type CustomDef = z.infer<typeof customSchema>;
export type CustomInput = z.input<typeof customSchema>;

export const settlingConfigSchema = z
  .object({
    minPopulation: z.number().int().min(1),
    minTurn: z.number().int().min(0),
    minWater: z.number().int().min(0).max(100),
    minGame: z.number().int().min(0).max(100),
    minShelter: z.number().int().min(0).max(100),
    maxDanger: z.number().int().min(0).max(100),
    dropCooldown: z.number().int().min(1),
  })
  .strict();

export const settlingContentSchema = z
  .object({
    title: z.string().min(1),
    pitch: z.string().min(1),
    votePassed: z.string().min(1),
    voteFailed: z.string().min(1),
    forcedPrefix: z.string().min(1),
    dropped: z.string().min(1),
    stances: z
      .object({
        forByMotivator: z.record(motivator, z.string().min(1)),
        againstByMotivator: z.record(motivator, z.string().min(1)),
        loyaltyFor: z.string().min(1),
        grudgeAgainst: z.string().min(1),
      })
      .strict(),
    outcomes: z
      .object({
        none: z.string().min(1),
        few: z.string().min(1),
        faction: z.string().min(1),
        bitter: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type SettlingConfig = z.infer<typeof settlingConfigSchema>;
export type SettlingContent = z.infer<typeof settlingContentSchema>;

export const buildKindSchema = z.enum(['granary', 'shrine', 'wall']);

export const buildDefSchema = z
  .object({
    kind: buildKindSchema,
    name: z.string().min(1),
    description: z.string().min(1),
    beats: z.number().int().min(1),
    labourRequired: z.number().int().min(1),
    foodCost: z.number().int().min(0),
    upkeepFood: z.number().int().min(0),
    storageBonus: z.number().int().min(0).default(0),
    defenseBonus: z.number().int().min(0).default(0),
    cohesionPerBeat: z.number().int().default(0),
    knowledgePerBeat: z.number().int().default(0),
    raidChanceBonus: z.number().int().min(0).default(0),
  })
  .strict();

export type BuildDef = z.infer<typeof buildDefSchema>;

export const settlementDangerSchema = z
  .object({
    id: z.enum(['crowding-sickness', 'land-water-quarrels', 'bad-harvest', 'raiders-know-home']),
    title: z.string().min(1),
    narrative: z.string().min(1),
    weight: z.number().int().min(1),
    minPopulation: z.number().int().min(0).optional(),
    harvestOnly: z.boolean().optional(),
    requiresRaider: z.boolean().optional(),
    effects: z
      .object({
        population: z.number().int().optional(),
        cohesion: z.number().int().optional(),
        food: z.number().int().optional(),
        fields: z.number().int().optional(),
        herds: z.number().int().optional(),
        stores: z.number().int().optional(),
        rivalStrength: z.number().int().optional(),
        badHarvest: z.boolean().optional(),
        voiceMood: z.number().int().optional(),
      })
      .strict(),
  })
  .strict();

export type SettlementDangerDef = z.infer<typeof settlementDangerSchema>;

export const settlementEconomyConfigSchema = z
  .object({
    initialFields: z.number().int().min(1),
    initialHerds: z.number().int().min(0),
    initialStores: z.number().int().min(0),
    settledRaidChanceBonus: z.number().int().min(0),
    dangerChancePerBeat: z.number().int().min(0).max(100),
    abandonCohesionLoss: z.number().int().min(1),
  })
  .strict();

export type SettlementEconomyConfig = z.infer<typeof settlementEconomyConfigSchema>;

export const politySchema = z.enum(['elders', 'hereditary', 'shrine']);

export const polityDefSchema = z
  .object({
    id: politySchema,
    name: z.string().min(1),
    summary: z.string().min(1),
    threatNote: z.string().min(1),
    favouredBy: z.array(motivator).min(1),
  })
  .strict();

export type PolityDef = z.infer<typeof polityDefSchema>;

export const polityConfigSchema = z
  .object({
    elders: z
      .object({
        buildVetoBasePct: z.number().int().min(0).max(100),
        abandonVetoPct: z.number().int().min(0).max(100),
        forceVetoPct: z.number().int().min(0).max(100),
        successionTraditionBonus: z.number().int().min(0),
      })
      .strict(),
    hereditary: z
      .object({
        claimantSupportPerBeat: z.number().int().min(1),
        claimantMaxSupport: z.number().int().min(1),
        heirSuccessionBonus: z.number().int().min(0),
      })
      .strict(),
    shrine: z
      .object({
        priestVoteWeight: z.number().int().min(1),
        priestDiscontentBonus: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();

export type PolityConfig = z.infer<typeof polityConfigSchema>;

export const scribeBiasSchema = z.enum(['flattering', 'alarmist', 'loyal']);

export const journeyContentSchema = z
  .object({
    foodCost: z.number().int().min(0),
    departPlace: z.string().min(1),
    departClan: z.string().min(1),
    returnHome: z.string().min(1),
    returnEarly: z.string().min(1),
    scribeFraming: z.record(scribeBiasSchema, z.string().min(1)),
    regentActions: z
      .object({
        steady: z.string().min(1),
        skim: z.string().min(1),
        ambition: z.string().min(1),
        sow: z.string().min(1),
        coupWarning: z.string().min(1),
      })
      .strict(),
  })
  .strict();

export type JourneyContent = z.infer<typeof journeyContentSchema>;
