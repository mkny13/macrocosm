import { useEffect, useState } from 'react';
import {
  type Character,
  describeFatigue,
  describeLevel,
  dossierOf,
  type GameState,
  getQuirk,
  MOTIVATOR_HINT,
  OFFICE_TITLE,
  SEASONS,
  seasonOf,
  type Treatment,
  yearOf,
} from '../../engine/index.ts';
import { competenceWord } from './CouncilChat.tsx';
import { Portrait } from './Portrait.tsx';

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

/** Dossier for one advisor: your impressions, your history with them, and how to treat them. */
export function AdvisorSheet({
  state,
  c,
  onTreat,
  onClose,
}: {
  state: GameState;
  c: Character;
  onTreat: (t: Treatment) => void;
  onClose: () => void;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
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
        aria-label={`${c.name}, ${c.alive ? OFFICE_TITLE[c.office] : `Former ${OFFICE_TITLE[c.office]} · Exiled`}`}
        data-testid="advisor"
      >
        <button type="button" className="ghost small close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <div className="sheet-head">
          <Portrait c={c} size={96} />
          <div>
            <h2>{c.name}</h2>
            <div className="muted">
              {c.alive ? OFFICE_TITLE[c.office] : `Former ${OFFICE_TITLE[c.office]} · Exiled`}
            </div>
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
              {!canAct && <span className="muted small">No attention left this season.</span>}
            </>
          ) : (
            <span className="muted small">In exile.</span>
          )}
        </div>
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
                    <span className="kind">
                      {SEASONS[seasonOf(m.turn)]} y{yearOf(m.turn)}
                    </span>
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
                        <span className="kind">
                          {SEASONS[seasonOf(entry.turn)]} y{yearOf(entry.turn)}
                        </span>
                        <span className="entry-text">{entry.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
