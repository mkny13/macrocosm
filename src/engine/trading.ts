import {
  type ClanDef,
  getSetPiece,
  type SetPieceDef,
  type SetPieceOptionDef,
  type SetPieceStepDef,
} from '../content/index.ts';
import { byId, hasOffice, living } from './characters.ts';
import { clanIdentity, clanStreamSeed, nearBand, recordClanMemory } from './clans.ts';
import { log } from './log.ts';
import { applyResources } from './resolve.ts';
import { Rng } from './rng.ts';
import { capitalize } from './text.ts';
import type {
  ActiveSetPiece,
  Character,
  Effects,
  GameState,
  Negotiation,
  SetPieceResolution,
} from './types.ts';

// The trading meet (DESIGN.md 7.13): offer, counter-offer, then accept, push or walk away.
// Everything is computed here from the clan's TRUE needs and feeling; the player only ever gets the
// reader's account (`Negotiation.reading`), which can be wrong. Randomness comes from a clan stream,
// never `state.rng`, so a meet leaves every other draw (and the bot balance bands) untouched.

export const MAX_PUSHES = 2;
type Need = ClanDef['needs'][number];

const ALL_NEEDS: readonly Need[] = ['game', 'water', 'marriages', 'allies'];
const NEED_WORDS: Record<Need, string> = {
  game: 'meat for lean months',
  water: 'sweet water and the lands around it',
  marriages: 'marriage ties',
  allies: 'friends against hard years',
};
const TOUCHY = new Set(['proud', 'grasping', 'hot-headed']);

/** The stream for one round of one meet; a pure function of seed, turn and round. */
export function clanMeetRng(seed: number, turn: number, round = 0): Rng {
  return Rng.fromSeed(
    (clanStreamSeed(seed) ^
      0x6d656574 ^
      Math.imul(turn + 1, 0x27d4eb2f) ^
      Math.imul(round + 1, 0x165667b1)) |
      0,
  );
}

/** Met clans near the band that feel tolerably toward it and have not sat down with it lately. */
export function meetCandidates(state: GameState, def: SetPieceDef): string[] {
  const rule = def.clanMeet;
  if (!rule) return [];
  return Object.keys(state.clans.truth)
    .sort()
    .filter((id) => {
      const t = state.clans.truth[id]!;
      return (
        t.status !== 'joined' &&
        t.status !== 'gone' &&
        state.clans.met.includes(id) &&
        nearBand(state, t.placeId) &&
        t.feeling >= rule.minFeeling &&
        (t.lastMeet === undefined || state.turn - t.lastMeet >= rule.cooldown)
      );
    });
}

export function startMeet(state: GameState, def: SetPieceDef, rng: Rng): void {
  const id = rng.pick(meetCandidates(state, def));
  const clan = id ? clanIdentity(state, id) : undefined;
  if (!id || !clan) return;
  state.clans.truth[id]!.lastMeet = state.turn;
  state.setPiece = { defId: def.id, stepIndex: 0, choices: {}, clanId: id };
  log(
    state,
    'season',
    `Envoys of ${clan.name} come to the edge of camp with ${clan.chief.name}'s word: they would trade.`,
  );
}

/** Points the clan puts on an offer: doubled when it answers one of their TRUE needs. */
function trueValue(state: GameState, clanId: string, offer: SetPieceOptionDef): number {
  const trade = offer.trade;
  const needs = clanIdentity(state, clanId)?.needs ?? [];
  if (!trade) return 0;
  return trade.fits.some((n) => needs.includes(n)) ? trade.value * 2 : trade.value;
}

function counterFor(
  state: GameState,
  clanId: string,
  offer: SetPieceOptionDef,
  raised: number,
): Negotiation['give'] {
  const feeling = state.clans.truth[clanId]?.feeling ?? 0;
  const pct = 80 + Math.floor(feeling / 2) + raised * 12;
  const worth = Math.max(0, Math.round((trueValue(state, clanId, offer) * pct) / 100));
  // Goods buy lore; a rite or a promise is repaid in meat.
  return offer.trade?.kind === 'goods'
    ? { resource: 'knowledge', amount: Math.max(1, Math.round(worth / 5)) }
    : { resource: 'food', amount: worth };
}

const needsText = (needs: readonly Need[]): string => needs.map((n) => NEED_WORDS[n]).join(' and ');

/** A reader who lies or is unskilled names needs the clan does not have. */
function misread(needs: readonly Need[]): Need[] {
  const wrong = ALL_NEEDS.filter((n) => !needs.includes(n));
  return wrong.slice(0, needs.length);
}

