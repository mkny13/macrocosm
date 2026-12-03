import type { BriefingInput } from './schema.ts';

// "The night of knives": a coup that has already broken is a last scene the chief plays (#259, D-017).
// The briefing is opened only by the engine (`crisis: true` keeps it out of the draw); the engine alone
// decides odds and outcome (src/engine/crisis.ts). Option effects are inert; the three options exist
// so every place that reads a briefing (audience, judge, log) has something real to read.
const INERT = { resources: {} } as const;

export const COUP_CRISIS_BRIEFING: BriefingInput = {
  id: 'coup-crisis',
  era: 'tribal',
  title: 'Armed Men at the Door',
  presenter: 'elder',
  weight: 1,
  crisis: true,
  body: 'You are woken by torchlight and the sound of spears grounding at your door. {presenter} is already beside you, grey with fear. "It has come. They will not wait for dawn." Whoever stands with you tonight, and whoever stands against you, will be known by morning.',
  options: [
    {
      id: 'fight',
      label: 'Fight. Call the loyal to your fire and meet them at the door.',
      clarity: 90,
      difficulty: 50,
      delegates: ['warleader', 'elder'],
      tempts: ['glory'],
      success: INERT,
      partial: INERT,
      failure: INERT,
      done: 'stood and fought at the door',
    },
    {
      id: 'bargain',
      label: 'Bargain. Offer the plotter a price for the seat you keep.',
      clarity: 70,
      difficulty: 50,
      delegates: ['speaker', 'elder'],
      tempts: ['wealth', 'power'],
      success: INERT,
      partial: INERT,
      failure: INERT,
      done: 'bought peace at the door',
    },
    {
      id: 'flee',
      label: 'Flee into the dark, and leave the camp to them.',
      clarity: 90,
      difficulty: 50,
      delegates: ['huntmaster', 'elder'],
      tempts: ['recognition'],
      success: INERT,
      partial: INERT,
      failure: INERT,
      done: 'slipped away in the night',
    },
  ],
};

/** The lines the engine logs as the crisis breaks and resolves. `{plotter}` `{turned}` are names. */
export const CRISIS_LINES = {
  breaks:
    'You are woken by armed men at your door. {plotter} leads them, and the camp is on its feet in the dark.',
  turned: '{turned}, whom you trusted, stands with {plotter}. You see it only now, by torchlight.',
  fightWon:
    'You hold the door. {plotter} falls, and the men who followed them drop their spears. The camp counts its dead by morning.',
  loyalRise: '{name} stood beside you in the dark. You will not forget it.',
  fightLost:
    '{plotter} and their followers carried the night. You fought for your seat and lost it. The coup is theirs.',
  bargainAccepted:
    '{plotter} lowers the spear and names the price: {price}. You keep your seat, and the whole camp heard the promise.',
  bargainRefused:
    '{plotter} laughs at the offer. "I did not come for a gift." The spears come up, and the fight is on at worse odds for you.',
  fled: 'You slipped out the back of the shelter and into the night while {plotter} took your fire. The coup stood unanswered, and your people never saw you leave.',
  prices: {
    power: 'a place of honour and a share of your authority',
    glory: 'the lead in the next raid and the glory of it',
    wealth: 'a share of the stores',
    other: 'your word, before witnesses, to heed them',
  },
} as const;
