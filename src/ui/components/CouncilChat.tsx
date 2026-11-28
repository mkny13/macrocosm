import { useEffect, useRef, useState } from 'react';
import { getBriefing, getTech } from '../../content/index.ts';
import {
  type Action,
  type Character,
  describeLevel,
  fill,
  type GameState,
  type LogEntry,
  OFFICE_TITLE,
  presenterOf,
  SEASONS,
  seasonOf,
  settledOnlyByOptions,
  yearOf,
} from '../../engine/index.ts';
import type { FreeOrder } from '../../llm/audience.ts';
import type { IconName } from '../icons.generated.ts';
import { Icon } from './Icon.tsx';
import { LeaderPortrait, Portrait } from './Portrait.tsx';
import { SetPiece } from './SetPiece.tsx';

// The council chamber as a conversation: past seasons scroll up, this season's matters wait
// at the bottom with their choices inline. Built so free-text speech can slot in later.

export const competenceWord = (v: number) =>
  describeLevel(v, ['seems inept', 'seems unremarkable', 'seems capable', 'seems gifted']);

const SYSTEM_ICON: Partial<Record<LogEntry['kind'], IconName>> = {
  census: 'tied-scroll',
  tech: 'open-book',
  coup: 'backstab',
  era: 'crown',
  court: 'crown',
};

export function CouncilChat({
  state,
  dispatch,
  onSelect,
  onTalk,
  ownCourses = [],
}: {
  state: GameState;
  dispatch: (a: Action) => void;
  onSelect: (id: string) => void;
  /** Set when Claude can voice the council: matters become situations to talk through. */
  onTalk?: (ids: string[]) => void;
  /** Matters the chief has settled their own way in talk this season. */
  ownCourses?: FreeOrder[];
}) {
  const end = useRef<HTMLDivElement>(null);
  const setPieceRef = useRef<HTMLDivElement>(null);
  const byId = (id?: string) => state.characters.find((c) => c.id === id);
  const history = state.log.map((e, n) => ({ e, n })).slice(-80);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the season, log, or set piece changes
  useEffect(() => {
    if (state.setPiece) {
      setPieceRef.current?.scrollIntoView?.({ block: 'start' });
    } else {
      end.current?.scrollIntoView?.({ block: 'end' });
    }
  }, [state.turn, state.log.length, state.setPiece?.stepIndex, Boolean(state.setPiece)]);

  return (
    <section className="chat" aria-label="Council">
      <header className="chat-head">
        <h2>Council</h2>
        <span className="muted small">
          Attention left: {'●'.repeat(state.attention)}
          {'○'.repeat(Math.max(0, 2 - state.attention))}
        </span>
      </header>
      <div className="feed">
        {history.map(({ e, n }) => (
          <LogMessage key={n} e={e} who={byId(e.characterId)} state={state} onSelect={onSelect} />
        ))}
        <div className="divider now">
          <span>
            Now: {SEASONS[seasonOf(state.turn)]}, year {yearOf(state.turn)}
          </span>
        </div>
        {state.setPiece && (
          <SetPiece ref={setPieceRef} state={state} dispatch={dispatch} onSelect={onSelect} />
        )}
        <Ventures state={state} dispatch={dispatch} onSelect={onSelect} />
        {state.pending.map((p) => (
          <BriefingThread
            key={p.instanceId}
            state={state}
            instanceId={p.instanceId}
            dispatch={dispatch}
            onSelect={onSelect}
            {...(onTalk ? { onTalk } : {})}
            own={ownCourses.find((o) => o.matterId === p.instanceId)}
          />
        ))}
        <div ref={end} />
      </div>
      <EndSeason
        state={state}
        settled={ownCourses.map((o) => o.matterId ?? '')}
        onEnd={() => dispatch({ type: 'endSeason' })}
      />
    </section>
  );
}

