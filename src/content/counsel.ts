import type { CounselLineInput } from './schema.ts';

/**
 * Second-opinion lines for `opinionText` (#411).
 *
 * Lines with no `when` are the fallbacks (at least three per kind). When a speaker and world state
 * satisfy multiple lines of the requested kind, the engine picks from those matching the most
 * criteria in `when`.
 */
export const RAW_COUNSEL_LINES: readonly CounselLineInput[] = [
  // --- Fallbacks (unchanged from original opinionText) ---
  {
    id: 'honest-fallback-1',
    kind: 'honest',
    text: '"I would {labelLower}. It serves the whole tribe, not one voice."',
  },
  {
    id: 'honest-fallback-2',
    kind: 'honest',
    text: '"Weigh it as I have: {label}. The tribe is better for it."',
  },
  {
    id: 'honest-fallback-3',
    kind: 'honest',
    text: '"Hear me, chief. {label}. I see no wiser road for us."',
  },
  {
    id: 'agenda-fallback-1',
    kind: 'agenda',
    text: '"{label}. Trust me on this, chief. I have my reasons, and they are good ones."',
  },
  {
    id: 'agenda-fallback-2',
    kind: 'agenda',
    text: '"Do {labelLower} and you will not regret it. Let me see it done."',
  },
  {
    id: 'agenda-fallback-3',
    kind: 'agenda',
    text: '"Others dither. {label}, and put it in my hands."',
  },
  {
    id: 'undercut-fallback-1',
    kind: 'undercut',
    text: '"{presenter} would have you walk the easy path. Choose better: {label}."',
  },
  {
    id: 'undercut-fallback-2',
    kind: 'undercut',
    text: '"Do not take {presenter}\'s counsel as the whole truth. {label}."',
  },
  {
    id: 'undercut-fallback-3',
    kind: 'undercut',
    text: '"{presenter} has misjudged this before. I say {label}."',
  },

  // --- Honest counsel ---
  {
    id: 'honest-elder-1',
    kind: 'honest',
    when: { office: 'elder' },
    text: '"The elders before us faced this same turn of the wheel. {label}."',
  },
  {
    id: 'honest-elder-faith',
    kind: 'honest',
    when: { office: 'elder', motivator: 'faith' },
    text: '"Read the smoke and remember the old rites: {label}."',
  },
  {
    id: 'honest-elder-pious',
    kind: 'honest',
    when: { office: 'elder', quirks: ['pious'] },
    text: '"The ancestors watch what we choose today. {label}, and keep faith with them."',
  },
  {
    id: 'honest-warleader-1',
    kind: 'honest',
    when: { office: 'warleader' },
    text: '"Hesitation bleeds a camp dry. {label}, and do it before dusk."',
  },
  {
    id: 'honest-warleader-hostile',
    kind: 'honest',
    when: { office: 'warleader', hostileClan: true },
    text: '"While enemies sharpen spears beyond the ridge, we cannot afford half-measures. {label}."',
  },
  {
    id: 'honest-huntmaster-1',
    kind: 'honest',
    when: { office: 'huntmaster' },
    text: '"Count the skins and the days left in the season. {label}."',
  },
  {
    id: 'honest-huntmaster-winter',
    kind: 'honest',
    when: { office: 'huntmaster', season: 3 },
    text: '"Snow takes the careless first. {label}, while we still have strength in our legs."',
  },
  {
    id: 'honest-huntmaster-hungry',
    kind: 'honest',
    when: { office: 'huntmaster', hungry: true },
    text: '"The baskets are light and the children know it. {label}."',
  },
  {
    id: 'honest-speaker-1',
    kind: 'honest',
    when: { office: 'speaker' },
    text: '"Every ear beyond our fires will hear what we decide. {label}."',
  },
  {
    id: 'honest-speaker-hostile',
    kind: 'honest',
    when: { office: 'speaker', hostileClan: true },
    text: '"When a neighbour bares teeth, words must land cleanly. {label}."',
  },
  {
    id: 'honest-duty',
    kind: 'honest',
    when: { motivator: 'duty' },
    text: '"Put the camp ahead of pride today. {label}."',
  },
  {
    id: 'honest-craft',
    kind: 'honest',
    when: { motivator: 'craft' },
    text: '"A clean stroke saves twice the labour later. {label}."',
  },
  {
    id: 'honest-cautious',
    kind: 'honest',
    when: { quirks: ['cautious'] },
    text: '"Look twice at the footing before you step. {label}."',
  },
  {
    id: 'honest-softhearted',
    kind: 'honest',
    when: { quirks: ['soft-hearted'] },
    text: '"Too many hearths already mourn. {label}, and spare who we can."',
  },
  {
    id: 'honest-proud',
    kind: 'honest',
    when: { quirks: ['proud'] },
    text: '"Let none say we bowed when the ground was ours to hold. {label}."',
  },
  {
    id: 'honest-hungry',
    kind: 'honest',
    when: { hungry: true },
    text: '"Empty bellies make deaf ears at council. {label}."',
  },
  {
    id: 'honest-glory-hunter',
    kind: 'honest',
    when: { office: 'huntmaster', motivator: 'glory' },
    text: '"A bold track beats waiting in the brush. {label}."',
  },
  {
    id: 'honest-thaw',
    kind: 'honest',
    when: { season: 0 },
    text: '"The thaw opens the trails to friend and foe alike. {label}."',
  },

  // --- Agenda counsel (hints at motivator without naming it) ---
  {
    id: 'agenda-glory',
    kind: 'agenda',
    when: { motivator: 'glory' },
    text: '"The young ones need a deed to sing of around the fire. {label}, and send me."',
  },
  {
    id: 'agenda-glory-warleader',
    kind: 'agenda',
    when: { office: 'warleader', motivator: 'glory' },
    text: '"Give me the spears and the word: {labelLower}. The ridges will remember our name."',
  },
  {
    id: 'agenda-wealth',
    kind: 'agenda',
    when: { motivator: 'wealth' },
    text: '"There is surplus to be gathered if the right hand counts it. {label}."',
  },
  {
    id: 'agenda-wealth-greedy',
    kind: 'agenda',
    when: { motivator: 'wealth', quirks: ['greedy'] },
    text: '"Why leave good hides and grain in clumsy hands? {label}, and let me tally the share."',
  },
  {
    id: 'agenda-power',
    kind: 'agenda',
    when: { motivator: 'power' },
    text: '"A chief needs someone beside the fire who can command obedience. {label}, and trust me with it."',
  },
  {
    id: 'agenda-power-speaker',
    kind: 'agenda',
    when: { office: 'speaker', motivator: 'power' },
    text: '"Let me carry your seal on this: {labelLower}. They will answer to me as they answer to you."',
  },
  {
    id: 'agenda-kin',
    kind: 'agenda',
    when: { motivator: 'kin' },
    text: '"Blood stands fast when strangers scatter. {label}, and keep our own close."',
  },
  {
    id: 'agenda-faith',
    kind: 'agenda',
    when: { motivator: 'faith' },
    text: '"The spirits asked for this sign before dawn. {label}, lest we offend them."',
  },
  {
    id: 'agenda-tradition',
    kind: 'agenda',
    when: { motivator: 'tradition' },
    text: '"Our grandfathers knew better than to meddle with proven ways. {label}."',
  },
  {
    id: 'agenda-tradition-elder',
    kind: 'agenda',
    when: { office: 'elder', motivator: 'tradition' },
    text: '"Break the old custom now and nothing holds. {label}, as it was always done."',
  },
  {
    id: 'agenda-recognition',
    kind: 'agenda',
    when: { motivator: 'recognition' },
    text: '"Give me leave to prove my worth before the whole camp. {label}, and watch me answer."',
  },
  {
    id: 'agenda-duty',
    kind: 'agenda',
    when: { motivator: 'duty' },
    text: '"Someone must shoulder the thankless burden without flinching. {label}, and set me to it."',
  },
  {
    id: 'agenda-craft',
    kind: 'agenda',
    when: { motivator: 'craft' },
    text: '"Botched work shames the whole band. {label}, and let a steady hand shape it."',
  },
  {
    id: 'agenda-huntmaster-hungry',
    kind: 'agenda',
    when: { office: 'huntmaster', hungry: true },
    text: '"Hunger makes every council loud. {label}, and leave the stores to my reckoning."',
  },
  {
    id: 'agenda-warleader-hostile',
    kind: 'agenda',
    when: { office: 'warleader', hostileClan: true },
    text: '"A rival tests our nerve every night we wait. {label}, and put me at the front."',
  },
  {
    id: 'agenda-greedy',
    kind: 'agenda',
    when: { quirks: ['greedy'] },
    text: '"The camp forgets who brings the stores in. {label}, and see what comes back to our hearths."',
  },
  {
    id: 'agenda-proud',
    kind: 'agenda',
    when: { quirks: ['proud'] },
    text: '"This calls for a name that carries weight. {label}, and let me lead it."',
  },
  {
    id: 'agenda-autumn',
    kind: 'agenda',
    when: { season: 2 },
    text: '"Before the frost locks the ground, settle this my way: {label}."',
  },

  // --- Undercut counsel (every line names {presenter}) ---
  {
    id: 'undercut-rival-1',
    kind: 'undercut',
    when: { rivalPresenter: true },
    text: '"{presenter} speaks as if the camp exists to flatter their seat. {label}."',
  },
  {
    id: 'undercut-rival-vengeful',
    kind: 'undercut',
    when: { rivalPresenter: true, quirks: ['vengeful'] },
    text: '"Every time {presenter} leads us, the camp pays for their blunder. {label}."',
  },
  {
    id: 'undercut-elder',
    kind: 'undercut',
    when: { office: 'elder' },
    text: '"{presenter} forgets how quickly rashness turns to ash. Hear the older memory: {label}."',
  },
  {
    id: 'undercut-warleader',
    kind: 'undercut',
    when: { office: 'warleader' },
    text: '"{presenter} offers soft words where iron is needed. {label}."',
  },
  {
    id: 'undercut-huntmaster',
    kind: 'undercut',
    when: { office: 'huntmaster' },
    text: '"{presenter} counts wishes instead of rations. {label}."',
  },
  {
    id: 'undercut-speaker',
    kind: 'undercut',
    when: { office: 'speaker' },
    text: '"{presenter} hears only what they want to hear. Read the room better: {label}."',
  },
  {
    id: 'undercut-proud',
    kind: 'undercut',
    when: { quirks: ['proud'] },
    text: '"I will not stand silent while {presenter} sells us short. {label}."',
  },
  {
    id: 'undercut-cautious',
    kind: 'undercut',
    when: { quirks: ['cautious'] },
    text: '"{presenter} waves away the risk they will not bear themselves. {label}."',
  },
  {
    id: 'undercut-pious',
    kind: 'undercut',
    when: { quirks: ['pious'] },
    text: '"{presenter} speaks as though the spirits owe us mercy. {label}."',
  },
  {
    id: 'undercut-softhearted',
    kind: 'undercut',
    when: { quirks: ['soft-hearted'] },
    text: '"{presenter} has forgotten who bleeds for this order. {label}."',
  },
  {
    id: 'undercut-hungry',
    kind: 'undercut',
    when: { hungry: true },
    text: '"With the stores this thin, {presenter}\'s counsel is a luxury we cannot buy. {label}."',
  },
  {
    id: 'undercut-hostile',
    kind: 'undercut',
    when: { hostileClan: true },
    text: '"{presenter} talks as if the frontier were quiet. It is not. {label}."',
  },
  {
    id: 'undercut-winter',
    kind: 'undercut',
    when: { season: 3 },
    text: '"Winter leaves no room for {presenter}\'s guesswork. {label}."',
  },
  {
    id: 'undercut-summer',
    kind: 'undercut',
    when: { season: 1 },
    text: '"{presenter} would waste the long days on half-truths. {label}."',
  },
  {
    id: 'undercut-power',
    kind: 'undercut',
    when: { motivator: 'power' },
    text: '"{presenter} reaches beyond their measure. Put your weight behind this instead: {label}."',
  },
];
