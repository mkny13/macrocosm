import { getSetPiece } from '../../content/index.ts';
import { type GameState, WAR_SETPIECE_ID } from '../../engine/index.ts';
import { matterPresenter, matterTitle } from '../matterView.ts';
import { Icon } from './Icon.tsx';
import { Portrait } from './Portrait.tsx';
import './Agenda.css';

function safeSetPiece(id: string) {
  try {
    return getSetPiece(id);
  } catch {
    return undefined;
  }
}

/** A strip pinned above the feed: what needs the chief's word this season. */
export function Agenda({
  state,
  onJump,
}: {
  state: GameState;
  /** Scrolls the feed to a matter (its instance id) or to the set piece ('setpiece'). */
  onJump: (target: string) => void;
}) {
  const answered = (id: string) => state.orders.some((o) => o.instanceId === id);
  const open = state.pending.filter((p) => !answered(p.instanceId));
  const count = open.length + (state.setPiece ? 1 : 0);
  const setPieceDef = state.setPiece ? safeSetPiece(state.setPiece.defId) : undefined;
  const label =
    count === 0
      ? 'All matters answered'
      : `${count} ${count === 1 ? 'matter needs' : 'matters need'} you`;
  if (state.pending.length === 0 && !state.setPiece) return null;
  return (
    <nav className="agenda" aria-label="Agenda">
      <div className="agenda-count" data-testid="agenda-count">
        {label}
      </div>
      <div className="agenda-chips">
        {state.setPiece && (
          <button
            type="button"
            className="agenda-chip setpiece"
            data-testid="agenda-setpiece"
            onClick={() => onJump('setpiece')}
          >
            <Icon
              name={
                setPieceDef?.clanMeet
                  ? 'campfire'
                  : setPieceDef?.id === WAR_SETPIECE_ID
                    ? 'crossed-swords'
                    : 'hunting-horn'
              }
              size={14}
            />{' '}
            {setPieceDef?.title ?? 'Set piece'}
          </button>
        )}
        {state.pending.map((p) => {
          const presenter = matterPresenter(state, p);
          const done = answered(p.instanceId);
          return (
            <button
              type="button"
              key={p.instanceId}
              className={done ? 'agenda-chip done' : 'agenda-chip'}
              data-testid="agenda-chip"
              data-done={done}
              onClick={() => onJump(p.instanceId)}
            >
              {presenter && <Portrait c={presenter} size={20} badge={false} />}
              <span className="agenda-title">{matterTitle(state, p)}</span>
              {done && (
                <span role="img" aria-label="answered">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
