import { z } from 'zod';
import {
  effectsSchema,
  intentIdSchema,
  optionSchema,
  placeDefSchema,
  placeKindSchema,
  placeTraitsSchema,
} from '../content/schema.ts';

const eraSchema = z.enum(['tribal', 'chiefdom']);
const officeSchema = z.enum([
  'elder',
  'warleader',
  'huntmaster',
  'speaker',
  'steward',
  'priest',
  'envoy',
  'champion',
]);
const politySchema = z.enum(['elders', 'hereditary', 'shrine']);
const hereditarySchema = z
  .object({
    heirId: z.string(),
    claimantId: z.string(),
    claimantSupport: z.number().int(),
  })
  .strict();
const motivatorSchema = z.enum([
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
const quirkSchema = z.enum(['proud', 'cautious', 'pious', 'greedy', 'vengeful', 'soft-hearted']);
const outcomeSchema = z.enum(['success', 'partial', 'failure']);
const logKindSchema = z.enum([
  'report',
  'season',
  'census',
  'whisper',
  'court',
  'coup',
  'era',
  'tech',
  'threat',
  'inspection',
]);

export const traitsSchema = z.object({
  competence: z.number().int(),
  loyalty: z.number().int(),
  ambition: z.number().int(),
  honesty: z.number().int(),
});

export const perceivedTraitsSchema = z.object({
  competence: z.number().int(),
  loyalty: z.number().int(),
  ambition: z.number().int(),
  honesty: z.number().int(),
  talents: z.array(officeSchema),
  quirks: z.array(quirkSchema),
});

const memorySchema = z.object({
  id: z.string(),
  kind: z.enum([
    'rebuked',
    'praised',
    'rewarded',
    'passed_over',
    'credit_taken',
    'betrayed',
    'promised',
  ]),
  targetId: z.string().optional(),
  summary: z.string(),
  turn: z.number().int(),
  weight: z.number().int(),
});

export const characterSchema = z.object({
  id: z.string(),
  name: z.string(),
  office: officeSchema.optional(),
  traits: traitsSchema,
  motivator: motivatorSchema,
  talents: z.array(officeSchema),
  quirks: z.array(quirkSchema),
  memories: z.array(memorySchema),
  perceived: perceivedTraitsSchema,
  rein: z.number().int().optional(),
  favor: z.number().int(),
  fear: z.number().int(),
  power: z.number().int(),
  rivalId: z.string().nullable(),
  plotting: z.number().int(),
  alive: z.boolean(),
  since: z.number().int(),
  clanId: z.string().optional(),
  load: z.number().int(),
  fatigue: z.number().int(),
  strain: z.number().int().min(0).max(100).optional(),
  capacity: z.number().int(),
  burnout: z.boolean(),
  idleSeasons: z.number().int(),
  experience: z.number().int(),
});

export const candidateBackerSchema = z.object({
  kind: z.enum(['advisor', 'faction', 'voice']),
  id: z.string(),
  name: z.string(),
});

export const candidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  office: officeSchema,
  traits: traitsSchema,
  motivator: motivatorSchema,
  talents: z.array(officeSchema),
  quirks: z.array(quirkSchema).optional(),
  backer: candidateBackerSchema,
  impressions: z.array(z.string()),
  clanId: z.string().optional(),
  memories: z.array(memorySchema).optional(),
});

export const resourcesSchema = z.object({
  food: z.number().int(),
  population: z.number().int(),
  warriors: z.number().int(),
  cohesion: z.number().int(),
  knowledge: z.number().int(),
});

export const opinionSchema = z.object({
  advisorId: z.string(),
  optionId: z.string(),
  kind: z.enum(['honest', 'agenda', 'undercut']).optional(),
  text: z.string(),
});

