import { useState } from 'react';
import { getBuildDef, SETTLEMENT_BUILDS } from '../../content/index.ts';
import {
  type Action,
  type BuildKind,
  clanName,
  eligibleRegents,
  type GameState,
  hasOffice,
  isHarvestBeat,
  JOURNEY_FOOD_COST,
  type JourneyTarget,
  observe,
  turnLabel,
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
    vetoed: boolean;
  }[];
  abandonVetoed: boolean;
  journey: {
    regentName: string;
    targetName: string;
    beatsLeft: number;
    scribeSummary: string;
    scribeDate: string;
    scribeBias: string;
    regentActions: string[];
    revealedClan?: { name: string; size: number; mood: string };
  } | null;
  journeyTargets: { key: string; label: string; target: JourneyTarget }[];
  canEmbark: boolean;
  crisisPending: boolean;
}

/** Projects only observed bands and Steward-believed values for UI rendering (never exact truth). */
export function settlementView(state: GameState): SettlementView | null {
  if (state.era !== 'chiefdom' || !state.settlement) return null;
  const s = state.settlement;
  const obs = observe(state).settlement;
  if (!obs) return null;

  const j = state.journey;
  const journey = j
    ? {
        regentName: state.characters.find((c) => c.id === j.regentId)?.name ?? 'Regent',
        targetName:
          j.target.kind === 'place'
            ? (state.world.believed[j.target.placeId]?.name ?? j.target.placeId)
            : (j.revealedClan?.name ?? j.target.clanId),
        beatsLeft: j.beatsLeft,
        scribeSummary: j.scribeReport.summary,
        scribeDate: turnLabel({ era: state.era, turn: j.scribeReport.asOfTurn, settlement: s }),
        scribeBias: j.scribeReport.bias,
        regentActions: j.regentActions,
        revealedClan: j.revealedClan
          ? { name: j.revealedClan.name, size: j.revealedClan.size, mood: j.revealedClan.mood }
          : undefined,
      }
    : null;

  const placeName = state.world.believed[s.placeId]?.name ?? s.placeId;

  const crisisPending = state.pending.some((p) => p.crisis || p.succession);

  // While the chief is away on a journey, only the scribe's delayed, biased home
  // bands are reportable. Withhold exact live home build and sowing state; do not
  // read s.builds, s.completed, s.sown, or s.believed?.fields here.
  if (j) {
    return {
      placeName,
      fieldsWords: obs.fields.words,
      herdsWords: obs.herds.words,
      storesWords: obs.stores.words,
      sowingBeat: false,
      sownLabel: 'Away',
      sowPresets: [],
      builds: [],
      completed: [],
      availableBuilds: [],
      abandonVetoed: s.vetoedAbandonTurn === state.turn,
      journey,
      journeyTargets: [],
      canEmbark: false,
      crisisPending,
    };
  }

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
    vetoed: s.vetoedBuilds?.[def.kind] === state.turn,
  }));

  const journeyTargets: SettlementView['journeyTargets'] = [];
  for (const [id, b] of Object.entries(state.world.believed)) {
    if (!b || id === s.placeId) continue;
    journeyTargets.push({
      key: `place:${id}`,
      label: b.name,
      target: { kind: 'place', placeId: id },
    });
  }
  for (const clanId of state.clans.met) {
    if (!state.clans.believed[clanId]) continue;
    journeyTargets.push({
      key: `clan:${clanId}`,
      label: `${clanName(state, clanId)} (clan)`,
      target: { kind: 'clan', clanId },
    });
  }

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
    abandonVetoed: s.vetoedAbandonTurn === state.turn,
    journey,
    journeyTargets,
    canEmbark:
      !j &&
      !crisisPending &&
      state.believed.food >= JOURNEY_FOOD_COST &&
      journeyTargets.length > 0 &&
      eligibleRegents(state).length > 0,
    crisisPending,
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
  const [selectedTarget, setSelectedTarget] = useState('');
  const [selectedRegent, setSelectedRegent] = useState('');
  const view = settlementView(state);
  if (!view) return null;

  const living = state.characters.filter((c) => c.alive);
  const regents = eligibleRegents(state);
  const defaultDelegate = living.find((c) => hasOffice(c, 'elder')) ?? living[0];
  const activeTarget =
    view.journeyTargets.find((t) => t.key === selectedTarget) ?? view.journeyTargets[0];
  const activeRegent = regents.find((c) => c.id === selectedRegent) ?? regents[0];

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
                    disabled={!b.affordable || b.vetoed}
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
              {view.availableBuilds.some((b) => b.vetoed) && (
                <p className="muted small">
                  The Council of Elders vetoed{' '}
                  {view.availableBuilds
                    .filter((b) => b.vetoed)
                    .map((b) => b.name.toLowerCase())
                    .join(', ')}{' '}
                  this turn — try again next turn.
                </p>
              )}
            </div>
          )}

          {view.journey && (
            <div className="settlement-journey-active" data-testid="journey-status">
              <div className="reply-label">
                On journey to {view.journey.targetName} · Regent: {view.journey.regentName} (
                {view.journey.beatsLeft} {view.journey.beatsLeft === 1 ? 'beat' : 'beats'} left)
              </div>
              <p className="muted small">
                Scribe report ({view.journey.scribeDate}): {view.journey.scribeSummary}
              </p>
              <p className="muted small">
                Home works and sowing are out of sight while you are away.
              </p>
              {view.journey.revealedClan && (
                <p className="small">
                  Seen firsthand — {view.journey.revealedClan.name}:{' '}
                  {view.journey.revealedClan.size} folk, {view.journey.revealedClan.mood}.
                </p>
              )}
              {view.journey.regentActions.length > 0 && (
                <ul className="settlement-builds-list">
                  {Array.from(view.journey.regentActions.entries(), ([i, act]) => (
                    <li key={`${i}-${act}`} className="muted">
                      {act}
                    </li>
                  ))}
                </ul>
              )}
              <div className="settlement-row">
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => dispatch({ type: 'returnHome' })}
                >
                  Return home
                </button>
              </div>
            </div>
          )}

          {!view.journey && view.journeyTargets.length > 0 && activeRegent && activeTarget && (
            <div className="settlement-journey-launch">
              <div className="reply-label">Personal journey</div>
              <div className="settlement-row">
                <select
                  aria-label="Journey destination"
                  className="settlement-select"
                  disabled={!view.canEmbark}
                  value={activeTarget.key}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                >
                  {view.journeyTargets.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Choose regent"
                  className="settlement-select"
                  disabled={!view.canEmbark}
                  value={activeRegent.id}
                  onChange={(e) => setSelectedRegent(e.target.value)}
                >
                  {regents.map((c) => (
                    <option key={c.id} value={c.id}>
                      Regent: {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="ghost small"
                  disabled={!view.canEmbark}
                  onClick={() =>
                    dispatch({
                      type: 'startJourney',
                      target: activeTarget.target,
                      regentId: activeRegent.id,
                    })
                  }
                >
                  Embark ({JOURNEY_FOOD_COST} food)
                </button>
              </div>
              {view.crisisPending && (
                <p className="muted small">
                  Journeys are halted while a crisis stands. Answer it before embarking.
                </p>
              )}
            </div>
          )}

          <div className="settlement-abandon-row">
            <button
              type="button"
              className="ghost small"
              disabled={view.abandonVetoed}
              onClick={() => setConfirmAbandon(true)}
            >
              Abandon settlement
            </button>
          </div>
          {view.abandonVetoed && (
            <p className="muted small">
              The Council of Elders vetoed abandoning the settlement this turn — try again next
              turn.
            </p>
          )}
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
