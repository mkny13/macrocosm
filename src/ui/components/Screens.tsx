import { useId, useState } from 'react';
import { BRIEFINGS } from '../../content/index.ts';
import {
  beatName,
  type Character,
  type ClanSetting,
  capitalize,
  clanIdentity,
  coupPlotterId,
  fill,
  formatClanList,
  type GameState,
  gatheringGuests,
  getMotivator,
  hindsightTrail,
  isCoupLoss,
  OFFICE_TITLE,
  officeTitle,
  type Resolution,
  type StartPoint,
  type Temperament,
  temperOf,
  WIN_POPULATION,
  yearOfState,
} from '../../engine/index.ts';
import { LocalNotes } from './LocalNotes.tsx';
import { Portrait } from './Portrait.tsx';
import './Screens.css';

const TEMPER_STOPS: ReadonlyArray<{ label: string; value: Temperament | undefined }> = [
  { label: 'Hidden', value: undefined },
  { label: 'Gentle', value: 'gentle' },
  { label: 'Steady', value: 'steady' },
  { label: 'Relentless', value: 'relentless' },
  { label: 'No pattern', value: 'chaos' },
];

const TEMPER_LABEL: Record<Temperament, string> = {
  gentle: 'Gentle',
  steady: 'Steady',
  relentless: 'Relentless',
  chaos: 'No pattern',
};

export function Title({
  onStart,
  skipIntro: propSkipIntro,
  onToggleSkipIntro,
}: {
  onStart: (
    seed?: number,
    clanCount?: ClanSetting,
    temperament?: Temperament,
    start?: StartPoint,
  ) => void;
  skipIntro?: boolean;
  onToggleSkipIntro?: (skip: boolean) => void;
}) {
  const [seed, setSeed] = useState('');
  const [clanCount, setClanCount] = useState<ClanSetting>('random');
  const [temperIndex, setTemperIndex] = useState(0);
  const temperId = useId();
  const selectedTemper = TEMPER_STOPS[temperIndex] ?? TEMPER_STOPS[0]!;
  const [localSkip, setLocalSkip] = useState(() => {
    try {
      return localStorage.getItem('macrocosm.skipIntro') === 'true';
    } catch {
      return false;
    }
  });

  const isSkip = propSkipIntro !== undefined ? propSkipIntro : localSkip;

  const handleToggle = (checked: boolean) => {
    setLocalSkip(checked);
    try {
      localStorage.setItem('macrocosm.skipIntro', String(checked));
    } catch {}
    onToggleSkipIntro?.(checked);
  };

  return (
    <div className="title">
      <h1>Macrocosm</h1>
      <p className="tagline">
        You do not move armies. You choose who does, and you hear what they choose to tell you.
      </p>
      <div className="paper">
        <p>
          You lead a small tribe. Each season your advisors bring you matters to decide. You choose
          what is done and who does it. They may misunderstand you, fail you, bend your orders to
          their own ends, or lie about how it went. Treat them well or badly; either has a price.
          The winter count reveals the truth, sometimes.
        </p>
        <p>
          <strong>Goal:</strong> grow to {WIN_POPULATION} people and unite the clans into a
          chiefdom. Don't starve, don't scatter, don't get overthrown.
        </p>
        <button
          type="button"
          className="primary"
          onClick={() => onStart(seed ? Number(seed) : undefined, clanCount, selectedTemper.value)}
        >
          Begin
        </button>{' '}
        <button
          type="button"
          onClick={() =>
            onStart(seed ? Number(seed) : undefined, clanCount, selectedTemper.value, 'settling')
          }
        >
          Begin at the settling
        </button>
        <p className="muted small">
          Begin at the settling skips the wandering years: your people have just built their first
          huts, and the whole council is in place.
        </p>
        <fieldset className="clan-count">
          <legend>Neighbouring clans</legend>
          {(['random', 1, 2, 3, 4] as const).map((c) => (
            <label key={c}>
              <input
                type="radio"
                name="clan-count"
                checked={clanCount === c}
                onChange={() => setClanCount(c)}
              />{' '}
              {c === 'random' ? 'Random' : c}
            </label>
          ))}
        </fieldset>
        <div className="temperament">
          <div className="temperament-head">
            <label htmlFor={temperId}>Temper of fortune</label>
            <span className="temperament-value">{selectedTemper.label}</span>
          </div>
          <input
            id={temperId}
            type="range"
            min={0}
            max={TEMPER_STOPS.length - 1}
            step={1}
            value={temperIndex}
            aria-valuetext={selectedTemper.label}
            onChange={(e) => setTemperIndex(Number(e.target.value))}
          />
          <div className="temperament-stops" aria-hidden="true">
            {TEMPER_STOPS.map((s, i) => (
              <span key={s.label} className={i === temperIndex ? 'active' : undefined}>
                {s.label}
              </span>
            ))}
          </div>
        </div>
        <label className="skip-intro">
          <input
            type="checkbox"
            checked={isSkip}
            onChange={(e) => handleToggle(e.target.checked)}
          />
          Skip the telling
        </label>
        <label className="seed">
          Seed (optional, to replay a world):{' '}
          <input
            inputMode="numeric"
            value={seed}
            onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))}
          />
        </label>
      </div>
      <LocalNotes />
      <p className="build-id muted small">build {__BUILD__}</p>
    </div>
  );
}

function formatNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

export function Triumph({ state, onContinue }: { state: GameState; onContinue: () => void }) {
  const guests = gatheringGuests(state);
  const guestText = capitalize(formatClanList(state, guests));
  const gatheringRes = state.resolutions.filter((r) => r.briefingId === 'clan-gathering');
  const preferredRes = gatheringRes.filter((r) => r.outcome === 'success');
  const chosenRes = preferredRes.length > 0 ? preferredRes : gatheringRes;
  const advisorNames = [...new Set(chosenRes.map((r) => r.delegateId))]
    .map((id) => state.characters.find((c) => c.id === id)?.name)
    .filter((n): n is string => Boolean(n));
  const advisorClause =
    advisorNames.length > 0 ? ` ${formatNames(advisorNames)} carried the Gathering.` : '';

  return (
    <div className="title">
      <h1>A Triumph: The Gathering of Clans</h1>
      <p className="tagline">The first great turning point of your people.</p>
      <div className="paper">
        <p className="big">
          {guestText} share one fire under the night sky.{advisorClause} For the first time in
          memory, the valleys answer to a single voice: {state.leaderName}'s.{' '}
          {capitalize(state.tribeName)} are no longer a scattered band; a chiefdom is born.
        </p>
        <p className="muted">
          Year {yearOfState(state)} · seed {state.seed} · {state.resources.population} people
          gathered
        </p>
        <p>
          Yet a chiefdom is heavier than a tribe. Other clans watch from beyond the hills, and
          within your council, ambition only grows. Your people await your command.
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={onContinue}>
            Continue ruling
          </button>
        </div>
      </div>
    </div>
  );
}

export function EraNarration({ state, onContinue }: { state: GameState; onContinue: () => void }) {
  const placeId = state.settlement?.placeId ?? state.world.here;
  const placeName = state.world.believed[placeId]?.name ?? 'the settlement';
  return (
    <div className="title" data-testid="era-narration">
      <h1>The Hall Is Raised</h1>
      <p className="tagline">The wandering years are behind you.</p>
      <div className="paper">
        <p className="big">
          The council outgrows the fire. Timber and mud-brick now stand at {placeName} where tents
          once flapped in the wind, and {capitalize(state.tribeName)} gather beneath a single roof.
          They meet now in the hall, where every office has its seat and every word carries farther.
        </p>
        <p className="muted">
          Year {yearOfState(state)} · {beatName(state)} · {state.believed.population} people
        </p>
        <p>
          A chiefdom is not ruled from a saddle. Your advisors take their places around the hall,
          the settlement's fields and stores demand your word, and the seasons have yielded to the
          long beat of sowing and harvest under {state.leaderName}.
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={onContinue}>
            Enter the hall
          </button>
        </div>
      </div>
    </div>
  );
}

const CAUSE_TEXT = { age: 'died of age', illness: 'died of illness', wounds: 'died of wounds' };

