import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Action, type GameState, type Observed, observe } from '../engine/index.ts';
import { ventureOrders } from '../llm/audience.ts';
import {
  buildJudgePrompt,
  parseJudgement,
  parseRemembered,
  parseThreadActions,
} from '../llm/judge.ts';
import { getSample, hasModel, sampleErrorText } from '../llm/sample.ts';
import { recallTool } from '../llm/talkMemory.ts';
import { ignoredThreads, judgeIgnored } from '../llm/threadMatter.ts';
import { metClanMarks } from './clanView.ts';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { COUNCIL_TAB, CouncilPane, TALK_TAB } from './components/CouncilPane.tsx';
import { NoteButton } from './components/FeedbackButton.tsx';
import { Intro } from './components/Intro.tsx';
import { type BandMove, MapOfReports } from './components/MapOfReports.tsx';
import { LeaderPortrait } from './components/Portrait.tsx';
import { Scene } from './components/Scene.tsx';
import { EraNarration, GameOver, Title, Triumph } from './components/Screens.tsx';
import { SeasonSummary } from './components/SeasonSummary.tsx';
import { StatusBar } from './components/StatusBar.tsx';
import { markJudged, unjudged } from './freeOrders.ts';
import { FireLayout, type FireTab } from './layout/FireLayout.tsx';
import { HallLayout } from './layout/HallLayout.tsx';
import { HallTour, isHallTourSeen } from './layout/HallTour.tsx';
import { EyeIcon, LookView } from './layout/LookView.tsx';
import { Shell } from './layout/Shell.tsx';
import { stageOf } from './layout/stage.ts';
import { REPLAY_MS } from './replay.ts';
import { useGame } from './store.ts';