function readClan(state: GameState, clanId: string, reader: Character | undefined): string {
  const clan = clanIdentity(state, clanId);
  if (!clan) return '';
  if (!reader) return 'With no one to read them, you cannot tell what they truly want.';
  const sound = reader.traits.honesty >= 45 && reader.traits.competence >= 35;
  const needs = clan.needs as Need[];
  const shown = sound ? needs : misread(needs);
  if (reader.traits.honesty < 45) {
    return `${reader.name} smiles easily. "I know their kind, chief. They hunger for ${needsText(shown)}. Press them and they will pay."`;
  }
  if (reader.traits.competence < 35) {
    return `${reader.name} frowns over their words. "I think they want ${needsText(shown)}... I am not sure."`;
  }
  return `${reader.name} listens, then murmurs: "They are after ${needsText(shown)}."`;
}

function priceNote(state: GameState, clanId: string, offer: SetPieceOptionDef): string | undefined {
  const hunter = living(state).find((c) => hasOffice(c, 'huntmaster'));
  const cost = offer.trade?.cost ?? 0;
  if (!hunter || offer.trade?.kind !== 'goods' || cost === 0) return undefined;
  const worth = trueValue(state, clanId, offer);
  const verdict = worth >= cost * 2 ? 'a bargain' : worth >= cost ? 'a fair price' : 'dear';
  const said = hunter.traits.honesty < 45 ? 'a bargain' : verdict;
  return `${hunter.name} weighs the meat in their hands: "That is ${said}."`;
}

/** The offers the chief can make: goods need food in the stores. */
export function availableOffers(state: GameState, step: SetPieceStepDef): SetPieceOptionDef[] {
  return step.options.filter(
    (o) => !(o.trade?.kind === 'goods' && state.believed.food < (o.trade.cost ?? 0)),
  );
}

const giveWord = (g: Negotiation['give']): string =>
  g.resource === 'food' ? `${g.amount} food` : `${g.amount} knowledge`;

/** The step as the player sees it: the clan's words through the reader, never the clan's truth. */
export function negotiationStep(
  state: GameState,
  step: SetPieceStepDef,
  active: ActiveSetPiece,
): SetPieceStepDef {
  const clan = clanIdentity(state, active.clanId ?? '');
  const name = clan?.name ?? 'The envoys';
  const neg = active.negotiation;
  const fill = (s: string) => s.replace('{clan}', name);
  if (step.id === 'offer') {
    const mood = state.clans.believed[active.clanId ?? '']?.mood;
    const how = mood ? ` They seem ${mood} toward you.` : '';
    return { ...step, prompt: `${fill(step.prompt)}${how}`, options: availableOffers(state, step) };
  }
  if (!neg) return { ...step, prompt: fill(step.prompt) };
  const offer = byOffer(active.defId, neg.offerId);
  if (step.id === 'respond') {
    const lines = [
      `For your ${offer?.label.toLowerCase() ?? 'offer'}, ${name} offer ${giveWord(neg.give)}.`,
      neg.stiffened ? 'They stiffen: you pressed too hard.' : '',
      neg.reading,
      neg.priceNote ?? '',
    ].filter(Boolean);
    const left = MAX_PUSHES - neg.pushes;
    const options = step.options
      .filter((o) => o.id !== 'push' || left > 0)
      .map((o) => ({
        ...o,
        label:
          o.id === 'accept'
            ? `Accept: take ${giveWord(neg.give)}`
            : o.id === 'push'
              ? `Push for more (${left} left; they may sour)`
              : o.label,
      }));
    return { ...step, prompt: lines.join(' '), options };
  }
  const res = active.resolution;
  const said = res?.trade === 'accepted' ? 'The bargain is struck.' : `${name} turn for home.`;
  return { ...step, prompt: `${said} ${fill(step.prompt)}` };
}

function byOffer(defId: string, offerId: string): SetPieceOptionDef | undefined {
  for (const s of getSetPiece(defId).steps) {
    const hit = s.options.find((o) => o.id === offerId && o.trade);
    if (hit) return hit;
  }
  return undefined;
}

function finish(
  state: GameState,
  active: ActiveSetPiece,
  trade: NonNullable<SetPieceResolution['trade']>,
  fx: Effects,
  text: string,
  by?: string,
): void {
  applyResources(state.resources, fx.resources);
  applyResources(state.believed, fx.resources);
  log(state, 'report', text, by);
  const entry = state.log[state.log.length - 1];
  if (entry) entry.trade = true;
  const good = trade === 'accepted';
  active.resolution = {
    outcome: good ? 'success' : 'failure',
    reportedOutcome: good ? 'success' : 'failure',
    trueEffects: fx,
    reportedEffects: fx,
    misunderstood: false,
    diverted: false,
    lied: false,
    trade,
  };
}

function walk(state: GameState, active: ActiveSetPiece, how: 'walked' | 'lapsed'): void {
  const id = active.clanId ?? '';
  const name = clanIdentity(state, id)?.name ?? 'The envoys';
  recordClanMemory(
    state,
    id,
    'insult',
    `${capitalize(state.tribeName)} left the trading ground with no deal.`,
    2,
  );
  finish(
    state,
    active,
    how,
    {},
    how === 'walked'
      ? `You walked away from the trading meet. ${capitalize(name)} took it as a slight.`
      : `The trading meet with ${name} came to nothing, and they took it as a slight.`,
  );
}

