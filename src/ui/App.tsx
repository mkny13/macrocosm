import { useEffect, useRef, useState } from 'react';
import type { Action } from '../engine/index.ts';
import { AdvisorSheet } from './components/AdvisorSheet.tsx';
import { Audience } from './components/Audience.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { CouncilChat } from './components/CouncilChat.tsx';
import { Intro } from './components/Intro.tsx';
import { MapOfReports } from './components/MapOfReports.tsx';
import { LeaderPortrait } from './components/Portrait.tsx';
import { Scene } from './components/Scene.tsx';
import { GameOver, Title, Triumph } from './components/Screens.tsx';
import { SeasonSummary } from './components/SeasonSummary.tsx';
import { StatusBar } from './components/StatusBar.tsx';
import { FireLayout } from './layout/FireLayout.tsx';
import { Shell } from './layout/Shell.tsx';
import { stageOf } from './layout/stage.ts';
import { useGame } from './store.ts';

export function App() {
  const { state, dispatch, start, quit } = useGame();
  const [selected, setSelected] = useState<string | null>(null);
  const [talkWith, setTalkWith] = useState<string[] | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onDown = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [menuOpen]);
  const [view, setView] = useState<'camp' | 'map'>('camp');
  const [dismissedTurn, setDismissedTurn] = useState<number>(() =>
    // On resume mid-game, the previous season's summary has not been seen yet.
    state && state.turn > 0 ? state.turn - 1 : (state?.turn ?? 0),
  );
  const [lastSeed, setLastSeed] = useState<number | undefined>(() => state?.seed);
  const [skipIntro, setSkipIntro] = useState<boolean>(() => {
    try {
      return localStorage.getItem('macrocosm.skipIntro') === 'true';
    } catch {
      return false;
    }
  });
  // If state was already loaded from localStorage on mount, it is an existing save, not a new game.
  const [introPhase, setIntroPhase] = useState<'slides' | 'council' | 'coached' | 'done'>('done');
  const [coachedStep, setCoachedStep] = useState(0);
  const PHONE_QUERY = '(max-width: 900px), (max-height: 500px)';
  const [isPhone, setIsPhone] = useState<boolean>(() => matchPhone(PHONE_QUERY));
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_QUERY);
    if (!mq) return;
    const onChange = () => setIsPhone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  function matchPhone(query: string): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.(query)?.matches ?? false;
  }

  if (state && state.seed !== lastSeed) {
    setLastSeed(state.seed);
    setDismissedTurn(state.turn);
  }

  if (!state)
    return (
      <Title
        onStart={(s) => {
          const shouldSkip = (() => {
            try {
              return localStorage.getItem('macrocosm.skipIntro') === 'true';
            } catch {
              return false;
            }
          })();
          setIntroPhase(shouldSkip ? 'done' : 'slides');
          setCoachedStep(0);
          start(s);
        }}
        skipIntro={skipIntro}
        onToggleSkipIntro={(checked) => {
          setSkipIntro(checked);
          try {
            localStorage.setItem('macrocosm.skipIntro', String(checked));
          } catch {}
        }}
      />
    );
  if (state.status.kind !== 'playing')
    return (
      <GameOver
        state={state}
        onNew={() => {
          const shouldSkip = (() => {
            try {
              return localStorage.getItem('macrocosm.skipIntro') === 'true';
            } catch {
              return false;
            }
          })();
          setIntroPhase(shouldSkip ? 'done' : 'slides');
          setCoachedStep(0);
          start();
        }}
        onQuit={quit}
      />
    );
  if (state.activeTriumph)
    return <Triumph state={state} onContinue={() => dispatch({ type: 'acknowledgeTriumph' })} />;

  const safeDispatch = (action: Action) => {
    if (showSummary && action.type === 'endSeason') return;
    if (state.setPiece && action.type === 'endSeason') return;
    if (action.type === 'endSeason') {
      setIntroPhase('done');
    }
    dispatch(action);
  };

  const advisor = state.characters.find((c) => c.id === selected);
  const showSummary = state.turn > 0 && dismissedTurn < state.turn;

  const stage = stageOf(state.era);
  const topBar = (
    <header className="topbar" inert={showSummary || undefined}>
      <LeaderPortrait seed={state.leaderName} size={32} />
      <div className="who">
        <strong>{state.leaderName}</strong>
        <span className="muted small"> of {state.tribeName}</span>
      </div>
      {!isPhone && (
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
      )}
      <div className="menu-wrap" ref={menuRef}>
        <button
          type="button"
          className="ghost small menu-button"
          aria-label="Menu"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          ⋯
        </button>
        {menuOpen && (
          <div className="menu-popup" role="menu">
            <button
              type="button"
              role="menuitem"
              className="ghost small"
              onClick={() => {
                setMenuOpen(false);
                setConfirmAbandon(true);
              }}
            >
              Abandon this campaign
            </button>
          </div>
        )}
      </div>
    </header>
  );

  return (
    <Shell
      className={`stage-${stage} ${
        introPhase !== 'done' ? `intro-active coach-active coach-step-${coachedStep + 1}` : ''
      }`}
      topBar={topBar}
      statusBar={<StatusBar state={state} phone={isPhone} className="status-bar" />}
    >
      {introPhase !== 'done' && (
        <Intro
          state={state}
          initialPhase={introPhase}
          coachedStep={coachedStep}
          onCoachedStepChange={setCoachedStep}
          onPhaseChange={setIntroPhase}
          onComplete={() => setIntroPhase('done')}
          onSkip={() => {
            try {
              localStorage.setItem('macrocosm.skipIntro', 'true');
              setSkipIntro(true);
            } catch {}
            setIntroPhase('done');
          }}
          dispatch={safeDispatch}
        />
      )}
      <FireLayout
        state={state}
        phone={isPhone}
        view={view}
        inert={showSummary}
        camp={<Scene state={state} selectedId={selected} onSelect={setSelected} />}
        map={
          <MapOfReports
            believed={state.world.believed}
            here={state.world.here}
            characters={state.characters}
            turn={state.turn}
          />
        }
        council={
          <CouncilChat
            state={state}
            dispatch={safeDispatch}
            onSelect={setSelected}
            onTalk={setTalkWith}
          />
        }
      />
      {confirmAbandon && (
        <ConfirmDialog
          title="Abandon the campaign?"
          body="Your people, your council and this save will be lost. This cannot be undone."
          confirmLabel="Abandon"
          cancelLabel="Keep ruling"
          onConfirm={quit}
          onCancel={() => setConfirmAbandon(false)}
        />
      )}
      {advisor && (
        <AdvisorSheet
          key={advisor.id}
          state={state}
          c={advisor}
          onClose={() => setSelected(null)}
          onTreat={(t) =>
            safeDispatch({
              type: 'treat',
              characterId: advisor.id,
              treatment: t,
            })
          }
          dispatch={safeDispatch}
          onTalk={(id) => {
            setSelected(null);
            setTalkWith([id]);
          }}
        />
      )}
      {talkWith && !showSummary && (
        <Audience
          key={talkWith.join(',')}
          state={state}
          initial={talkWith}
          dispatch={safeDispatch}
          onClose={() => setTalkWith(null)}
        />
      )}
      {showSummary && (
        <SeasonSummary state={state} onDismiss={() => setDismissedTurn(state.turn)} />
      )}
    </Shell>
  );
}
