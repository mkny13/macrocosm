import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameState } from '../../engine/index.ts';
import './Shell.css';

export type StageTab = 'camp' | 'council' | 'map';

/** Matters and set pieces still waiting for the leader's order. */
export function councilBadgeCount(state: GameState): number {
  const unordered = state.pending.filter(
    (p) => !p.candidates && !state.orders.some((o) => o.instanceId === p.instanceId),
  ).length;
  return unordered + (state.setPiece ? 1 : 0);
}

/** Shared phone tab state: opens on Council when work waits, flips to Camp during replays. */
export function useStageTab({
  badge,
  councilRequest = 0,
  replaying = false,
  onTabChange,
}: {
  badge: number;
  councilRequest?: number;
  replaying?: boolean;
  onTabChange?: (tab: StageTab) => void;
}) {
  const [tab, setTab] = useState<StageTab>(badge > 0 ? 'council' : 'camp');
  useEffect(() => {
    onTabChange?.(tab);
  }, [tab, onTabChange]);

  const prevBadge = useRef(badge);
  useEffect(() => {
    if (prevBadge.current === 0 && badge > 0) setTab('council');
    prevBadge.current = badge;
  }, [badge]);

  useEffect(() => {
    if (councilRequest > 0) setTab('council');
  }, [councilRequest]);

  const wasReplaying = useRef(false);
  useEffect(() => {
    if (replaying) setTab('camp');
    else if (wasReplaying.current && badge > 0) setTab('council');
    wasReplaying.current = replaying;
  }, [replaying, badge]);

  return [tab, setTab] as const;
}

/** Shared phone three-pane stage and bottom tab bar. */
export function PhoneStage({
  tab,
  setTab,
  badge,
  firstLabel,
  camp,
  council,
  map,
  inert,
  stageClassName,
  testId,
}: {
  tab: StageTab;
  setTab: (tab: StageTab) => void;
  badge: number;
  firstLabel: string;
  camp: ReactNode;
  council: ReactNode;
  map: ReactNode;
  inert?: boolean;
  stageClassName?: string;
  testId?: string;
}) {
  const tabs: { id: StageTab; label: string; aria?: string }[] = [
    { id: 'camp', label: firstLabel },
    { id: 'council', label: 'Council' },
    { id: 'map', label: 'Map', aria: 'Map of reports' },
  ];
  const paneClass = (id: StageTab) => (tab === id ? 'pane active' : 'pane');
  return (
    <>
      <main
        className={`stage phone-stage ${stageClassName ?? ''}`.trim()}
        data-testid={testId}
        inert={inert || undefined}
      >
        <div className={paneClass('camp')} data-pane="camp" inert={tab !== 'camp' || undefined}>
          {camp}
        </div>
        <div
          className={paneClass('council')}
          data-pane="council"
          inert={tab !== 'council' || undefined}
        >
          {council}
        </div>
        <div className={paneClass('map')} data-pane="map" inert={tab !== 'map' || undefined}>
          {map}
        </div>
      </main>
      <nav className="bottom-tabs" inert={inert || undefined}>
        <div role="tablist" aria-label="Sections" className="bottom-tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-tab={t.id}
              aria-selected={tab === t.id}
              aria-label={t.aria}
              className={tab === t.id ? 'active' : ''}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.id === 'council' && badge > 0 && (
                <span className="tab-badge" data-testid="council-badge">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}

/**
 * The app frame every era preset plugs into: a 100dvh column where the top bar and status bar
 * never scroll and only panes inside the body do.
 */
export function Shell({
  className,
  topBar,
  statusBar,
  look,
  children,
}: {
  className?: string;
  topBar: ReactNode;
  statusBar: ReactNode;
  /** When set, a full-screen look overlay is shown under the bars. */
  look?: ReactNode | ((top: number) => ReactNode);
  children: ReactNode;
}) {
  const barsRef = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    if (look) setTop(barsRef.current?.offsetHeight ?? 0);
  }, [look]);
  return (
    <div className={`game shell ${className ?? ''}`}>
      <div className="top-sticky" ref={barsRef}>
        {topBar}
        {statusBar}
      </div>
      {children}
      {typeof look === 'function' ? look(top) : look}
    </div>
  );
}
