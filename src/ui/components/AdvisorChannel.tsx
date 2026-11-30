import { useState } from 'react';
import { getBriefing } from '../../content/index.ts';
import {
  type Action,
  type Character,
  type GameState,
  OFFICE_TITLE,
  presenterOf,
  type Treatment,
} from '../../engine/index.ts';
import { hasModel } from '../../llm/sample.ts';
import { AdvisorDossier } from './AdvisorSheet.tsx';
import { Audience } from './Audience.tsx';
import { MatterCard } from './MatterCard.tsx';
import { Portrait } from './Portrait.tsx';
import './AdvisorChannel.css';

/** Matters this advisor raised that still wait for the chief's order. */
export function pendingMattersOf(state: GameState, id: string): string[] {
  return state.pending
    .filter((p) => {
      if (p.candidates?.length) return false;
      if (state.orders.some((o) => o.instanceId === p.instanceId)) return false;
      return presenterOf(state, getBriefing(p.briefingId))?.id === id;
    })
    .map((p) => p.instanceId);
}

const moodOf = (c: Character) =>
  c.favor > 20 ? 'warm' : c.favor < -20 ? 'cold' : c.fear > 40 ? 'wary' : 'even';

/**
 * One advisor's channel, a tab of the council pane: a collapsible dossier above that advisor's
 * conversation. Without a model the dossier is open and their pending matters offer their options.
 * It assumes nothing about the layout around it (D-046).
 */
export function AdvisorChannel({
  state,
  c,
  dispatch,
  onClose,
}: {
  state: GameState;
  c: Character;
  dispatch: (a: Action) => void;
  onClose: () => void;
}) {
  const model = hasModel();
  const [open, setOpen] = useState(!model || !c.alive);
  const office = c.alive ? OFFICE_TITLE[c.office] : `Former ${OFFICE_TITLE[c.office]} · Exiled`;
  const matters = model ? [] : pendingMattersOf(state, c.id);
  return (
    <section className="advisor-channel" data-testid="advisor" aria-label={`${c.name}, ${office}`}>
      <header className="channel-head">
        <button
          type="button"
          className="channel-toggle"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <Portrait c={c} size={open ? 56 : 32} />
          <span className="channel-who">
            <strong>{c.name}</strong>
            <span className="muted small">
              {office} · {moodOf(c)}
            </span>
          </span>
          <span className="muted small">{open ? 'Hide dossier' : 'Dossier'}</span>
        </button>
        <button type="button" className="ghost small close" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </header>
      {open && (
        <div className="channel-dossier">
          <AdvisorDossier
            state={state}
            c={c}
            dispatch={dispatch}
            onTreat={(t: Treatment) => dispatch({ type: 'treat', characterId: c.id, treatment: t })}
          />
        </div>
      )}
      {matters.length > 0 && (
        <div className="channel-matters" data-testid="channel-matters">
          {matters.map((id) => (
            <MatterCard
              key={id}
              state={state}
              instanceId={id}
              dispatch={dispatch}
              onSelect={() => {}}
            />
          ))}
        </div>
      )}
      {model && c.alive && (
        <Audience
          key={c.id}
          inline
          state={state}
          initial={[c.id]}
          dispatch={dispatch}
          onClose={onClose}
        />
      )}
    </section>
  );
}
