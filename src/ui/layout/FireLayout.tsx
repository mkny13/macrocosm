import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { GameState } from '../../engine/index.ts';

export type FireTab = 'camp' | 'council' | 'map';

/** Matters and set pieces still waiting for the leader's order. */
export function councilBadgeCount(state: GameState): number {
  const unordered = state.pending.filter(
    (p) => !p.candidates && !state.orders.some((o) => o.instanceId === p.instanceId),
  ).length;
  return unordered + (state.setPiece ? 1 : 0);
}

const TABS: { id: FireTab; label: string; aria?: string }[] = [
  { id: 'camp', label: 'Camp' },
  { id: 'council', label: 'Council' },
  { id: 'map', label: 'Map', aria: 'Map of reports' },
];

/**
 * The fire: the first era preset. Desktop is camp-or-map left, council right. Phones show one
 * pane at a time under bottom tabs; every pane stays mounted so scroll positions survive.
 */
export function FireLayout({
  state,
  phone,
  view,
  camp,
  map,
  council,
  inert,
  councilRequest = 0,
  replaying = false,
  onTabChange,
}: {
  state: GameState;
  phone: boolean;
  view: 'camp' | 'map';
  camp: ReactNode;
  map: ReactNode;
  council: ReactNode;
  inert?: boolean;
  /** Bump to bring the council pane forward on phones (an advisor was opened elsewhere). */
  councilRequest?: number;
  /** A season replay is playing: phones bring the camp forward to watch it, then the council back. */
  replaying?: boolean;
  onTabChange?: (tab: FireTab) => void;
}) {
  const badge = councilBadgeCount(state);
  const [tab, setTab] = useState<FireTab>(badge > 0 ? 'council' : 'camp');
  useEffect(() => {
    onTabChange?.(tab);
  }, [tab, onTabChange]);
  const prevBadge = useRef(badge);
  useEffect(() => {
    // New work arriving (e.g. a new season) brings the leader back to the council.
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

  if (!phone) {
    return (
      <main className="stage" inert={inert || undefined}>
        {view === 'map' ? map : camp}
        {council}
      </main>
    );
  }

  const paneClass = (id: FireTab) => (tab === id ? 'pane active' : 'pane');
  return (
    <>
      <main className="stage phone-stage" inert={inert || undefined}>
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
          {TABS.map((t) => (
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