function accept(state: GameState, active: ActiveSetPiece, neg: Negotiation): void {
  const id = active.clanId ?? '';
  const name = clanIdentity(state, id)?.name ?? 'The envoys';
  const offer = byOffer(active.defId, neg.offerId);
  const trade = offer?.trade;
  const cost = trade?.kind === 'goods' ? trade.cost : 0;
  const food = (neg.give.resource === 'food' ? neg.give.amount : 0) - cost;
  const knowledge = neg.give.resource === 'knowledge' ? neg.give.amount : 0;
  const fx: Effects = {
    resources: { ...(food ? { food } : {}), ...(knowledge ? { knowledge } : {}) },
  };
  const fit = offer ? trueValue(state, id, offer) > (trade?.value ?? 0) : false;
  if (trade?.kind === 'promise') {
    recordClanMemory(
      state,
      id,
      'debt',
      `${capitalize(state.tribeName)} promised them aid, and owes it.`,
      5,
    );
  } else if (fit) {
    recordClanMemory(
      state,
      id,
      'gift',
      `${capitalize(state.tribeName)} gave them what they needed.`,
      3,
    );
  } else {
    recordClanMemory(
      state,
      id,
      'gift',
      `${capitalize(state.tribeName)} struck a fair trade with them.`,
      1,
    );
  }
  const speaker = neg.speakerId ? byId(state, neg.speakerId) : undefined;
  const gave =
    trade?.kind === 'goods' ? `${cost} food` : trade?.kind === 'rite' ? 'a rite' : 'a promise';
  const goodwill =
    trade?.kind === 'promise' ? ' They will remember the debt.' : fit ? ' They left warm.' : '';
  finish(
    state,
    active,
    'accepted',
    fx,
    `You traded with ${name}: ${gave} for ${giveWord(neg.give)}.${goodwill}`,
    speaker?.id,
  );
}

/** Season end with the meet unfinished: the envoys give up waiting. */
export function lapseMeet(state: GameState, active: ActiveSetPiece): void {
  if (active.resolution) return;
  walk(state, active, 'lapsed');
}

function chooseOffer(
  state: GameState,
  def: SetPieceDef,
  active: ActiveSetPiece,
  clanId: string,
  optionId: string,
  roleCharacterId?: string,
): boolean {
  const offer = byOffer(def.id, optionId);
  if (!offer) return false;
  let reader: Character | undefined;
  if (roleCharacterId !== 'chief') {
    reader = roleCharacterId
      ? byId(state, roleCharacterId)
      : living(state).find((c) => hasOffice(c, 'speaker'));
  }
  active.negotiation = {
    offerId: optionId,
    speakerId: reader?.id,
    give: counterFor(state, clanId, offer, 0),
    reading: readClan(state, clanId, reader),
    priceNote: priceNote(state, clanId, offer),
    pushes: 0,
    raised: 0,
  };
  active.choices[active.stepIndex] = { optionId, roleCharacterId };
  active.stepIndex += 1;
  return true;
}

/** A push: the counter rises, or the clan stiffens and remembers the haggling. */
function pushCounter(state: GameState, def: SetPieceDef, clanId: string, neg: Negotiation): void {
  const clan = clanIdentity(state, clanId);
  const offer = byOffer(def.id, neg.offerId)!;
  const odds = 20 + (clan && TOUCHY.has(clan.temperament) ? 20 : 0) + neg.pushes * 15;
  const sours = clanMeetRng(state.seed, state.turn, neg.pushes + 1).chance(odds);
  neg.pushes += 1;
  neg.stiffened = sours;
  if (sours) {
    recordClanMemory(
      state,
      clanId,
      'insult',
      `${capitalize(state.tribeName)} haggled too hard.`,
      3,
    );
    return;
  }
  neg.raised += 1;
  neg.give = counterFor(state, clanId, offer, neg.raised);
}

/** One choice at the table. Returns false for anything invalid, leaving state untouched. */
export function reduceMeetChoice(
  state: GameState,
  def: SetPieceDef,
  active: ActiveSetPiece,
  stepIndex: number,
  optionId: string,
  roleCharacterId?: string,
): boolean {
  const step = def.steps[stepIndex];
  if (!step || stepIndex !== active.stepIndex || !active.clanId) return false;
  if (!negotiationStep(state, step, active).options.some((o) => o.id === optionId)) return false;
  if (step.id === 'offer') {
    return chooseOffer(state, def, active, active.clanId, optionId, roleCharacterId);
  }
  if (step.id === 'resolution') {
    state.setPiece = undefined;
    return true;
  }
  const neg = active.negotiation;
  if (step.id !== 'respond' || !neg) return false;
  active.choices[stepIndex] = { optionId };
  if (optionId === 'push') {
    pushCounter(state, def, active.clanId, neg);
    return true;
  }
  if (optionId === 'accept') accept(state, active, neg);
  else walk(state, active, 'walked');
  active.stepIndex = stepIndex + 1;
  return true;
}
