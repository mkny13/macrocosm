import type { BriefingInput } from './schema.ts';

// The chief dies and the band acclaims a successor (#395, D-013, D-021). Opened only by the engine
// (`crisis: true` keeps it out of the draw); the engine alone decides the acclamation
// (src/engine/succession.ts). Option effects are inert; the two options exist so every place that
// reads a briefing (audience, judge, log) has something real to read.
const INERT = { resources: {} } as const;

export const SUCCESSION_BRIEFING: BriefingInput = {
  id: 'succession',
  era: 'tribal',
  title: 'The Fire Without a Chief',
  presenter: 'elder',
  weight: 1,
  crisis: true,
  body: 'The chief is gone, and the camp stands about the cold hearth waiting for someone to speak. {presenter} says the band will shout a name before the sun is up. Your household may lend its voice to one of them, or keep silent.',
  options: [
    {
      id: 'speak',
      label: 'Let the household speak for one of the candidates.',
      clarity: 80,
      difficulty: 50,
      delegates: ['elder', 'speaker'],
      tempts: ['recognition'],
      success: INERT,
      partial: INERT,
      failure: INERT,
      done: 'spoke for a candidate at the hearth',
    },
    {
      id: 'aside',
      label: 'Stand aside and let the band choose.',
      clarity: 80,
      difficulty: 50,
      delegates: ['elder', 'speaker'],
      tempts: ['duty'],
      success: INERT,
      partial: INERT,
      failure: INERT,
      done: 'stood aside and let the band choose',
    },
  ],
};

/** Lines the engine logs. `{dead}` `{name}` `{backer}` are names; `{cause}` is a phrase. */
export const SUCCESSION_LINES = {
  deaths: {
    age: '{dead} has died, old and full of seasons. The band mourns at the cold hearth.',
    illness: '{dead} has died of a sickness that took them in the night. The band mourns.',
    wounds: '{dead} has died of the wounds they took in the hunt. The band mourns.',
  },
  aged: 'Another winter has passed over {name}. The years sit heavier on them.',
  elders: 'The elders put forward {name}.',
  acclaimedBacked:
    'The band shouts the name of {name}, whom {backer} put forward. You play on as them.',
  acclaimedElders:
    'The band shouts the name of {name}, put forward by the elders. You play on as them.',
  household: "The old chief's household spoke for {name}.",
  learnAgain:
    'The old chief\'s word dies with them. The new chief must learn the council again, and the council must be won.',
  aside: "The old chief's household stood aside and let the band choose.",
} as const;
