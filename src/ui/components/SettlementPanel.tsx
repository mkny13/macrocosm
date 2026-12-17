import { useState } from 'react';
import { getBuildDef, SETTLEMENT_BUILDS } from '../../content/index.ts';
import {
  type Action,
  type BuildKind,
  type GameState,
  isHarvestBeat,
  observe,
} from '../../engine/index.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import './SettlementPanel.css';

export interface SettlementView {
  placeName: string;
  fieldsWords: string;
  herdsWords: string;
  storesWords: string;
  sowingBeat: boolean;
  sownLabel: string;
  sowPresets: { label: string; amount: number }[];
  builds: { kind: BuildKind; name: string; beatsLeft: number; overseer?: string }[];
  completed: { kind: BuildKind; name: string; description: string }[];
  availableBuilds: {
    kind: BuildKind;
    name: string;
    description: string;
    beats: number;
    foodCost: number;
    affordable: boolean;
  }[];
}

/** Projects only observed bands and Steward-believed values for UI rendering (never exact truth). */
export function settlementView(state: GameState): SettlementView | null {
  if (state.era !== 'chiefdom' || !state.settlement) return null;
  const s = state.settlement;
  const obs = observe(state).settlement;
  if (!obs) return null;

  const placeName = state.world.believed[s.placeId]?.name ?? s.placeId;
  const knownFields = s.believed?.fields ?? obs.fields.draw * 3;
  const sowPresets = [
    { label: 'Light sow', amount: Math.max(1, Math.floor(knownFields / 3)) },
    { label: 'Standard sow', amount: Math.max(1, Math.floor((knownFields * 2) / 3)) },
    { label: 'Full sow', amount: Math.max(1, knownFields) },
  ];

  const builds = s.builds.map((b) => ({
    kind: b.kind,
    name: getBuildDef(b.kind).name,
    beatsLeft: b.beatsLeft,
    overseer: b.delegateId ? state.characters.find((c) => c.id === b.delegateId)?.name : undefined,
  }));

  const completed = s.completed.map((kind) => {
    const def = getBuildDef(kind);
    return { kind, name: def.name, description: def.description };
  });

  const availableBuilds = SETTLEMENT_BUILDS.filter(
    (def) => !s.completed.includes(def.kind) && !s.builds.some((b) => b.kind === def.kind),
  ).map((def) => ({
    kind: def.kind,
    name: def.name,
    description: def.description,
    beats: def.beats,
    foodCost: def.foodCost,
    affordable: state.believed.food >= def.foodCost,
  }));

  return {
    placeName,
    fieldsWords: obs.fields.words,
    herdsWords: obs.herds.words,
    storesWords: obs.stores.words,
    sowingBeat: !isHarvestBeat(state),
    sownLabel: s.sown === undefined ? 'Unset' : s.sown === 0 ? 'Left fallow' : 'Sown',
    sowPresets,
    builds,
    completed,
    availableBuilds,
  };
}

export function SettlementPanel({
  state,
  dispatch,
}: {
  state: GameState;
  dispatch: (a: Action) => void;
}) {
  const [open, setOpen] = useState(true);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const view = settlementView(state);
  if (!view) return null;

  const living = state.characters.filter((c) => c.alive);
  const defaultDelegate = living.find((c) => c.office === 'elder') ?? living[0];

  return (
    <section className="settlement-panel" aria-label="Settlement" data-testid="settlement-panel">
      <button
        type="button"
        className="settlement-toggle"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        <span>
          {open ? '▾' : '▸'} {view.placeName}
        </span>
        <span className="muted small">{view.storesWords}</span>
      </button>

      {open && (
        <div className="settlement-body">
          <ul className="settlement-sights">
            <li>
              <span className="muted">Fields</span>
              <span>{view.fieldsWords}</span>
            </li>
            <li>
              <span className="muted">Herds</span>
              <span>{view.herdsWords}</span>
            </li>
            <li>
              <span className="muted">Stores</span>
              <span>{view.storesWords}</span>
            </li>
          </ul>

          {view.sowingBeat && (
            <div>
              <div className="reply-label">Sowing ({view.sownLabel})</div>
              <div className="settlement-row">
                {view.sowPresets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="ghost small"
                    onClick={() =>
                      dispatch({
                        type: 'sowFields',
                        amount: p.amount,
                        delegateId: defaultDelegate?.id,
                      })
                    }
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(view.builds.length > 0 || view.completed.length > 0) && (
            <div>
              <div className="reply-label">Works</div>
              <ul className="settlement-builds-list">
                {view.completed.map((b) => (
                  <li key={b.kind}>
                    <strong>{b.name}</strong> — <span className="muted">{b.description}</span>
                  </li>
                ))}
                {view.builds.map((b) => (
                  <li key={b.kind}>
                    <strong>{b.name}</strong> — {b.beatsLeft} {b.beatsLeft === 1 ? 'beat' : 'beats'}{' '}
                    left
                    {b.overseer ? ` (${b.overseer})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {view.availableBuilds.length > 0 && defaultDelegate && (
            <div>
              <div className="reply-label">Raise a lasting build</div>
              <div className="settlement-row">
                {view.availableBuilds.map((b) => (
                  <button
                    key={b.kind}
                    type="button"
                    className="ghost small"
                    disabled={!b.affordable}
                    title={b.description}
                    onClick={() =>
                      dispatch({
                        type: 'orderBuild',
                        kind: b.kind,
                        delegateId: defaultDelegate.id,
                      })
                    }
                  >
                    {b.name} ({b.foodCost} food, {b.beats} beats)
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="settlement-abandon-row">
            <button type="button" className="ghost small" onClick={() => setConfirmAbandon(true)}>
              Abandon settlement
            </button>
          </div>
        </div>
      )}

      {confirmAbandon && (
        <ConfirmDialog
          title="Abandon the settlement?"
          body="Leaving the huts, fields, and walls behind will cost cohesion and risk splitting the band."
          confirmLabel="Take to the road"
          cancelLabel="Stay"
          onConfirm={() => {
            setConfirmAbandon(false);
            dispatch({ type: 'abandonSettlement' });
          }}
          onCancel={() => setConfirmAbandon(false)}
        />
      )}
    </section>
  );
}