export const pendingSchema = z.object({
  briefingId: z.string(),
  instanceId: z.string(),
  turn: z.number().int(),
  options: z.array(optionSchema).optional(),
  candidates: z.array(candidateSchema).optional(),
  office: officeSchema.optional(),
  composed: z
    .object({
      seedId: z.string(),
      factors: z.array(
        z.object({
          id: z.string(),
          subjectId: z.string().optional(),
          threadId: z.string().optional(),
          clanId: z.string().optional(),
        }),
      ),
      lastSettled: z.object({ turn: z.number().int(), how: z.string(), by: z.string() }).optional(),
    })
    .optional(),
  composedText: z
    .object({ title: z.string(), opening: z.string(), situation: z.string() })
    .optional(),
  opinions: z.array(opinionSchema).optional(),
  clanId: z.string().optional(),
  threadId: z.string().optional(),
  threadText: z
    .object({
      presenterId: z.string().optional(),
      situation: z.string(),
      ways: z.array(z.string()),
    })
    .optional(),
  interrupted: z.boolean().optional(),
  crisis: z
    .object({
      plotterId: z.string(),
      plotIds: z.array(z.string()),
      loyalIds: z.array(z.string()),
      turnedId: z.string().optional(),
    })
    .optional(),
  succession: z
    .object({
      deadName: z.string(),
      cause: z.enum(['age', 'illness', 'wounds']),
      candidates: z.array(z.object({ name: z.string(), backerId: z.string().optional() })),
    })
    .optional(),
  parley: z
    .object({
      clanId: z.string(),
      cause: z.enum(['thread', 'asked', 'ordered']),
      threadId: z.string().optional(),
      emptyMeet: z.boolean().optional(),
    })
    .optional(),
  joinRequest: z.object({ clanId: z.string() }).optional(),
  settling: z
    .object({
      presenterId: z.string(),
      stances: z.array(
        z.object({
          characterId: z.string(),
          vote: z.enum(['for', 'against']),
          weight: z.number().int(),
          reason: z.string(),
        }),
      ),
      forWeight: z.number().int(),
      againstWeight: z.number().int(),
      passed: z.boolean(),
    })
    .optional(),
});

export const orderSchema = z.object({
  instanceId: z.string(),
  optionId: z.string(),
  delegateId: z.string(),
  intent: intentIdSchema.optional(),
});

export const standingOrderSchema = z.object({
  id: z.string(),
  directiveId: z.string(),
  holderId: z.string(),
  since: z.number().int(),
  target: z.string().optional(),
});

const clanReportFactsSchema = z.object({
  mood: z.string(),
  size: z.number().int(),
  placeId: z.string(),
});

export const resolutionSchema = z.object({
  turn: z.number().int(),
  instanceId: z.string(),
  briefingId: z.string(),
  orderedOptionId: z.string(),
  executedOptionId: z.string(),
  delegateId: z.string(),
  misunderstood: z.boolean(),
  diverted: z.boolean(),
  outcome: outcomeSchema,
  reportedOutcome: outcomeSchema,
  lied: z.boolean(),
  trueEffects: effectsSchema,
  reportedEffects: effectsSchema,
  exposed: z.boolean(),
  standing: z.boolean().optional(),
  clanReport: z
    .object({
      clanId: z.string(),
      truth: clanReportFactsSchema,
      told: clanReportFactsSchema,
    })
    .optional(),
  clanId: z.string().optional(),
  nearestOptionId: z.string().optional(),
  threadOpened: z.boolean().optional(),
  intent: intentIdSchema.optional(),
  adaptedToIntent: z.literal(true).optional(),
});

export const logEntrySchema = z.object({
  turn: z.number().int(),
  kind: logKindSchema,
  text: z.string(),
  characterId: z.string().optional(),
  targetCharacterId: z.string().optional(),
  priorBelief: placeTraitsSchema.optional(),
  revealedTraits: placeTraitsSchema.optional(),
  judged: z.literal(true).optional(),
  matter: z.literal(true).optional(),
  bent: z.string().optional(),
  venture: z.string().optional(),
  standing: z.boolean().optional(),
  trade: z.literal(true).optional(),
});

export const gameStatusSchema = z.union([
  z.object({ kind: z.literal('playing') }),
  z.object({ kind: z.literal('won'), reason: z.string() }),
  z.object({ kind: z.literal('lost'), reason: z.string() }),
]);

export const triumphSchema = z.object({
  id: z.string(),
  turn: z.number().int(),
});

