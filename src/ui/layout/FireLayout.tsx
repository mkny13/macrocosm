import type { ReactNode } from 'react';
import type { GameState } from '../../engine/index.ts';
import { councilBadgeCount, PhoneStage, type StageTab, useStageTab } from './Shell.tsx';

export type FireTab = StageTab;
export { councilBadgeCount };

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
  const [tab, setTab] = useStageTab({ badge, councilRequest, replaying, onTabChange });

  if (!phone) {
    return (
      <main className="stage" inert={inert || undefined}>
        {view === 'map' ? map : camp}
        {council}
      </main>
    );
  }

  return (
    <PhoneStage
      tab={tab}
      setTab={setTab}
      badge={badge}
      firstLabel="Camp"
      camp={camp}
      council={council}
      map={map}
      inert={inert}
    />
  );
}
