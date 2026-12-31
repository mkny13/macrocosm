import { useEffect, useState } from 'react';
import { getStandingDirective, STANDING_DIRECTIVES } from '../../content/index.ts';
import {
  type Action,
  beatName,
  type Character,
  clanIdentity,
  clanName,
  describeFatigue,
  describeLevel,
  dossierOf,
  type GameState,
  getQuirk,
  MOTIVATOR_HINT,
  OFFICE_TITLE,
  officeTitle,
  type Treatment,
  tribalOfficeOf,
  yearOfState,
} from '../../engine/index.ts';

const shortDate = (state: GameState, turn: number) =>
  `${beatName({ ...state, turn })} y${yearOfState({ ...state, turn })}`;

import { hasModel } from '../../llm/sample.ts';
import { competenceWord } from './CouncilChat.tsx';
import { Portrait } from './Portrait.tsx';
import './AdvisorSheet.css';

const DOSSIER_SECTIONS: {
  key: 'reports' | 'exposures' | 'treatments' | 'whispers';
  title: string;
  empty: string;
}[] = [
  { key: 'reports', title: 'Reports', empty: 'No missions or threat reports on record.' },
  { key: 'exposures', title: 'Exposures', empty: 'Never caught lying or scheming.' },
  { key: 'treatments', title: 'Treatments', empty: 'No honors or rebukes recorded.' },
  { key: 'whispers', title: 'Whispers', empty: 'No warnings or accusations recorded.' },
];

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

/** Whether a departed advisor is the current reigning chief rather than an exile. */
export function isReigningChief(state: GameState, c: Character): boolean {
  return !c.alive && c.name === state.leaderName;
}

/** Office label for an advisor dossier or channel header. */
export function advisorOfficeLabel(state: GameState, c: Character): string {
  if (c.alive) return officeTitle(c.office);
  return isReigningChief(state, c)
    ? `Former ${officeTitle(c.office)} · Chief`
    : `Former ${officeTitle(c.office)} · Exiled`;
}

const departedTreatmentNote = (state: GameState, c: Character) =>
  isReigningChief(state, c) ? 'Reigning chief.' : 'In exile.';

const departedOrdersNote = (state: GameState, c: Character) =>
  isReigningChief(state, c)
    ? 'The chief does not hold standing orders.'
    : 'Exiled advisors cannot hold orders.';

/** Modal dossier. Only the opening council intro uses it; in play the dossier lives in an
 * AdvisorChannel tab beside the camp. */
