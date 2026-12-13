import type { HabitCluesDef } from './schema.ts';

/**
 * Non-verbal clues showing how the council reads the chief (#413).
 * Never state a habit or candor as a fact or number.
 */
export const RAW_HABIT_CLUES: HabitCluesDef = {
  demeanour: {
    low: [
      'waits to see which way you lean before speaking',
      'keeps their eyes on the embers until you have spoken',
      'chooses safe words, testing your temper first',
    ],
    high: [
      'meets your eye and says what they think',
      'speaks plainly at the fire without waiting to be asked',
      'holds their ground when they think you are wrong',
    ],
  },
  fire: {
    overruled: [
      'No one met your eye when you asked who disagreed.',
      'When you laid out your plan at the fire, the council nodded before you had finished.',
      'Around the evening fire, your elders kept their counsel to themselves.',
    ],
    messengersPunished: [
      'Those who brought word of the season stood stiffly, watching your face before they spoke.',
      'At the fire, nobody hurried to be the first to tell you what had gone amiss.',
      'The scouts spoke of the good trails first and let the losses trail off in the smoke.',
    ],
    heeded: [
      'Around the fire, your council leaned in and argued openly before the embers settled.',
      'Two elders spoke across each other at the fire, neither afraid to press their case.',
      'Your advisors lingered by the fire, still weighing the next season together.',
    ],
    initiativePraised: [
      'At the fire, the younger voices spoke up eagerly with plans of their own.',
      'Around the fire, your council traded bold notions without waiting for your nod.',
      'Even the quieter hands at the fire offered how they would tackle the next road.',
    ],
  },
  brief: {
    overruled: 'They have learned you do not like to be argued with.',
    messengersPunished: 'They have learned that bringing bad news draws your anger.',
    heeded: 'They speak freely; you have heeded them before.',
    initiativePraised: 'They have learned you welcome bold judgment and initiative.',
  },
};
