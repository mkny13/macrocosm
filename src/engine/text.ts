import {
  BRIEFINGS,
  type BriefingDef,
  COUNSEL_LINES,
  type CounselLineDef,
  type CounselWhenDef,
  ENVIRONMENT_EVENTS,
  getBriefing,
  getIntent,
  getPlace,
  type OptionDef,
  SET_PIECES,
} from '../content/index.ts';
import { sameSeat } from './characters.ts';
import {
  clanIdentity,
  clanName,
  formatClanList,
  gatheringGuests,
  hasRaider,
  rivalName,
} from './clans.ts';
import { seasonsOfState } from './log.ts';
import type { Rng } from './rng.ts';
import type { Character, GameState, Memory, Outcome, Resolution, ResourceDelta } from './types.ts';

// Deterministic text templates. A future LLM layer may rephrase these, but it
// receives the same facts and must never change them (see docs/ARCHITECTURE.md).

export function capitalize(s: string): string {
  return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s;
}

export function fill(
  template: string,
  state: GameState,
  presenter?: Character,
  clanId?: string,
): string {
  const herePlace = state.world?.here ? getPlace(state.world.here).name : 'our camp';
  return template
    .replaceAll('{presenter}', presenter?.name ?? 'Your advisor')
    .replaceAll('{tribe}', state.tribeName)
    .replaceAll('{leader}', state.leaderName)
    .replaceAll('{rival}', rivalName(state))
    .replaceAll('{here}', herePlace)
    .replaceAll('{guests}', formatClanList(state, gatheringGuests(state)))
    .replaceAll('{clan}', clanId ? clanName(state, clanId) : 'a neighbouring clan')
    .replace(/\{clan:([\w-]+)\}/g, (_, id: string) => clanName(state, id))
    .replace(/\{chief:([\w-]+)\}/g, (_, id: string) => clanIdentity(state, id)?.chief.name ?? id);
}

/** An intro slide as the player reads it: the calm telling when no clan raids at the start. */
export function introSlideText(
  state: GameState,
  slide: { title: string; body: string; calm?: { title: string; body: string } },
): { title: string; body: string } {
  const s = !hasRaider(state) && slide.calm ? slide.calm : slide;
  return { title: fill(s.title, state), body: fill(s.body, state) };
}

const OUTCOME_WORDS: Record<Outcome, string> = {
  success: 'It went well',
  partial: 'It went poorly in places',
  failure: 'It failed',
};

