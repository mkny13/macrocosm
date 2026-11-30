import { useState } from 'react';
import { type Action, type GameState, SEASONS, seasonOf, yearOf } from '../../engine/index.ts';
import { Portrait } from './Portrait.tsx';
import './Ventures.css';

/**
 * Ventures the chief began in talk (#155). Only what the chief can know is shown: who holds it,
 * since when, and the last word that came back. True progress stays hidden, like every truth.
 */
export function Ventures({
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
    (v) => v.status === 'active' || (v.ended !== undefined && v.ended >= state.turn - 1),
  );
  if (!list.length) return null;
  const lastWord = (id: string) =>
    [...state.log].reverse().find((e) => e.venture === id && e.kind === 'report')?.text;
  const ended = { done: 'done', failed: 'failed', dropped: 'dropped' } as const;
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
                {' · '}
                {v.status === 'active'
                  ? `${holder?.name ?? 'Someone'}, since ${SEASONS[seasonOf(v.since)]} of year ${yearOf(v.since)}`
                  : ended[v.status]}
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
