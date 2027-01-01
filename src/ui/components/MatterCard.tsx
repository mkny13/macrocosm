import { useEffect, useState } from 'react';
import { getBriefing, getIntent, INTENT_IDS, type IntentId } from '../../content/index.ts';
import {
  type Action,
  clanIdentity,
  describeLevel,
  fill,
  type GameState,
  OFFICE_TITLE,
  officeTitle,
  type Pending,
  parleyThread,
  presenterOf,
  sameSeat,
} from '../../engine/index.ts';
import { hasModel } from '../../llm/sample.ts';
import { CrisisMatter } from './CrisisMatter.tsx';
import { LeaderPortrait, Portrait } from './Portrait.tsx';
import { SettlingMatter } from './SettlingMatter.tsx';
import { SuccessionMatter } from './SuccessionMatter.tsx';
import { ThreadMatter } from './ThreadMatter.tsx';
import './MatterCard.css';

export const competenceWord = (v: number) =>
  describeLevel(v, ['seems inept', 'seems unremarkable', 'seems capable', 'seems gifted']);

/** One pending matter in the council: what is raised, and how the chief answers. With a model
 * present the chief answers by talking; the plain options wait behind a button (D-044). */
/** The thread a meet comes of, if any (#238). */
function ParleyLead({ state, p }: { state: GameState; p: Pending }) {
  const lead = parleyThread(state, p);
  if (!lead) return null;
  return (
    <p className="muted small" data-testid="parley-thread">
      This meet comes of: {lead.title}. At stake: {lead.stakes}
    </p>
  );
}

function speakLabel(state: GameState, p: Pending, presenterName?: string): string {
  if (!p.parley) return `Speak to ${presenterName ?? 'the council'}`;
  const clanId = p.parley.clanId;
  return `Face ${clanIdentity(state, clanId)?.chief.name ?? 'their chief'}`;
}

function orderKeyOf(order?: { optionId: string; delegateId: string; intent?: IntentId }): string {
  return order ? `${order.optionId}:${order.delegateId}:${order.intent ?? ''}` : '';
}

function formatOrderWhy(intent?: IntentId): string {
  return intent ? ` — why: ${getIntent(intent).label}` : '';
}