function LogMessage({
  e,
  who,
  state,
  onSelect,
}: {
  e: LogEntry;
  who: Character | undefined;
  state: GameState;
  onSelect: (id: string) => void;
}) {
  if (e.kind === 'season') {
    return e.text.endsWith('begins.') ? (
      <div className="divider">
        <span>{e.text.replace(' begins.', '')}</span>
      </div>
    ) : (
      <div className="sys">{e.text}</div>
    );
  }
  if (e.kind === 'court' && who && (e.text.includes('joins') || e.text.includes('steps forward'))) {
    return (
      <div className="msg from-advisor arrival card-arrival">
        <button
          type="button"
          className="avatar-btn"
          onClick={() => onSelect(who.id)}
          aria-label={`Open ${who.name}`}
        >
          <Portrait c={who} size={40} />
        </button>
        <div className="bubble arrival-bubble">
          <div className="speaker">
            <Icon name="crown" size={14} /> New Council Member · {OFFICE_TITLE[who.office]}
          </div>
          <strong>{e.text}</strong>
        </div>
      </div>
    );
  }

  const isArrival =
    e.kind === 'report' &&
    (e.text.includes('The band arrives at') || e.text.includes('arrives at'));
  const isMigrationReport = e.kind === 'report' && e.text.includes('led the band toward');
  const isDeparture = isMigrationReport && !e.text.toLowerCase().includes('fail');
  const presenter =
    state.characters.find((c) => c.office === 'huntmaster' && c.alive) ??
    state.characters.find((c) => c.alive);
  const speaker = who ?? (isArrival || isMigrationReport ? presenter : undefined);

  if ((e.kind === 'report' || e.kind === 'whisper' || e.kind === 'threat') && speaker) {
    const text =
      e.kind === 'report' ? e.text.replace(new RegExp(`^${speaker.name}: `), '') : e.text;

    let mismatchLine: string | null = null;
    if (isArrival && e.priorBelief) {
      const revealed = e.revealedTraits ?? state.world.believed[state.world.here]?.traits;
      if (revealed) {
        const diffs = (['game', 'water', 'shelter', 'danger'] as const).filter(
          (t) => e.priorBelief && e.priorBelief[t] !== revealed[t],
        );
        if (diffs.length > 0) {
          mismatchLine = `It is not what we were told: ${diffs.join(', ')}.`;
        }
      }
    }

    return (
      <div className={`msg from-advisor ${e.kind}${isArrival ? ' card-arrival' : ''}`}>
        <button
          type="button"
          className="avatar-btn"
          onClick={() => onSelect(speaker.id)}
          aria-label={`Open ${speaker.name}`}
        >
          <Portrait c={speaker} size={36} />
        </button>
        <div className="bubble">
          <div className="speaker">
            {speaker.name}
            {isDeparture && (
              <span className="tag">
                <Icon name="meeple" size={12} /> set out
              </span>
            )}
            {isArrival && (
              <span className="tag">
                <Icon name="campfire" size={12} /> arrived
              </span>
            )}
            {e.kind === 'whisper' && (
              <span className="tag">
                <Icon name="hood" size={12} /> whispers
              </span>
            )}
            {e.kind === 'threat' && (
              <span className="tag danger">
                <Icon name="crossed-swords" size={12} /> raid
              </span>
            )}
          </div>
          <div>{text}</div>
          {mismatchLine && (
            <div className="mismatch-line">
              <em>{mismatchLine}</em>
            </div>
          )}
        </div>
      </div>
    );
  }
  const icon = SYSTEM_ICON[e.kind];
  const text =
    e.kind === 'tech' ? e.text.replace(/: ([\w-]+)\.$/, (_, id) => `: ${techName(id)}.`) : e.text;
  return (
    <div className={`sys card-${e.kind}`}>
      {who ? (
        <button
          type="button"
          className="avatar-btn"
          onClick={() => onSelect(who.id)}
          aria-label={`Open ${who.name}`}
        >
          <Portrait c={who} size={24} badge={false} />
        </button>
      ) : (
        icon && <Icon name={icon} size={16} />
      )}{' '}
      {text}
    </div>
  );
}

function techName(id: string) {
  try {
    return getTech(id).name;
  } catch {
    return id;
  }
}

/**
 * Ventures the chief began in talk. Only what the chief can know is shown: who holds it, since
 * when, and the last word that came back (true progress stays hidden, like every other truth).
 */
