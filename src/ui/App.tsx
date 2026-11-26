import { useState } from 'react';
import { BRIEFINGS, getBriefing, getTech } from '../content/index.ts';
import {
  AGENDA_HINT,
  type Character,
  describeLevel,
  fill,
  type GameState,
  type LogEntry,
  OFFICE_TITLE,
  presenterOf,
  type Resources,
  SEASONS,
  seasonOf,
  type Treatment,
  yearOf,
} from '../engine/index.ts';
import { useGame } from './store.ts';

type Tab = 'briefings' | 'council' | 'chronicle';

export function App() {
  const { state, dispatch, start, quit } = useGame();
  const [tab, setTab] = useState<Tab>('briefings');
  if (!state) return <Title onStart={start} />;
  if (state.status.kind !== 'playing')
    return <GameOver state={state} onNew={() => start()} onQuit={quit} />;

  return (
    <div className="app">
      <Header state={state} onQuit={quit} />
      <nav className="tabs" aria-label="Sections">
        {(['briefings', 'council', 'chronicle'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            className={tab === t ? 'tab active' : 'tab'}
            onClick={() => setTab(t)}
          >
            {t === 'briefings'
              ? `Briefings (${state.pending.length})`
              : t[0]?.toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>
      <main className="columns" data-tab={tab}>
        <section className="col col-briefings" aria-label="Briefings">
          <h2>Before you this season</h2>
          {state.pending.map((p) => (
            <BriefingCard
              key={p.instanceId}
              state={state}
              instanceId={p.instanceId}
              dispatch={dispatch}
            />
          ))}
          <EndSeason state={state} onEnd={() => dispatch({ type: 'endSeason' })} />
        </section>
        <section className="col col-council" aria-label="Council">
          <h2>Your council</h2>
          <p className="hint">
            Attention left this season:{' '}
            <strong>
              {'●'.repeat(state.attention)}
              {'○'.repeat(Math.max(0, 2 - state.attention))}
            </strong>
            . What you know of them is only what you have seen.
          </p>
          {state.characters
            .filter((c) => c.alive)
            .map((c) => (
              <CouncilCard
                key={c.id}
                c={c}
                canAct={state.attention > 0}
                onTreat={(t) => dispatch({ type: 'treat', characterId: c.id, treatment: t })}
              />
            ))}
          <Techs state={state} />
        </section>
        <section className="col col-chronicle" aria-label="Chronicle">
          <h2>Chronicle</h2>
          <Chronicle state={state} />
        </section>
      </main>
    </div>
  );
}

function Title({ onStart }: { onStart: (seed?: number) => void }) {
  const [seed, setSeed] = useState('');
  return (
    <div className="title">
      <h1>Macrocosm</h1>
      <p className="tagline">
        You do not move armies. You choose who does, and you hear what they choose to tell you.
      </p>
      <div className="paper">
        <p>
          You lead a small tribe. Each season your four advisors bring you matters to decide. You
          choose what is done and who does it. They may misunderstand you, fail you, bend your
          orders to their own ends, or lie about how it went. Treat them well or badly; either has a
          price. The winter count reveals the truth, sometimes.
        </p>
        <p>
          <strong>Goal:</strong> grow to {110} people and unite the clans into a chiefdom. Don't
          starve, don't scatter, don't get overthrown.
        </p>
        <button
          type="button"
          className="primary"
          onClick={() => onStart(seed ? Number(seed) : undefined)}
        >
          Begin
        </button>
        <label className="seed">
          Seed (optional, to replay a world):{' '}
          <input
            inputMode="numeric"
            value={seed}
            onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))}
          />
        </label>
      </div>
    </div>
  );
}

const RES_LABEL: Record<keyof Resources, string> = {
  food: 'Food',
  population: 'People',
  warriors: 'Warriors',
  cohesion: 'Cohesion',
  knowledge: 'Lore',
};

function Header({ state, onQuit }: { state: GameState; onQuit: () => void }) {
  return (
    <header className="header">
      <div>
        <h1 className="brand">Macrocosm</h1>
        <div className="sub">
          {state.leaderName} of {state.tribeName} · {SEASONS[seasonOf(state.turn)]}, year{' '}
          {yearOf(state.turn)}
        </div>
      </div>
      <dl
        className="resources"
        title="As reported to you. The winter count may tell a different story."
      >
        {(Object.keys(RES_LABEL) as (keyof Resources)[]).map((k) => (
          <div key={k}>
            <dt>{RES_LABEL[k]}</dt>
            <dd>{state.believed[k]}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="ghost small" onClick={onQuit}>
        Abandon
      </button>
    </header>
  );
}

function competenceWord(v: number) {
  return describeLevel(v, ['seems inept', 'seems unremarkable', 'seems capable', 'seems gifted']);
}

function BriefingCard({
  state,
  instanceId,
  dispatch,
}: {
  state: GameState;
  instanceId: string;
  dispatch: ReturnType<typeof useGame>['dispatch'];
}) {
  const p = state.pending.find((x) => x.instanceId === instanceId);
  const order = state.orders.find((o) => o.instanceId === instanceId);
  const b = p ? getBriefing(p.briefingId) : undefined;
  const [optionId, setOptionId] = useState<string | null>(order?.optionId ?? null);
  const [delegateId, setDelegateId] = useState<string | null>(order?.delegateId ?? null);
  if (!p || !b) return null;
  const presenter = presenterOf(state, b);
  const council = state.characters.filter((c) => c.alive);
  const opt = b.options.find((o) => o.id === optionId);

  const choose = (id: string) => {
    setOptionId(id);
    const o = b.options.find((x) => x.id === id);
    const natural = council.find((c) => c.office === o?.delegates[0]);
    if (natural) setDelegateId(natural.id);
  };

  return (
    <article className={order ? 'paper briefing ordered' : 'paper briefing'} data-testid="briefing">
      <h3>{fill(b.title, state)}</h3>
      <div className="from">
        From {presenter?.name ?? 'the council'}, {presenter ? OFFICE_TITLE[presenter.office] : ''}
      </div>
      <p>{fill(b.body, state, presenter)}</p>
      <fieldset>
        <legend>Your decision</legend>
        {b.options.map((o) => (
          <label key={o.id} className={optionId === o.id ? 'option chosen' : 'option'}>
            <input
              type="radio"
              name={instanceId}
              checked={optionId === o.id}
              onChange={() => choose(o.id)}
            />
            {fill(o.label, state)}
          </label>
        ))}
      </fieldset>
      {opt && (
        <fieldset>
          <legend>Entrust it to</legend>
          <div className="delegates">
            {council.map((c) => {
              const fit =
                opt.delegates[0] === c.office
                  ? 'natural fit'
                  : opt.delegates.includes(c.office)
                    ? 'can do it'
                    : 'out of their depth';
              return (
                <label key={c.id} className={delegateId === c.id ? 'option chosen' : 'option'}>
                  <input
                    type="radio"
                    name={`${instanceId}-d`}
                    checked={delegateId === c.id}
                    onChange={() => setDelegateId(c.id)}
                  />
                  <span>
                    <strong>{c.name}</strong>{' '}
                    <span className="muted">
                      ({OFFICE_TITLE[c.office]}, {fit}, {competenceWord(c.perceived.competence)})
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={!optionId || !delegateId}
          onClick={() =>
            optionId &&
            delegateId &&
            dispatch({ type: 'order', order: { instanceId, optionId, delegateId } })
          }
        >
          {order ? 'Change order' : 'Give the order'}
        </button>
        {order && (
          <span className="stamp">
            Ordered: {state.characters.find((c) => c.id === order.delegateId)?.name} will see to it.
          </span>
        )}
      </div>
    </article>
  );
}

function EndSeason({ state, onEnd }: { state: GameState; onEnd: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const unanswered = state.pending.filter(
    (p) => !state.orders.some((o) => o.instanceId === p.instanceId),
  ).length;
  if (unanswered > 0 && !confirm)
    return (
      <div className="end">
        <button type="button" className="secondary" onClick={() => setConfirm(true)}>
          End the season
        </button>
      </div>
    );
  return (
    <div className="end">
      {unanswered > 0 && (
        <p className="warn">
          {unanswered} matter{unanswered > 1 ? 's' : ''} still await your word. Your advisors will
          act on their own, and gain standing for it.
        </p>
      )}
      <button
        type="button"
        className="primary"
        data-testid="end-season"
        onClick={() => {
          setConfirm(false);
          onEnd();
        }}
      >
        {unanswered > 0 ? 'Let them decide. End the season.' : 'End the season'}
      </button>
    </div>
  );
}

const TREATMENTS: { t: Treatment; label: string; title: string }[] = [
  { t: 'praise', label: 'Praise', title: 'Raises favor and loyalty, eases fear.' },
  { t: 'reward', label: 'Reward', title: 'Costs 10 food. Raises loyalty and their power.' },
  { t: 'rebuke', label: 'Rebuke', title: 'Instills fear in them and the council. Costs loyalty.' },
  {
    t: 'banish',
    label: 'Banish',
    title: 'Removes them. Everyone fears you more. A powerful exile may resist.',
  },
];

function CouncilCard({
  c,
  canAct,
  onTreat,
}: {
  c: Character;
  canAct: boolean;
  onTreat: (t: Treatment) => void;
}) {
  const [armed, setArmed] = useState(false);
  const p = c.perceived;
  const bars: [string, number, string][] = [
    ['Skill', p.competence, competenceWord(p.competence)],
    [
      'Loyalty',
      p.loyalty,
      describeLevel(p.loyalty, [
        'seems disloyal',
        'seems cool to you',
        'seems loyal',
        'seems devoted',
      ]),
    ],
    [
      'Ambition',
      p.ambition,
      describeLevel(p.ambition, [
        'seems content',
        'seems modest',
        'seems ambitious',
        'seems hungry',
      ]),
    ],
    [
      'Candor',
      p.honesty,
      describeLevel(p.honesty, ['seems a liar', 'seems guarded', 'seems candid', 'seems truthful']),
    ],
  ];
  return (
    <article className="paper council" data-testid="advisor">
      <div className="who">
        <strong>{c.name}</strong>
        <span className="muted">{OFFICE_TITLE[c.office]}</span>
      </div>
      <ul className="traits">
        {bars.map(([label, v, word]) => (
          <li key={label} title="Your impression, not the truth">
            <span className="tl">{label}</span>
            <span className="bar">
              <span style={{ width: `${v}%` }} />
            </span>
            <span className="tw">{word}</span>
          </li>
        ))}
      </ul>
      <div className="muted small">
        Standing {describeLevel(c.power, ['minor', 'respected', 'powerful', 'dominant'])} · regards
        you {c.favor > 20 ? 'warmly' : c.favor < -20 ? 'coldly' : 'neutrally'}
        {c.fear > 40 ? ', and fears you' : ''}
      </div>
      <div className="treat">
        {TREATMENTS.map(({ t, label, title }) =>
          t === 'banish' ? (
            <button
              key={t}
              type="button"
              className={armed ? 'danger small' : 'ghost small'}
              disabled={!canAct}
              title={title}
              onClick={() => (armed ? onTreat(t) : setArmed(true))}
              onBlur={() => setArmed(false)}
            >
              {armed ? 'Confirm banish' : label}
            </button>
          ) : (
            <button
              key={t}
              type="button"
              className="ghost small"
              disabled={!canAct}
              title={title}
              onClick={() => onTreat(t)}
            >
              {label}
            </button>
          ),
        )}
      </div>
    </article>
  );
}

function Techs({ state }: { state: GameState }) {
  if (state.techs.length === 0) return null;
  return (
    <div className="paper techs">
      <h3>What your people know</h3>
      <ul>
        {state.techs.map((t) => (
          <li key={t}>
            <strong>{getTech(t).name}</strong>: {getTech(t).description}
          </li>
        ))}
      </ul>
    </div>
  );
}

const KIND_LABEL: Record<LogEntry['kind'], string> = {
  report: 'Report',
  season: 'Season',
  census: 'Winter count',
  whisper: 'Whisper',
  court: 'Court',
  coup: 'Coup',
  era: 'History',
  tech: 'Discovery',
  threat: 'Raid',
};

function Chronicle({ state }: { state: GameState }) {
  const entries = state.log
    .map((e, n) => ({ e, n }))
    .reverse()
    .slice(0, 80);
  return (
    <ol className="chronicle">
      {entries.map(({ e, n }) => (
        <li key={n} className={`log ${e.kind}`}>
          <span className="kind">
            {KIND_LABEL[e.kind]} · {SEASONS[seasonOf(e.turn)]} y{yearOf(e.turn)}
          </span>
          {e.kind === 'tech'
            ? e.text.replace(/: ([\w-]+)\.$/, (_, id) => `: ${safeTech(id)}.`)
            : e.text}
        </li>
      ))}
    </ol>
  );
}

function safeTech(id: string) {
  try {
    return getTech(id).name;
  } catch {
    return id;
  }
}

function GameOver({
  state,
  onNew,
  onQuit,
}: {
  state: GameState;
  onNew: () => void;
  onQuit: () => void;
}) {
  const won = state.status.kind === 'won';
  const reason = state.status.kind === 'playing' ? '' : state.status.reason;
  const name = (id: string) => state.characters.find((c) => c.id === id)?.name ?? '?';
  const notable = state.resolutions.filter((r) => r.lied || r.diverted || r.misunderstood);
  return (
    <div className="title">
      <h1>{won ? 'A chiefdom is born' : 'The end of your rule'}</h1>
      <div className="paper">
        <p className="big">{reason}</p>
        <p className="muted">
          Year {yearOf(state.turn)} · seed {state.seed} · {state.resources.population} people
        </p>
        <h3>What really happened</h3>
        {notable.length === 0 ? (
          <p>Your advisors served you faithfully, as far as anyone knows.</p>
        ) : (
          <ul className="truth">
            {notable.map((r) => {
              const b = BRIEFINGS.find((x) => x.id === r.briefingId);
              const ordered = b?.options.find((o) => o.id === r.orderedOptionId)?.label;
              const did = b?.options.find((o) => o.id === r.executedOptionId)?.label;
              return (
                <li key={r.instanceId}>
                  <strong>
                    {SEASONS[seasonOf(r.turn)]} y{yearOf(r.turn)}, {name(r.delegateId)}:
                  </strong>{' '}
                  {r.misunderstood && (
                    <>
                      misunderstood "{ordered}" and did "{did}".{' '}
                    </>
                  )}
                  {r.diverted && <>bent the order to serve themselves. </>}
                  {r.lied && <>told you it went well; it was a {r.outcome}. </>}
                  {r.exposed ? <em>(you found out)</em> : <em>(you never knew)</em>}
                </li>
              );
            })}
          </ul>
        )}
        <h3>Who they really were</h3>
        <ul className="truth">
          {state.characters.map((c) => (
            <li key={c.id}>
              <strong>{c.name}</strong> ({OFFICE_TITLE[c.office]}
              {c.alive ? '' : ', gone'}): skill {c.traits.competence}, loyalty {c.traits.loyalty},
              ambition {c.traits.ambition}, honesty {c.traits.honesty}. Secretly{' '}
              {AGENDA_HINT[c.agenda]}.
            </li>
          ))}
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
