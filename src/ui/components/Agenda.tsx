import { getBriefing } from '../../content/index.ts';
import { fill, type GameState, presenterOf } from '../../engine/index.ts';
import { Icon } from './Icon.tsx';
import { Portrait } from './Portrait.tsx';
import './Agenda.css';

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
            <Icon name="hunting-horn" size={14} /> The hunt
          </button>
        )}
        {state.pending.map((p) => {
          const b = getBriefing(p.briefingId);
          const presenter = presenterOf(state, b);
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
              <span className="agenda-title">{fill(b.title, state)}</span>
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
