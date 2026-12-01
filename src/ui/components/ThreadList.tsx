import { type GameState, threadCloseness } from '../../engine/index.ts';
import './ThreadList.css';

/**
 * Open leads the chief started (#180). Each shows only its title and how close it is to coming
 * back, in words; the clock's numbers are truth and never shown.
 */
export function ThreadList({ state }: { state: GameState }) {
  const waiting = (id: string) => state.pending.some((p) => p.parley?.threadId === id);
  const open = (state.threads ?? []).filter(
    (t) => t.status === 'open' || (t.status === 'fired' && waiting(t.id)),
  );
  if (!open.length) return null;
  return (
    <div className="threads" data-testid="threads">
      <div className="reply-label">Threads</div>
      <ul>
        {open.map((t) => {
          const word = t.status === 'fired' ? 'at the meet' : threadCloseness(t);
          return (
            <li key={t.id} className="thread-row" data-testid="thread-row">
              <span className="thread-title">{t.title}</span>
              <span className={`thread-closeness ${t.status === 'fired' ? 'close' : word}`}>
                {word}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