export function App() {
  const { state, dispatch, start, quit } = useGame();
  // Council-pane tabs live in UI state only. Opening an advisor focuses their tab (D-046).
  const [tabs, setTabs] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<string>(COUNCIL_TAB);
  const [councilRequest, setCouncilRequest] = useState(0);
  const openAdvisor = (id: string) => {
    setTabs((t) => (t.includes(id) ? t : [...t, id]));
    setActiveTab(id);
    setCouncilRequest((n) => n + 1);
  };
  const openTalk = (ids: string[]) => {
    if (ids.length === 1 && ids[0]) return openAdvisor(ids[0]);
    openAdvisor(TALK_TAB);
  };
  const closeTab = (key: string) => {
    setTabs((t) => t.filter((k) => k !== key));
    setActiveTab((a) => (a === key ? COUNCIL_TAB : a));
  };
  const selected = activeTab === COUNCIL_TAB || activeTab === TALK_TAB ? null : activeTab;
  // Android back closes an open channel.
  const channelOpen = activeTab !== COUNCIL_TAB;
  useEffect(() => {
    if (!channelOpen) return;
    window.history.pushState({ channel: true }, '');
    const onPop = () => setActiveTab(COUNCIL_TAB);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [channelOpen]);
  const [judging, setJudging] = useState<null | { note?: string }>(null);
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
  const [phoneTab, setPhoneTab] = useState<FireTab>('council');
  const [looking, setLooking] = useState(false);
  const [eraNarration, setEraNarration] = useState(false);
  const [hallTourSeen, setHallTourSeen] = useState<boolean>(() => isHallTourSeen());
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

  // Season replay (#294): the previous season's observe() lives here, in UI state, never in
  // GameState. When a season turns, the camp and the band marker replay what changed.
  const [replay, setReplay] = useState<{ before: Observed; band: BandMove } | null>(null);
  const prevRef = useRef<{ seed: number; turn: number; seen: Observed; state: GameState } | null>(
    null,
  );
  useLayoutEffect(() => {
    if (!state) {
      prevRef.current = null;
      setEraNarration(false);
      return;
    }
    const p = prevRef.current;
    if (p && p.seed === state.seed && p.state.era === 'tribal' && state.era === 'chiefdom') {
      setEraNarration(true);
    } else if (state.era !== 'chiefdom') {
      setEraNarration(false);
    }
    if (p && p.seed === state.seed && state.turn === p.turn + 1) {
      const before = p.seen;
      const sl = (s: GameState) => s.world.travel?.seasonsLeft;
      const f = (n: number | undefined) => (n === undefined ? 1 : 1 / (n + 1));
      const prevTravel = p.state.world.travel;
      setReplay({
        before,
        band: {
          from: p.state.world.here,
          to: state.world.travel?.to ?? state.world.here,
          f0: prevTravel ? f(sl(p.state)) : 0,
          f1: state.world.travel ? f(sl(state)) : 1,
        },
      });
    } else if (!p || p.seed !== state.seed || state.turn !== p.turn) {
      setReplay(null);
    }
    prevRef.current = { seed: state.seed, turn: state.turn, seen: observe(state), state };
  }, [state]);
  useEffect(() => {
    if (!replay) return;
    const t = setTimeout(() => setReplay(null), REPLAY_MS + 200);
    return () => clearTimeout(t);
  }, [replay]);

  if (state && state.seed !== lastSeed) {
    setLastSeed(state.seed);
    setDismissedTurn(state.turn);
  }

  if (!state)
    return (
      <Title
        onStart={(s, clanCount, temperament, from) => {
          const shouldSkip = (() => {
            try {
              return localStorage.getItem('macrocosm.skipIntro') === 'true';
            } catch {
              return false;
            }
          })();
          // The settling start skips the telling: its intro is about the road (#399).
          setIntroPhase(shouldSkip || from === 'settling' ? 'done' : 'slides');
          setCoachedStep(0);
          setEraNarration(false);
          setHallTourSeen(isHallTourSeen());
          start(s, clanCount, temperament, from);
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
          setEraNarration(false);
          setHallTourSeen(isHallTourSeen());
          start();
        }}
        onQuit={quit}
      />
    );
  if (state.activeTriumph)
    return <Triumph state={state} onContinue={() => dispatch({ type: 'acknowledgeTriumph' })} />;
  if (eraNarration && state.era === 'chiefdom')
    return <EraNarration state={state} onContinue={() => setEraNarration(false)} />;

  // Orders in the chief's own words are judged by Claude before the season turns (D-046, #415).
  // The judge rates plausibility and writes three branches; the engine's seeded roll picks the tier.
  const pendingFree = () => [
    ...unjudged(state.seed, state.turn).filter(
      // An own-way order is void if a known way was ordered on that matter since.
      (o) => !(o.ownCourse && state.orders.some((x) => x.instanceId === o.matterId)),
    ),
    // Each active venture takes one judged step a season (#155).
    ...ventureOrders(state),
  ];
  // Thread matters left unanswered bite at season's end; the model says if any grows worse (#179).
  const ignoredNow = () =>
    ignoredThreads(state, (id) => pendingFree().some((o) => o.ownCourse && o.matterId === id));
  // Every way the season ends, including after the model's verdicts have landed, then gives
  // clan matters left unresolved their thread (player path only; bots never send this).
  const endSeasonNow = () => {
    dispatch({ type: 'endSeason' });
    dispatch({ type: 'openClanThreads' });
  };
  const judgeThenEnd = async () => {
    const orders = pendingFree();
    setJudging({});
    try {
      const sample = await getSample();
      // With only ignored threads to ask about, no model just means they end quietly.
      if (!sample && !orders.length) {
        setJudging(null);
        endSeasonNow();
        return;
      }
      if (!sample) throw new Error('no model');
      // Asked alongside the judge, so the season's end waits for one round trip, not two.
      const worsening = judgeIgnored(state, ignoredNow(), sample);
      if (!orders.length) {
        const worse = await worsening;
        setJudging(null);
        endSeasonNow();
        for (const a of worse) dispatch(a);
        return;
      }
      // The judge may look things up in talk memory when the tools run here (#205).
      const lim = await Promise.resolve()
        .then(() => sample.limits())
        .catch(() => null);
      const canTool = Boolean(lim?.tools);
      const raw = await sample.json(buildJudgePrompt(state, orders, { recall: canTool }), {
        modelTier: 'default',
        cache: false,
        ...(canTool ? { tools: [recallTool(() => state)] } : {}),
      });
      for (const a of parseJudgement(raw, orders, state)) dispatch(a);
      for (const a of parseRemembered(raw, orders, state)) dispatch(a);
      for (const a of parseThreadActions(raw, orders, state)) dispatch(a);
      const worse = await worsening;
      markJudged(
        state.seed,
        unjudged(state.seed, state.turn).map((o) => o.id),
      );
      setJudging(null);
      endSeasonNow();
      for (const a of worse) dispatch(a);
    } catch (e) {
      setJudging({ note: sampleErrorText(e) || 'No word came back.' });
    }
  };

  const safeDispatch = (action: Action) => {
    if (showSummary && action.type === 'endSeason') return;
    if (state.setPiece && action.type === 'endSeason') return;
    if (action.type === 'endSeason' && state.pending.some((x) => x.crisis || x.succession)) return;
    if (action.type === 'endSeason') {
      setIntroPhase('done');
      if (hasModel() && (pendingFree().length || ignoredNow().length)) {
        void judgeThenEnd();
        return;
      }
    }
    dispatch(action);
    if (action.type === 'endSeason') dispatch({ type: 'openClanThreads' });
  };

  const showSummary = state.turn > 0 && dismissedTurn < state.turn;

  const stage = stageOf(state.era);
  const topBar = (
    <TopBar
      state={state}
      stage={stage}
      isPhone={isPhone}
      view={view}
      setView={setView}
      showSummary={showSummary}
      setLooking={setLooking}
      menuRef={menuRef}
      menuOpen={menuOpen}
      setMenuOpen={setMenuOpen}
      setConfirmAbandon={setConfirmAbandon}
    />
  );

  const seen = observe(state);
  const mapPanel = (
    <MapOfReports
      believed={state.world.believed}
      here={state.world.here}
      characters={state.characters}
      turn={state.turn}
      era={state.era}
      settlement={
        state.settlement
          ? { sinceTurn: state.settlement.sinceTurn, placeId: state.settlement.placeId }
          : undefined
      }
      observedSettlement={seen.settlement}
      reportedFields={state.settlement?.believed?.fields}
      trail={state.world.trail ?? []}
      clans={metClanMarks(state)}
      band={replay?.band ?? null}
      away={seen.away}
      journey={state.journey}
    />
  );

  const scenePanel = (
    <Scene
      state={state}
      before={replay?.before}
      onReplayDone={() => setReplay(null)}
      selectedId={selected}
      onSelect={openAdvisor}
      onLook={(target) => safeDispatch({ type: 'inspect', target })}
    />
  );

  const lookScene = (
    <Scene
      state={state}
      selectedId={null}
      onLook={(target) => safeDispatch({ type: 'inspect', target })}
      onSelect={(id) => {
        setLooking(false);
        openAdvisor(id);
      }}
    />
  );

  const councilPanel = (
    <CouncilPane
      state={state}
      dispatch={safeDispatch}
      tabs={tabs}
      active={activeTab}
      onActivate={setActiveTab}
      onCloseTab={closeTab}
      onOpen={openAdvisor}
      onTalk={openTalk}
    />
  );

  const Layout = stage === 'hall' ? HallLayout : FireLayout;

  return (
    <Shell
      className={`stage-${stage} ${
        introPhase !== 'done' ? `intro-active coach-active coach-step-${coachedStep + 1}` : ''
      }`}
      topBar={topBar}
      look={
        looking
          ? (top: number) => (
              <LookView
                stage={stage}
                top={top}
                initialWhich={(isPhone ? phoneTab === 'map' : view === 'map') ? 'map' : 'scene'}
                onClose={() => setLooking(false)}
                scenes={{
                  fire: lookScene,
                  hall: lookScene,
                }}
                map={mapPanel}
              />
            )
          : undefined
      }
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
      <Layout
        state={state}
        phone={isPhone}
        view={view}
        inert={showSummary}
        replaying={replay !== null}
        onTabChange={setPhoneTab}
        selectedId={selected}
        onSelectAdvisor={openAdvisor}
        camp={scenePanel}
        map={mapPanel}
        councilRequest={councilRequest}
        council={councilPanel}
      />
      {stage === 'hall' && !hallTourSeen && !showSummary && (
        <HallTour onDismiss={() => setHallTourSeen(true)} />
      )}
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
                      setJudging(null);
                      endSeasonNow();
                    }}
                  >
                    End the {state.era === 'chiefdom' ? 'beat' : 'season'} without word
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
        <SeasonSummary
          state={state}
          waiting={replay !== null}
          onDismiss={() => setDismissedTurn(state.turn)}
        />
      )}
    </Shell>
  );
}

function TopBar({
  state,
  stage,
  isPhone,
  view,
  setView,
  showSummary,
  setLooking,
  menuRef,
  menuOpen,
  setMenuOpen,
  setConfirmAbandon,
}: {
  state: GameState;
  stage: ReturnType<typeof stageOf>;
  isPhone: boolean;
  view: 'camp' | 'map';
  setView: (v: 'camp' | 'map') => void;
  showSummary: boolean;
  setLooking: (v: boolean) => void;
  menuRef: React.RefObject<HTMLDivElement | null>;
  menuOpen: boolean;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setConfirmAbandon: (v: boolean) => void;
}) {
  return (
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
            {stage === 'hall' ? 'Hall' : 'Camp'}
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
      <NoteButton />
      <button
        type="button"
        className="ghost small look-button"
        title={
          stage === 'hall'
            ? 'Look: see the settlement or map full screen'
            : 'Look: see the camp or map full screen'
        }
        onClick={() => setLooking(true)}
      >
        <EyeIcon />
        <span>Look</span>
      </button>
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
}