function IntentChips({
  intent,
  onChange,
}: {
  intent: IntentId | undefined;
  onChange: (next: IntentId | undefined) => void;
}) {
  return (
    <>
      <div className="reply-label">Why?</div>
      <div className="intent-chips" data-testid="intent-chips">
        {INTENT_IDS.map((id) => {
          const pressed = intent === id;
          return (
            <button
              type="button"
              key={id}
              aria-pressed={pressed}
              className={pressed ? 'intent-chip chosen' : 'intent-chip'}
              onClick={() => onChange(pressed ? undefined : id)}
            >
              {getIntent(id).label}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function MatterCard({
  state,
  instanceId,
  dispatch,
  onSelect,
  onTalk,
}: {
  state: GameState;
  instanceId: string;
  dispatch: (a: Action) => void;
  onSelect: (id: string) => void;
  /** Opens an audience with these advisors. */
  onTalk?: (advisorIds: string[]) => void;
}) {
  const p = state.pending.find((x) => x.instanceId === instanceId);
  const order = state.orders.find((o) => o.instanceId === instanceId);
  const [optionId, setOptionId] = useState<string | null>(order?.optionId ?? null);
  const [delegateId, setDelegateId] = useState<string | null>(order?.delegateId ?? null);
  const [intent, setIntent] = useState<IntentId | undefined>(order?.intent);
  // `changing` is only true after the chief chooses to change an order that already stands, so an
  // order given elsewhere (an audience) shows as an order, not as a decision still to make.
  const [changing, setChanging] = useState(false);
  const talkFirst = hasModel() && !p?.candidates?.length;
  const [plain, setPlain] = useState(false);
  const orderKey = orderKeyOf(order);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new order (from anywhere) resets the editing mode
  useEffect(() => {
    setChanging(false);
    if (orderKey) {
      setOptionId(order?.optionId ?? null);
      setDelegateId(order?.delegateId ?? null);
      setIntent(order?.intent);
    }
  }, [orderKey]);
  if (!p) return null;
  if (p.crisis) return <CrisisMatter state={state} p={p} dispatch={dispatch} />;
  if (p.succession) return <SuccessionMatter state={state} p={p} dispatch={dispatch} />;
  if (p.settling) return <SettlingMatter state={state} p={p} dispatch={dispatch} />;
  if (p.threadId)
    return (
      <ThreadMatter state={state} p={p} onSelect={onSelect} onTalk={onTalk} dispatch={dispatch} />
    );
  const b = getBriefing(p.briefingId);
  const options = p.options ?? b.options;
  const presenter = presenterOf(state, b);
  const leadNote = <ParleyLead state={state} p={p} />;
  const council = state.characters.filter((c) => c.alive);
  const opt = options.find((o) => o.id === optionId);
  const delegate = council.find((c) => c.id === (order?.delegateId ?? delegateId));
  const ordered = options.find((o) => o.id === order?.optionId);

  const choose = (id: string) => {
    setOptionId(id);
    const o = options.find((x) => x.id === id);
    const natural =
      council.find((c) => sameSeat(c.office, o?.delegates[0])) ??
      council.find((c) => o?.delegates.some((d) => sameSeat(c.office, d))) ??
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
            <span className="muted">· {presenter ? officeTitle(presenter.office) : ''}</span>
          </div>
          {p.composedText ? (
            <>
              <h3>{p.composedText.title}</h3>
              <p data-testid="matter-opening">{p.composedText.opening}</p>
              <p data-testid="matter-situation">{p.composedText.situation}</p>
              {leadNote}
            </>
          ) : (
            <>
              <h3>{fill(b.title, state, undefined, p.clanId)}</h3>
              <p>{fill(b.body, state, presenter, p.clanId)}</p>
              {leadNote}
            </>
          )}
        </div>
      </div>

      {(p.opinions ?? []).map((op) => {
        const adv = state.characters.find((c) => c.id === op.advisorId);
        if (!adv) return null;
        return (
          <div className="msg from-advisor opinion" data-testid="opinion" key={op.advisorId}>
            <button
              type="button"
              className="avatar-btn"
              onClick={() => onSelect(adv.id)}
              aria-label={`Open ${adv.name}`}
            >
              <Portrait c={adv} size={28} />
            </button>
            <div className="bubble">
              <div className="speaker">
                {adv.name} <span className="muted">· {officeTitle(adv.office)}</span>
              </div>
              <p>{op.text}</p>
            </div>
          </div>
        );
      })}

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
      ) : order && !changing && ordered && delegate ? (
        <div className="msg from-you">
          <div className="bubble you">
            <div className="speaker">You</div>"{fill(ordered.label, state, undefined, p.clanId)}"{' '}
            {delegate.name} will see to it.{formatOrderWhy(order.intent)}{' '}
            <button type="button" className="link" onClick={() => setChanging(true)}>
              Change
            </button>
          </div>
          <LeaderPortrait seed={state.leaderName} size={36} />
        </div>
      ) : talkFirst && !plain ? (
        <div className="reply matter-talk">
          <button
            type="button"
            className="primary"
            onClick={() => onTalk?.(presenter ? [presenter.id] : [])}
          >
            {speakLabel(state, p, presenter?.name)}
          </button>
          <button type="button" className="link" onClick={() => setPlain(true)}>
            Give a plain order instead
          </button>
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
                {fill(o.label, state, undefined, p.clanId)}
              </button>
            ))}
          </div>
          {opt && (
            <>
              <div className="reply-label">Entrust it to</div>
              <div className="delegates">
                {council.map((c) => {
                  const isPrimaryVacant = !council.some((adv) =>
                    sameSeat(adv.office, opt.delegates[0]),
                  );
                  const fit = sameSeat(opt.delegates[0], c.office)
                    ? 'natural fit'
                    : isPrimaryVacant
                      ? 'out of their depth'
                      : opt.delegates.some((d) => sameSeat(c.office, d))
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
          <IntentChips intent={intent} onChange={setIntent} />
          <button
            type="button"
            className="primary"
            disabled={!optionId || !delegateId}
            onClick={() => {
              if (!optionId || !delegateId) return;
              dispatch({
                type: 'order',
                order: { instanceId, optionId, delegateId, ...(intent ? { intent } : {}) },
              });
              setChanging(false);
            }}
          >
            Give the order
          </button>
        </div>
      )}
    </div>
  );
}