function Ventures({
  state,
  dispatch,
  onSelect,
}: {
  state: GameState;
  dispatch: (a: Action) => void;
  onSelect: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const list = (state.ventures ?? []).filter(
    (v) => v.status === 'active' || v.ended === state.turn - 1,
  );
  if (!list.length) return null;
  const lastWord = (id: string) =>
    [...state.log].reverse().find((e) => e.venture === id && e.kind === 'report')?.text;
  return (
    <div className="ventures" data-testid="ventures">
      <div className="reply-label">Your ventures</div>
      {list.map((v) => {
        const holder = state.characters.find((c) => c.id === v.holderId);
        const word = lastWord(v.id);
        return (
          <div key={v.id} className="venture">
            {holder && (
              <button
                type="button"
                className="avatar-btn"
                onClick={() => onSelect(holder.id)}
                aria-label={`Open ${holder.name}`}
              >
                <Portrait c={holder} size={28} badge={false} />
              </button>
            )}
            <div>
              <strong>{v.title}</strong>
              <span className="muted small">
                {' '}
                ·{' '}
                {v.status === 'active'
                  ? `${holder?.name ?? 'Someone'}, since ${SEASONS[seasonOf(v.since)]} of year ${yearOf(v.since)}`
                  : v.status === 'done'
                    ? 'done'
                    : v.status === 'failed'
                      ? 'failed'
                      : 'dropped'}
              </span>
              {word && <p className="small muted">{word}</p>}
              {v.status === 'active' &&
                (confirm === v.id ? (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      dispatch({ type: 'dropVenture', id: v.id });
                      setConfirm(null);
                    }}
                  >
                    Yes, call it off
                  </button>
                ) : (
                  <button type="button" className="link" onClick={() => setConfirm(v.id)}>
                    Call it off
                  </button>
                ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BriefingThread({
  state,
  instanceId,
  dispatch,
  onSelect,
  onTalk,
  own,
}: {
  state: GameState;
  instanceId: string;
  dispatch: (a: Action) => void;
  onSelect: (id: string) => void;
  onTalk?: (ids: string[]) => void;
  own?: FreeOrder | undefined;
}) {
  const p = state.pending.find((x) => x.instanceId === instanceId);
  const order = state.orders.find((o) => o.instanceId === instanceId);
  const [optionId, setOptionId] = useState<string | null>(order?.optionId ?? null);
  const [delegateId, setDelegateId] = useState<string | null>(order?.delegateId ?? null);
  const [editing, setEditing] = useState(!order);
  const [plain, setPlain] = useState(false);
  // An order can also arrive from outside this thread (an audience); show it when it does.
  // biome-ignore lint/correctness/useExhaustiveDependencies: sync only when the order itself changes
  useEffect(() => {
    if (!order) return;
    setOptionId(order.optionId);
    setDelegateId(order.delegateId);
    setEditing(false);
  }, [order?.optionId, order?.delegateId]);
  if (!p) return null;
  const b = getBriefing(p.briefingId);
  const options = p.options ?? b.options;
  const presenter = presenterOf(state, b);
  const council = state.characters.filter((c) => c.alive);
  const opt = options.find((o) => o.id === optionId);
  const delegate = council.find((c) => c.id === (order?.delegateId ?? delegateId));
  const ordered = options.find((o) => o.id === order?.optionId);
  // With voices, a matter is a situation to talk through, not a menu; the menu stays one tap away.
  const situation = !!onTalk && !p.candidates && !settledOnlyByOptions(b) && !plain;
  const ownBy = own ? council.find((c) => c.id === own.advisorId) : undefined;

  const choose = (id: string) => {
    setOptionId(id);
    const o = options.find((x) => x.id === id);
    const natural =
      council.find((c) => c.office === o?.delegates[0]) ??
      council.find((c) => o?.delegates.includes(c.office)) ??
      council[0];
    setDelegateId(natural?.id ?? null);
  };

  return (
    <div className="briefing-thread" data-testid="briefing">
      <div className="msg from-advisor briefing">
        {presenter && (
          <button
            type="button"
            className="avatar-btn"
            onClick={() => onSelect(presenter.id)}
            aria-label={`Open ${presenter.name}`}
          >
            <Portrait c={presenter} size={36} />
          </button>
        )}
        <div className="bubble">
          <div className="speaker">
            {presenter?.name ?? 'The council'}{' '}
            <span className="muted">· {presenter ? OFFICE_TITLE[presenter.office] : ''}</span>
          </div>
          <h3>{fill(b.title, state)}</h3>
          <p>{fill(b.body, state, presenter)}</p>
        </div>
      </div>

      {p.candidates && p.candidates.length > 0 ? (
        <div className="reply" data-testid="appointment-choices">
          <div className="reply-label">Choose a candidate</div>
          <div className="choices">
            {p.candidates.map((cand) => (
              <button
                type="button"
                aria-pressed={optionId === cand.id}
                key={cand.id}
                className={
                  optionId === cand.id
                    ? 'choice chosen candidate-choice'
                    : 'choice candidate-choice'
                }
                onClick={() => setOptionId(cand.id)}
              >
                <div>
                  <strong>{cand.name}</strong>
                  <span className="muted" style={{ display: 'block', fontSize: '0.85em' }}>
                    Backed by {cand.backer.name} · {cand.impressions.join(', ')}
                  </span>
                </div>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="primary"
            disabled={!optionId}
            onClick={() => {
              if (!optionId) return;
              dispatch({ type: 'appoint', instanceId, candidateId: optionId });
            }}
          >
            Appoint to office
          </button>
        </div>
      ) : own && !order ? (
        <div className="msg from-you" data-testid="own-course">
          <div className="bubble you">
            <div className="speaker">You</div>"{own.instructions}" {ownBy?.name ?? 'They'} will see
            to it your way.
            {presenter && (
              <button type="button" className="link" onClick={() => onTalk?.([presenter.id])}>
                Talk again
              </button>
            )}
          </div>
          <LeaderPortrait seed={state.leaderName} size={36} />
        </div>
      ) : situation && !order ? (
        <div className="reply" data-testid="situation">
          <div className="reply-label">What will you do?</div>
          <button
            type="button"
            className="primary"
            onClick={() => onTalk?.(presenter ? [presenter.id] : [])}
          >
            Speak to {presenter ? presenter.name : 'the council'}
          </button>
          <button type="button" className="link" onClick={() => setPlain(true)}>
            Give a plain order instead
          </button>
        </div>
      ) : order && !editing && ordered && delegate ? (
        <div className="msg from-you">
          <div className="bubble you">
            <div className="speaker">You</div>"{fill(ordered.label, state)}" {delegate.name} will
            see to it.
            <button type="button" className="link" onClick={() => setEditing(true)}>
              Change
            </button>
          </div>
          <LeaderPortrait seed={state.leaderName} size={36} />
        </div>
      ) : (
        <div className="reply">
          <div className="reply-label">Your decision</div>
          <div className="choices">
            {options.map((o) => (
              <button
                type="button"
                aria-pressed={optionId === o.id}
                key={o.id}
                className={optionId === o.id ? 'choice chosen' : 'choice'}
                onClick={() => choose(o.id)}
              >
                {fill(o.label, state)}
              </button>
            ))}
          </div>
          {opt && (
            <>
              <div className="reply-label">Entrust it to</div>
              <div className="delegates">
                {council.map((c) => {
                  const isPrimaryVacant = !council.some((adv) => adv.office === opt.delegates[0]);
                  const fit =
                    opt.delegates[0] === c.office
                      ? 'natural fit'
                      : isPrimaryVacant
                        ? 'out of their depth'
                        : opt.delegates.includes(c.office)
                          ? 'can do it'
                          : 'out of their depth';
                  return (
                    <button
                      type="button"
                      aria-pressed={delegateId === c.id}
                      key={c.id}
                      className={delegateId === c.id ? 'delegate chosen' : 'delegate'}
                      onClick={() => setDelegateId(c.id)}
                    >
                      <Portrait c={c} size={32} badge={false} />
                      <span>
                        <strong>{c.name}</strong>
                        <span className="muted">
                          {fit}, {competenceWord(c.perceived.competence)} · carrying {c.load} matter
                          {c.load === 1 ? '' : 's'}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <button
            type="button"
            className="primary"
            disabled={!optionId || !delegateId}
            onClick={() => {
              if (!optionId || !delegateId) return;
              dispatch({ type: 'order', order: { instanceId, optionId, delegateId } });
              setEditing(false);
            }}
          >
            Give the order
          </button>
        </div>
      )}
    </div>
  );
}

function EndSeason({
  state,
  settled,
  onEnd,
}: {
  state: GameState;
  settled: string[];
  onEnd: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const unansweredMatters = state.pending.filter(
    (p) =>
      !p.candidates &&
      !settled.includes(p.instanceId) &&
      !state.orders.some((o) => o.instanceId === p.instanceId),
  );
  const pendingAppointments = state.pending.filter((p) => p.candidates && p.candidates.length > 0);
  const needsConfirm = unansweredMatters.length > 0 || pendingAppointments.length > 0;
  const isSetPieceActive = Boolean(state.setPiece);

  const warnParts: string[] = [];
  if (isSetPieceActive) {
    warnParts.push(
      'The Great Hunt requires your command. Resolve the hunt before the season can end.',
    );
  } else {
    if (unansweredMatters.length > 0) {
      warnParts.push(
        `${unansweredMatters.length} matter${unansweredMatters.length > 1 ? 's' : ''} still await your word. Your advisors will act on their own, and gain standing for it.`,
      );
    }
    if (pendingAppointments.length > 0) {
      warnParts.push(
        `${pendingAppointments.length} appointment${pendingAppointments.length > 1 ? 's remain' : ' remains'} unmade; the office${pendingAppointments.length > 1 ? 's' : ''} will stay vacant.`,
      );
    }
  }

  return (
    <footer className="chat-foot">
      {(isSetPieceActive || (needsConfirm && confirm)) && (
        <p className="warn">{warnParts.join(' ')}</p>
      )}
      <button
        type="button"
        className={needsConfirm && !confirm && !isSetPieceActive ? 'secondary' : 'primary'}
        data-testid={needsConfirm && !confirm ? undefined : 'end-season'}
        disabled={isSetPieceActive}
        title={
          isSetPieceActive ? 'Resolve the active set piece before ending the season.' : undefined
        }
        onClick={() => {
          if (isSetPieceActive) return;
          if (needsConfirm && !confirm) return setConfirm(true);
          setConfirm(false);
          onEnd();
        }}
      >
        {needsConfirm && confirm
          ? unansweredMatters.length > 0
            ? 'Let them decide. End the season.'
            : 'Leave vacant. End the season.'
          : 'End the season'}
      </button>
    </footer>
  );
}
