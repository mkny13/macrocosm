import { useState } from 'react';
import type { Action } from '../engine/index.ts';
import { ventureOrders } from '../llm/audience.ts';
import { buildJudgePrompt, parseJudgement, parseRemembered } from '../llm/judge.ts';
import { saveTalk } from '../llm/log.ts';
import { getSample, sampleErrorText } from '../llm/sample.ts';
import { AdvisorSheet } from './components/AdvisorSheet.tsx';
import { Audience, useVoices } from './components/Audience.tsx';
import { CouncilChat } from './components/CouncilChat.tsx';
import { Intro } from './components/Intro.tsx';
import { MapOfReports } from './components/MapOfReports.tsx';
import { LeaderPortrait } from './components/Portrait.tsx';
import { Scene } from './components/Scene.tsx';
import { GameOver, Title, Triumph } from './components/Screens.tsx';
import { SeasonSummary } from './components/SeasonSummary.tsx';
import { markJudged, unjudged } from './freeOrders.ts';
import { useGame } from './store.ts';

export function App() {
  const { state, dispatch, start, quit } = useGame();
  const [selected, setSelected] = useState<string | null>(null);
  const [talking, setTalking] = useState<string[] | null>(null);
  const [judging, setJudging] = useState<null | { note?: string }>(null);
  const voices = useVoices();
  const canTalk = voices === 'on';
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
        voices={voices}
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

  const endSeason = () => {
    setJudging(null);
    dispatch({ type: 'endSeason' });
  };

  // Orders in the chief's own words are judged by Claude before the season turns (D-041).
  const judgeThenEnd = async () => {
    const orders = [...unjudged(state.seed, state.turn), ...ventureOrders(state)];
    setJudging({});
    const sample = await getSample();
    if (!sample) return setJudging({ note: 'Claude cannot be reached to judge your orders.' });
    const items = orders.map((order) => ({ order, fortune: 1 + Math.floor(Math.random() * 100) }));
    const prompt = buildJudgePrompt(state, items);
    const started = Date.now();
    try {
      const raw = await sample.json(prompt, { modelTier: 'default', cache: false });
      const acts = parseJudgement(raw, orders);
      for (const a of acts) dispatch(a);
      for (const a of parseRemembered(raw, orders)) dispatch(a);
      markJudged(
        state.seed,
        orders.map((o) => o.id),
      );
      saveTalk(state.seed, `judged-${state.turn}`, {
        advisor: 'judge',
        office: 'judge',
        turn: state.turn,
        lines: [{ items, raw }],
        calls: [
          {
            at: new Date().toISOString(),
            tier: 'default',
            promptChars: prompt.length,
            replyChars: JSON.stringify(raw).length,
            ms: Date.now() - started,
            tools: [],
          },
        ],
      });
      endSeason();
    } catch (e) {
      setJudging({ note: sampleErrorText(e) || 'No word came back.' });
    }
  };

  const safeDispatch = (action: Action) => {
    if (showSummary && action.type === 'endSeason') return;
    if (state.setPiece && action.type === 'endSeason') return;
    if (action.type === 'endSeason') setIntroPhase('done');
    if (
      action.type === 'endSeason' &&
      canTalk &&
      (unjudged(state.seed, state.turn).length || ventureOrders(state).length)
    ) {
      void judgeThenEnd();
      return;
    }
    dispatch(action);
  };

  const advisor = state.characters.find((c) => c.id === selected);
  const showSummary = state.turn > 0 && dismissedTurn < state.turn;

  return (
    <div
      className={`game ${
        introPhase !== 'done' ? `intro-active coach-active coach-step-${coachedStep + 1}` : ''
      }`}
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
      <header className="topbar" inert={showSummary || undefined}>
        <LeaderPortrait seed={state.leaderName} size={32} />
        <div className="who">
          <strong>{state.leaderName}</strong>
          <span className="muted small"> of {state.tribeName}</span>
        </div>
        {canTalk && (
          <button type="button" className="primary small" onClick={() => setTalking([])}>
            Talk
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
        <CouncilChat
          state={state}
          dispatch={safeDispatch}
          onSelect={setSelected}
          {...(canTalk ? { onTalk: (ids: string[]) => setTalking(ids) } : {})}
          ownCourses={
            canTalk && !talking ? unjudged(state.seed, state.turn).filter((o) => o.ownCourse) : []
          }
        />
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
                  setTalking([advisor.id]);
                  setSelected(null);
                },
              }
            : {})}
          dispatch={safeDispatch}
        />
      )}
      {talking && (
        <Audience
          state={state}
          initial={talking}
          dispatch={dispatch}
          onClose={() => setTalking(null)}
        />
      )}
      {judging && (
        <div className="sheet-backdrop">
          <div className="sheet judging" role="dialog" aria-modal="true" aria-label="Season's end">
            {judging.note ? (
              <>
                <p className="warn">{judging.note}</p>
                <div className="audience-actions">
                  <button type="button" className="secondary" onClick={() => void judgeThenEnd()}>
                    Try again
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => {
                      markJudged(
                        state.seed,
                        unjudged(state.seed, state.turn).map((o) => o.id),
                      );
                      endSeason();
                    }}
                  >
                    End the season without word
                  </button>
                </div>
              </>
            ) : (
              <p className="muted">The council goes about your orders. Word comes back at dusk…</p>
            )}
          </div>
        </div>
      )}
      {showSummary && (
        <SeasonSummary state={state} onDismiss={() => setDismissedTurn(state.turn)} />
      )}
    </div>
  );
}