export function GameOver({
  state,
  onNew,
  onQuit,
}: {
  state: GameState;
  onNew: () => void;
  onQuit: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const reason = state.status.kind === 'lost' ? state.status.reason : '';
  const name = (id: string) => state.characters.find((c) => c.id === id)?.name ?? '?';
  const notable = state.resolutions.filter((r) => r.lied || r.diverted || r.misunderstood);
  const visibleNotable = notable.length > 12 && !showAll ? notable.slice(-12) : notable;
  const plotterId = isCoupLoss(reason) ? coupPlotterId(state) : undefined;
  const trail = plotterId ? hindsightTrail(state, plotterId) : [];
  const orderedTrail = [
    ...trail.filter((c) => !c.unattributed),
    ...trail.filter((c) => c.unattributed),
  ];
  const fortune = temperOf(state);
  return (
    <div className="title">
      <h1>The end of your rule</h1>
      <div className="paper">
        <p className="big">{reason}</p>
        <p className="muted">
          {beatName(state)} of year {yearOfState(state)} · seed {state.seed} ·{' '}
          {state.resources.population} people
        </p>
        <p className="muted" data-testid="temperament">
          Temper of fortune: {TEMPER_LABEL[fortune.temperament]} (
          {fortune.chosen ? 'chosen' : 'drawn'})
        </p>
        {plotterId && (
          <div data-testid="hindsight-trail">
            <h3>What pointed at them</h3>
            {trail.length === 0 ? (
              <p>The signs were hidden well.</p>
            ) : (
              <ul className="truth trail">
                {orderedTrail.map((c) => (
                  <li key={`${c.turn}-${c.kind}-${c.text}`}>
                    <strong>
                      {beatName({ ...state, turn: c.turn })} y
                      {yearOfState({ ...state, turn: c.turn })}:
                    </strong>{' '}
                    {c.unattributed && <em>(unexplained gap) </em>}
                    {c.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <h3>What really happened</h3>
        {notable.length === 0 ? (
          <p>Your advisors served you faithfully, as far as anyone knows.</p>
        ) : (
          <>
            <ul className="truth">
              {visibleNotable.map((r) => {
                if (r.clanReport) {
                  const clan = clanIdentity(state, r.clanReport.clanId);
                  const { truth, told } = r.clanReport;
                  const said = [
                    told.mood !== truth.mood &&
                      `they were ${told.mood}, but they were ${truth.mood}`,
                    told.size !== truth.size &&
                      `they numbered about ${told.size}, but they numbered ${truth.size}`,
                    told.placeId !== truth.placeId && 'they were still where they had been',
                  ].filter(Boolean);
                  return (
                    <li key={r.instanceId}>
                      <strong>
                        {beatName({ ...state, turn: r.turn })} y
                        {yearOfState({ ...state, turn: r.turn })}, {name(r.delegateId)}:
                      </strong>{' '}
                      told you of {clan?.name ?? 'a neighbouring clan'} that {said.join('; ')}.{' '}
                      {r.exposed ? <em>(you found out)</em> : <em>(you never knew)</em>}
                    </li>
                  );
                }
                return (
                  <li key={r.instanceId}>
                    <strong>
                      {beatName({ ...state, turn: r.turn })} y
                      {yearOfState({ ...state, turn: r.turn })}, {name(r.delegateId)}:
                    </strong>{' '}
                    {notableLine(state, r)}{' '}
                    {r.exposed ? <em>(you found out)</em> : <em>(you never knew)</em>}
                  </li>
                );
              })}
            </ul>
            {notable.length > 12 && (
              <button type="button" className="ghost" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show fewer' : `Show all (${notable.length})`}
              </button>
            )}
          </>
        )}
        {state.neighbourDoctrine && (
          <p data-testid="neighbour-doctrine">
            The neighbouring clans{' '}
            {state.neighbourDoctrine === 'generosity'
              ? 'warmed to generosity and shrugged at shows of strength.'
              : 'respected strength and thought little of gifts.'}
          </p>
        )}
        {state.reigns && state.reigns.length > 0 && (
          <div data-testid="line-of-rulers">
            <h3>Line of rulers</h3>
            <ul>
              {state.reigns.map((r) => (
                <li key={`${r.name}-${r.from}`}>
                  <strong>{r.name}</strong>, year {yearOfState({ ...state, turn: r.from })}
                  {r.to !== undefined
                    ? ` to ${yearOfState({ ...state, turn: r.to })}`
                    : ` to ${yearOfState(state)}`}
                  {r.cause
                    ? ` (${CAUSE_TEXT[r.cause]})`
                    : r.to === undefined
                      ? ' (last of the line)'
                      : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        <h3>Who they really were</h3>
        <ul className="truth people">
          {state.characters.map((c) => {
            const m = getMotivator(c.motivator);
            return (
              <li key={c.id}>
                <Portrait c={c} size={40} /> <strong>{c.name}</strong> ({officeTitle(c.office)}
                {c.alive ? '' : ', gone'}): skill {c.traits.competence}, loyalty {c.traits.loyalty},
                ambition {c.traits.ambition}, honesty {c.traits.honesty}. True motivator: {m.name} (
                {m.description.toLowerCase()}). Talents:{' '}
                {c.talents.map((t) => OFFICE_TITLE[t]).join(', ')}.
              </li>
            );
          })}
        </ul>
        <div className="actions">
          <button type="button" className="primary" onClick={onNew}>
            Rule again
          </button>
          <button type="button" className="ghost" onClick={onQuit}>
            Title screen
          </button>
        </div>
      </div>
    </div>
  );
}

/** An order's label as the player gave it: slots filled, without its closing full stop. */
function quotedLabel(
  state: GameState,
  label: string | undefined,
  presenter: Character | undefined,
  clanId: string | undefined,
): string {
  return `"${fill(label ?? '?', state, presenter, clanId).replace(/[.\s]+$/, '')}"`;
}

/** One sentence for what an advisor really did with an order: misread, bent, and lied about. */
function notableLine(state: GameState, r: Resolution): string {
  const b = BRIEFINGS.find((x) => x.id === r.briefingId);
  const delegate = state.characters.find((c) => c.id === r.delegateId);
  const label = (id: string) => b?.options.find((o) => o.id === id)?.label;
  const clauses = [
    r.misunderstood &&
      `misunderstood ${quotedLabel(state, label(r.orderedOptionId), delegate, r.clanId)} and did ${quotedLabel(state, label(r.executedOptionId), delegate, r.clanId)}`,
    r.diverted && 'bent the order to serve themselves',
    r.lied && `told you it went well when it was a ${r.outcome}`,
  ].filter((c): c is string => Boolean(c));
  return `${clauses.join('; then ')}.`;
}