export function AdvisorSheet({
  onClose,
  ...rest
}: Parameters<typeof AdvisorDossier>[0] & { onClose: () => void }) {
  const { state, c } = rest;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-backdrop">
      <button
        type="button"
        className="sheet-dismiss"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${c.name}, ${advisorOfficeLabel(state, c)}`}
        data-testid="advisor"
      >
        <button type="button" className="ghost small close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <AdvisorDossier {...rest} />
      </div>
    </div>
  );
}

/** The dossier for one advisor: your impressions, your history with them, how to treat them. */
export function AdvisorDossier({
  state,
  c,
  onTreat,
  dispatch,
  onIssueStanding,
  onRevokeStanding,
  onTalk,
}: {
  state: GameState;
  c: Character;
  onTreat: (t: Treatment) => void;
  dispatch?: (action: Action) => void;
  onIssueStanding?: (directiveId: string, target?: string) => void;
  onRevokeStanding?: (id: string) => void;
  /** Opens an audience with this advisor. Offered only when a model is present. */
  onTalk?: (advisorId: string) => void;
}) {
  const [armed, setArmed] = useState(false);
  const [pendingDirectiveId, setPendingDirectiveId] = useState<string>('');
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
  const dossier = dossierOf(state, c.id);
  const canAct = state.attention > 0;
  const talkFirst = hasModel() && c.alive;

  const handleIssue = (directiveId: string, target?: string) => {
    if (onIssueStanding) {
      onIssueStanding(directiveId, target);
    } else if (dispatch) {
      dispatch({ type: 'issueStanding', holderId: c.id, directiveId, target });
    }
  };

  const handleRevoke = (id: string) => {
    if (onRevokeStanding) {
      onRevokeStanding(id);
    } else if (dispatch) {
      dispatch({ type: 'revokeStanding', id });
    }
  };

  const holderOrders = (state.standing ?? []).filter((o) => o.holderId === c.id);
  const atCap = holderOrders.length >= 2;
  const isDuplicate = (directiveId: string) =>
    holderOrders.some((o) => o.directiveId === directiveId);
  const officeDirectives = STANDING_DIRECTIVES.filter(
    (d) => c.office !== undefined && d.offices.includes(tribalOfficeOf(c.office)),
  );
  const otherLiving = state.characters.filter((ch) => ch.alive && ch.id !== c.id);
  const pendingDirective = pendingDirectiveId
    ? officeDirectives.find((d) => d.id === pendingDirectiveId)
    : undefined;

  return (
    <>
      <div className="sheet-head">
        <Portrait c={c} size={96} />
        <div>
          <h2>{c.name}</h2>
          <div className="muted">{advisorOfficeLabel(state, c)}</div>
          <div className="muted small">
            Standing {describeLevel(c.power, ['minor', 'respected', 'powerful', 'dominant'])} ·
            regards you {c.favor > 20 ? 'warmly' : c.favor < -20 ? 'coldly' : 'neutrally'}
            {c.fear > 40 ? ', and fears you' : ''}
          </div>
          <div className="muted small">
            Carrying {c.load} matter{c.load === 1 ? '' : 's'} · {describeFatigue(c)}
          </div>
          <div className="muted small">Bearing: {MOTIVATOR_HINT[c.motivator]}</div>
          {c.perceived.quirks && c.perceived.quirks.length > 0 && (
            <div className="muted small" data-testid="advisor-quirks">
              Quirks & Demeanor:{' '}
              {c.perceived.quirks
                .map((q) => {
                  const def = getQuirk(q);
                  return `${def.label} (${def.hint})`;
                })
                .join(' · ')}
            </div>
          )}
          {c.perceived.talents.length > 0 && (
            <div className="muted small" data-testid="revealed-talents">
              Revealed talent: {c.perceived.talents.map((t) => OFFICE_TITLE[t]).join(', ')}
            </div>
          )}
          {dossier.demeanor && (
            <div className="muted small" data-testid="advisor-demeanor">
              At the fire: {dossier.demeanor}
            </div>
          )}
          {dossier.demeanour && (
            <div className="muted small" data-testid="advisor-strain">
              Demeanour: {dossier.demeanour}
            </div>
          )}
        </div>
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
      {talkFirst && (
        <div className="speak-with">
          <button type="button" className="primary" onClick={() => onTalk?.(c.id)}>
            Speak with {c.name}
          </button>
        </div>
      )}
      <div className="treat">
        {c.alive ? (
          <>
            {TREATMENTS.map(({ t, label, title }) =>
              t === 'banish' ? (
                <button
                  key={t}
                  type="button"
                  className={armed ? 'danger small' : 'ghost small'}
                  disabled={!canAct}
                  title={title}
                  onClick={() => (armed ? onTreat(t) : setArmed(true))}
                >
                  {armed ? 'Confirm banish' : `${label} · 1 attention`}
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
                  {label} · 1 attention
                </button>
              ),
            )}
            {!canAct && <span className="muted small">No attention left this season.</span>}
          </>
        ) : (
          <span className="muted small">{departedTreatmentNote(state, c)}</span>
        )}
      </div>
      <section className="standing-section" data-testid="standing-orders">
        <h3>Standing orders</h3>
        {c.alive ? (
          <>
            {holderOrders.length === 0 ? (
              <p className="muted small empty">No standing orders in place.</p>
            ) : (
              <ul className="standing-orders-list">
                {holderOrders.map((order) => {
                  let directiveLabel = order.directiveId;
                  try {
                    directiveLabel = getStandingDirective(order.directiveId).label;
                  } catch {}
                  const target = order.target
                    ? state.characters.find((ch) => ch.id === order.target)
                    : undefined;
                  const clanTarget = order.target ? clanIdentity(state, order.target) : undefined;
                  return (
                    <li
                      key={order.id}
                      className="standing-order-item"
                      data-testid="standing-order-item"
                    >
                      <div className="standing-order-info">
                        <span className="standing-order-label">
                          <strong>{directiveLabel}</strong>
                          {target && (
                            <span className="standing-order-target"> · Watching {target.name}</span>
                          )}
                          {clanTarget && (
                            <span className="standing-order-target"> · With {clanTarget.name}</span>
                          )}
                        </span>
                        <span className="standing-order-since muted small">
                          Since {shortDate(state, order.since)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="ghost small revoke-btn"
                        aria-label={`Revoke ${directiveLabel}`}
                        onClick={() => handleRevoke(order.id)}
                      >
                        Revoke
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="give-standing">
              <h4>Give a standing order</h4>
              {atCap ? (
                <p className="muted small">At capacity (maximum 2 standing orders).</p>
              ) : (
                <>
                  <div className="standing-control-row">
                    <select
                      id="standing-order-select"
                      aria-label="Give a standing order"
                      className="standing-select"
                      value={pendingDirectiveId}
                      disabled={atCap}
                      onChange={(e) => {
                        const dirId = e.target.value;
                        if (!dirId) return;
                        const def = officeDirectives.find((d) => d.id === dirId);
                        if (
                          def?.target === 'character' ||
                          (def?.target === 'clan' && state.clans.met.length > 0)
                        ) {
                          setPendingDirectiveId(dirId);
                        } else {
                          handleIssue(dirId);
                          setPendingDirectiveId('');
                        }
                      }}
                    >
                      <option value="">Choose an order…</option>
                      {officeDirectives.map((d) => {
                        const dup = isDuplicate(d.id);
                        const noTargets = d.target === 'character' && otherLiving.length === 0;
                        const disabled = atCap || dup || noTargets;
                        return (
                          <option key={d.id} value={d.id} disabled={disabled}>
                            {d.label}
                            {dup ? ' (Active)' : noTargets ? ' (No other advisors)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {pendingDirective && pendingDirective.target === 'clan' && (
                    <div className="target-picker" data-testid="target-picker">
                      <span className="muted small">Keep the peace with which clan:</span>
                      <div className="target-picker-options">
                        {state.clans.met.map((id) => (
                          <button
                            key={id}
                            type="button"
                            className="ghost small"
                            onClick={() => {
                              handleIssue(pendingDirective.id, id);
                              setPendingDirectiveId('');
                            }}
                          >
                            {clanName(state, id)}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => {
                            handleIssue(pendingDirective.id);
                            setPendingDirectiveId('');
                          }}
                        >
                          Strangers in general
                        </button>
                        <button
                          type="button"
                          className="ghost small cancel"
                          onClick={() => setPendingDirectiveId('')}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {pendingDirective && pendingDirective.target === 'character' && (
                    <div className="target-picker" data-testid="target-picker">
                      <span className="muted small">Watch which advisor:</span>
                      <div className="target-picker-options">
                        {otherLiving.map((other) => (
                          <button
                            key={other.id}
                            type="button"
                            className="ghost small"
                            onClick={() => {
                              handleIssue(pendingDirective.id, other.id);
                              setPendingDirectiveId('');
                            }}
                          >
                            {other.name}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="ghost small cancel"
                          onClick={() => setPendingDirectiveId('')}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          <p className="muted small empty">{departedOrdersNote(state, c)}</p>
        )}
      </section>
      <h3>What you remember</h3>
      <div className="dossier-groups">
        <section className="dossier-section" data-testid="advisor-memories">
          <h4>Known Memories</h4>
          {c.memories.length === 0 ? (
            <p className="muted small empty">No debts or grudges held.</p>
          ) : (
            <ul className="memory">
              {c.memories.map((m) => (
                <li key={m.id}>
                  <span className="kind">{shortDate(state, m.turn)}</span>
                  <span className="entry-text">{m.summary}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        {DOSSIER_SECTIONS.map(({ key, title, empty }) => {
          const entries = dossier[key];
          return (
            <section key={key} className="dossier-section" data-testid={`dossier-${key}`}>
              <h4>{title}</h4>
              {entries.length === 0 ? (
                <p className="muted small empty">{empty}</p>
              ) : (
                <ul className="memory">
                  {entries.map((entry) => (
                    <li key={`${entry.turn}-${entry.kind ?? ''}-${entry.text}`}>
                      <span className="kind">{shortDate(state, entry.turn)}</span>
                      <span className="entry-text">{entry.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
