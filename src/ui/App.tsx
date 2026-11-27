import { useState } from 'react';
import { AdvisorSheet } from './components/AdvisorSheet.tsx';
import { Audience, useAudiencesAvailable } from './components/Audience.tsx';
import { CouncilChat } from './components/CouncilChat.tsx';
import { LeaderPortrait } from './components/Portrait.tsx';
import { Scene } from './components/Scene.tsx';
import { GameOver, Title, Triumph } from './components/Screens.tsx';
import { useGame } from './store.ts';

export function App() {
  const { state, dispatch, start, quit } = useGame();
  const [selected, setSelected] = useState<string | null>(null);
  const [talking, setTalking] = useState<string | null>(null);
  const canTalk = useAudiencesAvailable();
  if (!state) return <Title onStart={start} />;
  if (state.status.kind !== 'playing')
    return <GameOver state={state} onNew={() => start()} onQuit={quit} />;
  if (state.activeTriumph)
    return <Triumph state={state} onContinue={() => dispatch({ type: 'acknowledgeTriumph' })} />;
  const advisor = state.characters.find((c) => c.id === selected && c.alive);
  const listener = state.characters.find((c) => c.id === talking && c.alive);

  return (
    <div className="game">
      <header className="topbar">
        <LeaderPortrait seed={state.leaderName} size={32} />
        <div className="who">
          <strong>{state.leaderName}</strong>
          <span className="muted small"> of {state.tribeName}</span>
        </div>
        <button type="button" className="ghost small" onClick={quit}>
          Abandon
        </button>
      </header>
      <main className="stage">
        <Scene state={state} selectedId={selected} onSelect={setSelected} />
        <CouncilChat state={state} dispatch={dispatch} onSelect={setSelected} />
      </main>
      {advisor && (
        <AdvisorSheet
          state={state}
          c={advisor}
          onClose={() => setSelected(null)}
          onTreat={(t) => dispatch({ type: 'treat', characterId: advisor.id, treatment: t })}
          {...(canTalk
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
    </div>
  );
}
