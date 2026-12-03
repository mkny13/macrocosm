import {
  type AdvisorGreetingBeat,
  type CoachedStepBeat,
  type IntroContentDef,
  type IntroSlideBeat,
  introContentSchema,
} from './schema.ts';

const RAW_INTRO_CONTENT = {
  slides: [
    {
      id: 'inheritance',
      title: 'The Inheritance',
      body: "The ashes of your predecessor are cold, scattered into the winds above {here}. The chief's seat belongs to you now, {leader}. But an inherited seat is not earned power; the old hunters remember when you were small, and the elders watch to see if your knees shake under the burden of {tribe}.",
    },
    {
      id: 'band',
      title: 'The State of the Band',
      body: 'The band numbers barely enough people to beat the brush for game. A lean winter or a spoiled storehouse will scatter {tribe} to the stones. If you cannot lead them to sustenance and safety, they will starve in the dust—or choose another to sit by the council fire.',
    },
    {
      id: 'land-and-rival',
      title: 'The Land and the Rival',
      body: 'Spring breathes life into {here}, and game trails wind toward the watering shallows. Yet beyond the eastern hills, the {rival} watch your campfires rise. They are fierce, proud, and quick to test whether the new leader of {tribe} has the spine to hold this land.',
      calm: {
        title: 'The Land and Its Neighbours',
        body: 'Spring breathes life into {here}, and game trails wind toward the watering shallows. The hills around are quiet, and no strange fires burn on the ridges. But other peoples walk this country, and a new leader of {tribe} is watched by all of them. How you treat them will decide what they become.',
      },
    },
    {
      id: 'rule-through-advisors',
      title: 'Rule Through Others',
      body: 'You do not cast every spear or gather every root yourself. You rule through advisors who carry your word across {here}. But words change in the mouth of another. Men mishear, pursue their own glory, or lie when fear grips them. Weigh their counsel, watch their hearts, and command with care.',
    },
  ],
  advisorGreetings: [
    {
      office: 'elder' as const,
      dialogue:
        'The spirits of our ancestors walk this ground, {leader}. I knew your predecessor when they took their first kill; I preserved their songs and counted their winters. Do not let haste break the rites that keep {tribe} whole.',
    },
    {
      office: 'huntmaster' as const,
      dialogue:
        'Rites do not fill bellies, {leader}. The herds are restless along the fringes of {here}, and our hunters await your command. Tell us where to strike, and give us what we need before cold returns to starve our young.',
    },
  ],
  coachedSteps: [
    {
      id: 'orders',
      target: 'briefing',
      title: '1. The Matters of Season',
      instruction:
        'Each season, matters demand your ruling. You do not move armies directly; you choose an executive order. Every order has clarity and difficulty: unclear orders may be misheard, and hard tasks risk failure.',
    },
    {
      id: 'delegates',
      target: 'delegates',
      title: '2. Choosing a Delegate',
      instruction:
        'Select which advisor carries out your command. Matching an advisor to their office grants competence. But beware: an ambitious or disloyal advisor may divert the mission for their own standing.',
    },
    {
      id: 'attention',
      target: 'attention',
      title: '3. Attention and Court',
      instruction:
        'You have two attention points each season. Open an advisor dossier to inspect their record, praise devotion, reward loyalty with food, rebuke insolence, or banish schemers.',
    },
    {
      id: 'reports',
      target: 'end-season',
      title: '4. End the Season and Face Truth',
      instruction:
        'When your orders are given, end the season. Your advisors will execute your commands—and bring back reports. Remember: when an advisor fails or fears you, they may conceal the truth until the winter census reveals all.',
    },
  ],
  voiceIntro:
    'When you summon your council in the claude.ai chamber, use the Talk or Summon button to speak directly with your advisors.',
};

export const INTRO_CONTENT: IntroContentDef = introContentSchema.parse(RAW_INTRO_CONTENT);
export const INTRO_BEATS: readonly IntroSlideBeat[] = INTRO_CONTENT.slides;
export const ADVISOR_GREETINGS: readonly AdvisorGreetingBeat[] = INTRO_CONTENT.advisorGreetings;
export const COACHED_STEPS: readonly CoachedStepBeat[] = INTRO_CONTENT.coachedSteps;