export const placeTruthSchema = placeDefSchema
  .extend({
    baseGame: z.number().int().optional(),
    seasonsStayed: z.number().int().optional(),
  })
  .passthrough();

export const travelStateSchema = z.object({
  to: z.string(),
  seasonsLeft: z.number().int(),
  leaderId: z.string().optional(),
  startedTurn: z.number().int().optional(),
});

export const placeBeliefSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: placeKindSchema,
  traits: placeTraitsSchema,
  reportedTurn: z.number().int().optional(),
  turn: z.number().int().optional(),
  reportedBy: z.string().optional(),
  lied: z.boolean().optional(),
  diverted: z.boolean().optional(),
  exposed: z.boolean().optional(),
  seenTurn: z.number().int().optional(),
});

export const worldStateSchema = z.object({
  here: z.string(),
  travel: travelStateSchema.optional(),
  places: z.record(z.string(), placeTruthSchema),
  believed: z.record(z.string(), placeBeliefSchema.optional()),
  trail: z.array(z.string()).optional(),
  huntingGrounds: z.array(z.string()).optional(),
});

export const setPieceChoiceSchema = z.object({
  optionId: z.string(),
  roleCharacterId: z.string().optional(),
});

export const setPieceResolutionSchema = z.object({
  outcome: outcomeSchema,
  reportedOutcome: outcomeSchema,
  trueEffects: effectsSchema,
  reportedEffects: effectsSchema,
  misunderstood: z.boolean(),
  diverted: z.boolean(),
  lied: z.boolean(),
  chiefInjured: z.boolean().optional(),
  trade: z.enum(['accepted', 'walked', 'lapsed']).optional(),
});

export const negotiationSchema = z.object({
  offerId: z.string(),
  speakerId: z.string().optional(),
  give: z.object({ resource: z.enum(['food', 'knowledge']), amount: z.number().int() }),
  reading: z.string(),
  priceNote: z.string().optional(),
  pushes: z.number().int(),
  raised: z.number().int(),
  stiffened: z.boolean().optional(),
});

export const activeSetPieceSchema = z.object({
  defId: z.string(),
  stepIndex: z.number().int(),
  choices: z.record(z.string(), setPieceChoiceSchema),
  resolution: setPieceResolutionSchema.optional(),
  clanId: z.string().optional(),
  negotiation: negotiationSchema.optional(),
});

export const chronicleEntrySchema = z.object({
  turn: z.number().int(),
  text: z.string(),
  about: z.array(z.string()).optional(),
});

export const talkSeasonSummarySchema = z.object({
  advisorId: z.string(),
  turn: z.number().int(),
  text: z.string(),
  kind: z.enum(['season', 'history']).optional(),
});

export const ventureSchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  holderId: z.string(),
  since: z.number().int(),
  progress: z.number().int(),
  status: z.enum(['active', 'done', 'failed', 'dropped']),
  ended: z.number().int().optional(),
});

const judgedEffectsSchema = z.object({
  resources: z.record(z.string(), z.number().int()).optional(),
  rivalStrength: z.number().int().optional(),
  delegate: z
    .object({
      power: z.number().int().optional(),
      loyalty: z.number().int().optional(),
      favor: z.number().int().optional(),
    })
    .optional(),
});

export const threadSchema = z.object({
  id: z.string(),
  title: z.string(),
  stakes: z.string(),
  about: z.array(z.string()),
  clan: z.string().optional(),
  opened: z.number().int(),
  clock: z.object({ filled: z.number().int(), size: z.number().int() }),
  status: z.enum(['open', 'fired', 'resolved', 'faded']),
  penalty: judgedEffectsSchema,
  escalations: z.number().int(),
  clanId: z.string().optional(),
  ended: z.number().int().optional(),
});

const clanMemorySchema = z.object({
  id: z.string(),
  kind: z.enum(['gift', 'debt', 'insult', 'raid', 'marriage', 'join', 'refusal']),
  summary: z.string(),
  turn: z.number().int(),
  weight: z.number().int(),
});

