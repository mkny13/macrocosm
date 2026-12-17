import type { ReactNode } from 'react';
import { type GameState, officeTitle } from '../../engine/index.ts';
import { Portrait } from '../components/Portrait.tsx';
import { councilBadgeCount, PhoneStage, type StageTab, useStageTab } from './Shell.tsx';

function pendingCountFor(state: GameState, advisorId: string): number {
  return state.pending.filter(
    (p) =>
      p.presenterId === advisorId &&
      !p.candidates &&
      !state.orders.some((o) => o.instanceId === p.instanceId),
  ).length;
}

function HallSeats({
  state,
  selectedId,
  onSelectAdvisor,
}: {
  state: GameState;
  selectedId?: string | null;
  onSelectAdvisor?: (id: string) => void;
}) {
  const council = state.characters.filter((c) => c.alive);
  return (
    <aside className="hall-seats" aria-label="Council seats" data-testid="hall-seats">
      <div className="hall-seats-head">
        <span>The Hall</span>
        <span className="muted small">{council.length} seated</span>
      </div>
      <div className="hall-seats-list">
        {council.map((c) => {
          const waiting = pendingCountFor(state, c.id);
          const isSelected = selectedId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              className={isSelected ? 'hall-seat selected' : 'hall-seat'}
              onClick={() => onSelectAdvisor?.(c.id)}
            >
              <Portrait c={c} size={32} badge={false} />
              <span className="hall-seat-meta">
                <strong>{c.name}</strong>
                <span className="muted small">{officeTitle(c.office)}</span>
              </span>
              {waiting > 0 && (
                <span className="ctab-dot" role="img" aria-label={`${waiting} matter waiting`} />
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}

/**
 * The hall: the chiefdom era preset (D-046).
 * Desktop arranges council seats around the hall on the left, conversation central, and the
 * settlement scene or map on the right. Phones keep the same three bottom-tab slots.
 */
export function HallLayout({
  state,
  phone,
  view,
  camp,
  map,
  council,
  selectedId,
  onSelectAdvisor,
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
  selectedId?: string | null;
  onSelectAdvisor?: (id: string) => void;
  inert?: boolean;
  councilRequest?: number;
  replaying?: boolean;
  onTabChange?: (tab: StageTab) => void;
}) {
  const badge = councilBadgeCount(state);
  const [tab, setTab] = useStageTab({ badge, councilRequest, replaying, onTabChange });

  if (!phone) {
    return (
      <main className="stage hall-stage" data-testid="hall-layout" inert={inert || undefined}>
        <HallSeats state={state} selectedId={selectedId} onSelectAdvisor={onSelectAdvisor} />
        {council}
        <section
          className="hall-visual"
          aria-label={view === 'map' ? 'Map of reports' : 'Settlement'}
        >
          {view === 'map' ? map : camp}
        </section>
      </main>
    );
  }

  const phoneHall = (
    <div className="hall-phone-pane">
      <div className="hall-phone-visual">{camp}</div>
      <HallSeats state={state} selectedId={selectedId} onSelectAdvisor={onSelectAdvisor} />
    </div>
  );

  return (
    <PhoneStage
      tab={tab}
      setTab={setTab}
      badge={badge}
      firstLabel="Hall"
      camp={phoneHall}
      council={council}
      map={map}
      inert={inert}
      stageClassName="hall-stage"
      testId="hall-layout"
    />
  );
}