export function deltaText(d: ResourceDelta | undefined): string {
  const parts = Object.entries(d ?? {})
    .filter(([, v]) => v !== 0)
    .map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${k}`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}

export function quirkReportFlavor(c: Character, outcome: Outcome): string {
  for (const q of c.quirks ?? []) {
    if (q === 'proud' && outcome === 'success') return ' "None could have led this better."';
    if (q === 'cautious') return ' "Every precaution was kept."';
    if (q === 'pious') return ' "The spirits favoured our path."';
    if (q === 'greedy') return ' "The stores were counted closely."';
    if (q === 'soft-hearted') return ' "All returned safely from the trial."';
    if (q === 'vengeful') return ' "Let any who doubt me see this done."';
  }
  return '';
}

/** What the delegate tells you. Never mentions diversion; may contain a lie. */
export function reportText(
  state: GameState,
  r: Resolution,
  c: Character,
  options?: OptionDef[],
): string {
  const b: BriefingDef = getBriefing(r.briefingId);
  const opts = options ?? b.options;
  const intentLabel = r.intent ? getIntent(r.intent).label : undefined;
  const confusion = r.misunderstood
    ? intentLabel
      ? ` "You wanted to ${intentLabel}; I took this as the way."`
      : ' "Just as you commanded."'
    : '';
  const intentNote =
    intentLabel && !r.misunderstood
      ? r.adaptedToIntent
        ? ` "I changed the plan to ${intentLabel}."`
        : r.diverted && r.lied
          ? ` "I did that to ${intentLabel}."`
          : ''
      : '';
  const isScout = r.orderedOptionId.startsWith('scout:') || r.executedOptionId.startsWith('scout:');
  if (isScout) {
    const reportOptId = r.orderedOptionId.startsWith('scout:')
      ? r.orderedOptionId
      : r.executedOptionId;
    const reportOpt = opts.find((o) => o.id === reportOptId);
    const did = fill(reportOpt?.done ?? 'scouted', state, c);
    const how = OUTCOME_WORDS[r.reportedOutcome];
    const placeId = reportOptId.slice(6);
    const belief = state.world.believed[placeId];
    const traitInfo = belief
      ? ` (game: ${belief.traits.game}, water: ${belief.traits.water}, shelter: ${belief.traits.shelter}, danger: ${belief.traits.danger})`
      : '';
    const flavor = quirkReportFlavor(c, r.reportedOutcome);
    return `${c.name}: "We ${did}. ${how}."${confusion}${intentNote}${flavor}${traitInfo}`;
  }
  const executed = opts.find((o) => o.id === r.executedOptionId);
  const did = fill(executed?.done ?? 'did as asked', state, c, r.clanId);
  const how = OUTCOME_WORDS[r.reportedOutcome];
  const flavor = quirkReportFlavor(c, r.reportedOutcome);
  const note = executed?.[r.reportedOutcome]?.reportLine;
  const finality = note ? ` ${fill(note, state, c, r.clanId)}` : '';
  return `${c.name}: "We ${did}. ${how}."${confusion}${intentNote}${flavor}${deltaText(r.reportedEffects.resources)}${finality}`;
}

export function whisperText(speaker: Character, target: Character, memory?: Memory): string {
  if (memory) {
    return `${speaker.name} whispers: "Watch ${target.name}. ${memory.summary}. They speak against you."`;
  }
  return `${speaker.name} whispers: "Watch ${target.name}. They speak against you."`;
}

export function exposureText(state: GameState, r: Resolution, c: Character | undefined): string {
  if (r.clanReport) {
    const clan = clanIdentity(state, r.clanReport.clanId);
    return `The census shows ${c?.name ?? 'Someone'} gave you a false account of ${clan?.name ?? 'a neighbouring clan'}.`;
  }
  const b = BRIEFINGS.find((x) => x.id === r.briefingId);
  const env = !b ? ENVIRONMENT_EVENTS.find((e) => e.id === r.briefingId) : undefined;
  const sp = !b && !env ? SET_PIECES.find((s) => s.id === r.briefingId) : undefined;
  const title = b ? b.title : env ? env.title : sp ? sp.title : r.briefingId;
  const who = c?.name ?? 'Someone';
  if (r.diverted && !r.lied)
    return `The census shows ${who} bent your order on "${fill(title, state)}" to serve their own ends.`;
  let text = `The census shows ${who} lied about "${fill(title, state)}". It did not go well at all.`;
  if (r.lied) {
    const note = b
      ? b.options.find((o) => o.id === r.executedOptionId)?.[r.outcome]?.reportLine
      : undefined;
    if (note) text += ` ${fill(note, state, c, r.clanId)}`;
  }
  return text;
}

export function scoutExposureText(
  _state: GameState,
  placeName: string,
  c: Character | undefined,
  diverted: boolean,
): string {
  const who = c?.name ?? 'The scout';
  if (diverted) {
    return `Arrival at ${placeName} reveals ${who} bent their scouting report to serve their own ends. The land does not match their words.`;
  }
  return `Arrival at ${placeName} reveals ${who} lied about what they found. The land is far different from what was reported.`;
}

export type OpinionKind = 'honest' | 'agenda' | 'undercut';

function hasMetHostileClan(state: GameState): boolean {
  return state.clans.met.some((id) => {
    const t = state.clans.truth[id];
    if (t?.status === 'joined' || t?.status === 'gone') return false;
    return state.clans.believed[id]?.mood === 'hostile';
  });
}

function counselScore(
  when: CounselWhenDef | undefined,
  state: GameState,
  speaker: Character,
  presenter: Character | undefined,
): number {
  if (!when) return 0;
  const checks: [boolean, boolean][] = [
    [when.office !== undefined, sameSeat(speaker.office, when.office)],
    [when.motivator !== undefined, speaker.motivator === when.motivator],
    [when.quirks !== undefined, when.quirks?.some((q) => speaker.quirks.includes(q)) ?? false],
    [
      when.season !== undefined,
      when.season !== undefined && seasonsOfState(state).includes(when.season as 0 | 1 | 2 | 3),
    ],
    [when.hungry !== undefined, state.believed.food < state.believed.population === when.hungry],
    [when.hostileClan !== undefined, hasMetHostileClan(state) === when.hostileClan],
    [
      when.rivalPresenter !== undefined,
      Boolean(presenter && speaker.rivalId === presenter.id) === when.rivalPresenter,
    ],
  ];
  let score = 0;
  for (const [active, passes] of checks) {
    if (!active) continue;
    if (!passes) return -1;
    score++;
  }
  return score;
}

/** Returns all counsel lines of `kind` tied for the highest matching specificity score. */
export function selectCounselPool(
  state: GameState,
  speaker: Character,
  kind: OpinionKind,
  presenter: Character | undefined,
): CounselLineDef[] {
  let bestScore = -1;
  let pool: CounselLineDef[] = [];
  for (const line of COUNSEL_LINES) {
    if (line.kind !== kind) continue;
    const score = counselScore(line.when, state, speaker, presenter);
    if (score < bestScore) continue;
    if (score > bestScore) {
      bestScore = score;
      pool = [line];
    } else {
      pool.push(line);
    }
  }
  return pool;
}

/** A second opinion in the speaker's voice. `option` is the one they back (or, for an undercut,
 * the one they steer toward); `presenter` is who raised the matter. */
export function opinionText(
  state: GameState,
  speaker: Character,
  kind: OpinionKind,
  presenter: Character | undefined,
  option: OptionDef,
  rng: Rng,
): string {
  const pool = selectCounselPool(state, speaker, kind, presenter);
  const picked = rng.pick(pool);
  const label = option.label.replace(/[.!]+$/, '');
  const labelLower = `${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  const who = presenter?.name ?? 'the one who brought this';
  return picked.text
    .replaceAll('{labelLower}', labelLower)
    .replaceAll('{label}', label)
    .replaceAll('{presenter}', who);
}