export const clanStateSchema = z.object({
  setting: z.union([z.literal('random'), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  truth: z.record(
    z.string(),
    z.object({
      identity: z
        .object({
          name: z.string(),
          chief: z.object({ name: z.string(), motivator: motivatorSchema }),
          temperament: z.enum(['proud', 'wary', 'generous', 'grasping', 'hot-headed']),
          needs: z.array(z.string()),
          range: z.array(z.string()),
        })
        .optional(),
      placeId: z.string(),
      size: z.number().int(),
      feeling: z.number().int(),
      memories: z.array(clanMemorySchema),
      lastMeet: z.number().int().optional(),
      status: z.enum(['free', 'joined', 'gone']).optional(),
      brokenUntil: z.number().int().optional(),
    }),
  ),
  rivalId: z.string().optional(),
  believed: z.record(
    z.string(),
    z
      .object({
        placeId: z.string().optional(),
        sizeGuess: z.number().int().optional(),
        mood: z.string().optional(),
        lastHeard: z.number().int(),
        reporterId: z.string().optional(),
        remembered: z
          .array(
            z.object({
              kind: z.enum(['gift', 'debt', 'insult', 'raid', 'marriage', 'join', 'refusal']),
              turn: z.number().int(),
            }),
          )
          .optional(),
      })
      .optional(),
  ),
  met: z.array(z.string()),
  parleyed: z.record(z.string(), z.number().int()).optional(),
});

export const gameStateSchema = z.object({
  version: z.literal(3),
  seed: z.number().int(),
  gameId: z.number().int().default(0),
  rng: z.array(z.number().int()).min(4).max(4),
  turn: z.number().int(),
  era: eraSchema,
  polity: politySchema.optional(),
  hereditary: hereditarySchema.optional(),
  settlement: z
    .object({
      sinceTurn: z.number().int(),
      placeId: z.string(),
      fields: z.number().int().min(0).default(12),
      herds: z.number().int().min(0).default(20),
      stores: z.number().int().min(0).default(0),
      sown: z.number().int().min(0).optional(),
      builds: z
        .array(
          z.object({
            kind: z.enum(['granary', 'shrine', 'wall']),
            beatsLeft: z.number().int().min(0),
            delegateId: z.string().optional(),
          }),
        )
        .default([]),
      completed: z.array(z.enum(['granary', 'shrine', 'wall'])).default([]),
      believed: z
        .object({
          fields: z.number().int().min(0),
          herds: z.number().int().min(0),
          stores: z.number().int().min(0),
        })
        .optional(),
      badHarvest: z.boolean().optional(),
    })
    .optional(),
  tribeName: z.string(),
  leaderName: z.string(),
  chief: z
    .object({
      age: z.number().int(),
      health: z.number().int(),
      reignStart: z.number().int(),
      injuredAt: z.number().int().optional(),
    })
    .optional(),
  reigns: z
    .array(
      z.object({
        name: z.string(),
        from: z.number().int(),
        to: z.number().int().optional(),
        cause: z.enum(['age', 'illness', 'wounds']).optional(),
      }),
    )
    .optional(),
  resources: resourcesSchema,
  believed: resourcesSchema,
  world: worldStateSchema,
  clans: clanStateSchema,
  neighbourDoctrine: z.enum(['generosity', 'strength']).optional(),
  voices: z.record(
    z.string(),
    z.object({
      trueMood: z.number().int().min(-5).max(5),
      believedMood: z.number().int().min(-5).max(5),
    }),
  ),
  claims: z.record(
    z.string(),
    z.object({
      advisorId: z.string(),
      season: z.number().int(),
      claimedMood: z.number().int().min(-5).max(5),
    }),
  ),
  rivalStrength: z.number().int(),
  characters: z.array(characterSchema),
  techs: z.array(z.string()),
  practice: z
    .partialRecord(z.enum(['hunting', 'war', 'lore', 'talk', 'river']), z.number().int())
    .optional(),
  habits: z
    .object({
      heeded: z.number().int(),
      overruled: z.number().int(),
      messengersPunished: z.number().int(),
      initiativePraised: z.number().int(),
    })
    .optional(),
  temper: z
    .object({
      tension: z.number().int(),
      phase: z.enum(['building', 'peak', 'respite']),
      since: z.number().int(),
      temperament: z.enum(['gentle', 'steady', 'relentless', 'chaos']),
      chosen: z.boolean(),
    })
    .optional(),
  flags: z.array(z.string()),
  pending: z.array(pendingSchema),
  orders: z.array(orderSchema),
  attention: z.number().int(),
  resolutions: z.array(resolutionSchema),
  log: z.array(logEntrySchema),
  status: gameStatusSchema,
  nextId: z.number().int(),
  triumphs: z.array(triumphSchema),
  activeTriumph: z.string().nullable(),
  standing: z.array(standingOrderSchema).optional(),
  chronicle: z.array(chronicleEntrySchema).optional(),
  talkMemory: z.array(talkSeasonSummarySchema).optional(),
  ventures: z.array(ventureSchema).optional(),
  threads: z.array(threadSchema).optional(),
  interruption: z
    .object({ turn: z.number().int(), threadId: z.string(), text: z.string() })
    .optional(),
  lastInterruption: z.number().int().optional(),
  setPiece: activeSetPieceSchema.optional(),
  inspectedAt: z
    .object({
      stores: z.number().int().optional(),
      warriors: z.number().int().optional(),
      people: z.number().int().optional(),
      sick: z.number().int().optional(),
    })
    .optional(),
  huntParty: z.object({ leaderId: z.string(), turn: z.number().int() }).optional(),
  war: z
    .object({
      clanId: z.string(),
      objective: z.enum(['raid', 'grounds', 'break']),
      commanderId: z.string(),
      turn: z.number().int(),
      deviations: z.number().int(),
      executed: z.array(z.enum(['hold', 'feint', 'strike'])).optional(),
    })
    .optional(),
  customs: z.array(z.string()).optional(),
  lastCustomTurn: z.number().int().optional(),
  settlingCooldownUntil: z.number().int().optional(),
  journey: z
    .object({
      target: z.union([
        z.object({ kind: z.literal('place'), placeId: z.string() }),
        z.object({ kind: z.literal('clan'), clanId: z.string() }),
      ]),
      regentId: z.string(),
      startedTurn: z.number().int(),
      beatsLeft: z.number().int().min(0),
      scribeReport: z.object({
        asOfTurn: z.number().int(),
        bias: z.enum(['flattering', 'alarmist', 'loyal']),
        observed: z.object({
          population: z.object({
            band: z.number().int(),
            words: z.string(),
            draw: z.number().int(),
          }),
          warriors: z.object({ band: z.number().int(), words: z.string(), draw: z.number().int() }),
          food: z.object({ band: z.number().int(), words: z.string(), draw: z.number().int() }),
          cohesion: z.object({ band: z.number().int(), words: z.string(), draw: z.number().int() }),
          away: z.array(
            z.object({
              kind: z.enum(['hunt', 'scout', 'war', 'other']),
              leaderId: z.string(),
              toPlaceId: z.string().optional(),
            }),
          ),
          settlement: z
            .object({
              fields: z.object({
                band: z.number().int(),
                words: z.string(),
                draw: z.number().int(),
              }),
              herds: z.object({
                band: z.number().int(),
                words: z.string(),
                draw: z.number().int(),
              }),
              stores: z.object({
                band: z.number().int(),
                words: z.string(),
                draw: z.number().int(),
              }),
              nearFields: z
                .object({
                  band: z.number().int(),
                  words: z.string(),
                  draw: z.number().int(),
                })
                .optional(),
              builds: z
                .array(
                  z.object({
                    kind: z.enum(['granary', 'shrine', 'wall']),
                    stage: z.enum(['begun', 'rising', 'nearly-done']),
                  }),
                )
                .optional(),
              completed: z.array(z.enum(['granary', 'shrine', 'wall'])).optional(),
            })
            .optional(),
        }),
        summary: z.string(),
      }),
      regentActions: z.array(z.string()),
      revealedClan: z
        .object({
          clanId: z.string(),
          name: z.string(),
          size: z.number().int(),
          mood: z.string(),
          placeId: z.string(),
        })
        .optional(),
    })
    .optional(),
});
