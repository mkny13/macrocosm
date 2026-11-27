import { useState } from 'react';
import type { Action } from '../engine/index.ts';
import { AdvisorSheet } from './components/AdvisorSheet.tsx';
import { Audience, useVoices } from './components/Audience.tsx';
import { CouncilChat } from './components/CouncilChat.tsx';
import { MapOfReports } from './components/MapOfReports.tsx';
import { LeaderPortrait, Portrait } from './components/Portrait.tsx';
import { Scene } from './components/Scene.tsx';
import { GameOver, Title, Triumph } from './components/Screens.tsx';
import { SeasonSummary } from './components/SeasonSummary.tsx';
import { useGame } from './store.ts';

export function App() {
  const { state, dispatch, start, quit } = useGame();
  const [selected, setSelected] = useState<string | null>(null);
  const [talking, setTalking] = useState<string | null>(null);
  const voices = useVoices();
  const canTalk = voices === 'on';
  const [summoning, setSummoning] = useState(false);
  const [view, setView] = useState<'camp' | 'map'>('camp');
  const [dismissedTurn, setDismissedTurn] = useState<number>(() =>
    // On resume mid-game, the previous season's summary has not been seen yet.
    state && state.turn > 0 ? state.turn - 1 : (state?.turn ?? 0),
  );
  const [lastSeed, setLastSeed] = useState<number | undefined>(() => state?.seed);

  if (state && state.seed !== lastSeed) {
    setLastSeed(state.seed);
    setDismissedTurn(state.turn);
  }

  if (!state) return <Title onStart={start} voices={voices} />;
  if (state.status.kind !== 'playing')
    return <GameOver state={state} onNew={() => start()} onQuit={quit} />;
  if (state.activeTriumph)
    return <Triumph state={state} onContinue={() => dispatch({ type: 'acknowledgeTriumph' })} />;
  const advisor = state.characters.find((c) => c.id === selected);
  const listener = state.characters.find((c) => c.id === talking && c.alive);
  const showSummary = state.turn > 0 && dismissedTurn < state.turn;

  const safeDispatch = (action: Action) => {
    if (showSummary && action.type === 'endSeason') return;
    dispatch(action);
  };

  return (
    <div className="game">
      <header className="topbar" inert={showSummary || undefined}>
        <LeaderPortrait seed={state.leaderName} size={32} />
        <div className="who">
          <strong>{state.leaderName}</strong>
          <span className="muted small"> of {state.tribeName}</span>
        </div>
        {canTalk && (
          <button
            type="button"
            className="primary small"
            aria-expanded={summoning}
            onClick={() => setSummoning((x) => !x)}
          >
            Summon
          </button>
        )}
        {voices === 'blocked' && (
          <span className="chip warn small" title="Claude cannot be reached from this view">
            Voices off here
          </span>
        )}
        <div className="view-toggle" role="tablist" aria-label="View selection">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'camp'}
            className={view === 'camp' ? 'active' : ''}
            onClick={() => setView('camp')}
          >
            Camp
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'map'}
            aria-label="Map of reports"
            className={view === 'map' ? 'active' : ''}
            onClick={() => setView('map')}
          >
            <span className="view-full">Map of reports</span>
            <span className="view-short">Map</span>
          </button>
        </div>
        <button type="button" className="ghost small" onClick={quit}>
          Abandon
        </button>
      </header>
      {summoning && (
        <nav className="summon" aria-label="Summon an advisor">
          <span className="muted small">Summon to a private audience:</span>
          {state.characters
            .filter((c) => c.alive)
            .map((c) => (
              <button
                key={c.id}
                type="button"
                className="ghost small"
                onClick={() => {
                  setTalking(c.id);
                  setSummoning(false);
                }}
              >
                <Portrait c={c} size={24} badge={false} /> {c.name}
              </button>
            ))}
        </nav>
      )}
      <main className="stage" inert={showSummary || undefined}>
        {view === 'map' ? (
          <MapOfReports
            believed={state.world.believed}
            here={state.world.here}
            characters={state.characters}
            turn={state.turn}
          />
        ) : (
          <Scene state={state} selectedId={selected} onSelect={setSelected} />
        )}
        <CouncilChat state={state} dispatch={safeDispatch} onSelect={setSelected} />
      </main>
      {advisor && (
        <AdvisorSheet
          key={advisor.id}
          state={state}
          c={advisor}
          onClose={() => setSelected(null)}
          onTreat={(t) => safeDispatch({ type: 'treat', characterId: advisor.id, treatment: t })}
          {...(canTalk && advisor.alive
            ? {
                onSpeak: () => {
                  setTalking(advisor.id);
                  setSelected(null);
                },
              }
            : {})}
        />
      )}
      {listener && (
        <Audience state={state} c={listener} dispatch={dispatch} onClose={() => setTalking(null)} />
      )}
      {showSummary && (
        <SeasonSummary state={state} onDismiss={() => setDismissedTurn(state.turn)} />
      )}
    </div>
  );
}
