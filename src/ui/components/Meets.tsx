import { CLANS } from '../../content/index.ts';
import { type Action, type GameState, getNeighbors, PARLEY_COOLDOWN } from '../../engine/index.ts';
import './Ventures.css';

/**
 * "Go meet {clan}" (#238): offered for a met clan the chief believes is at or next to the camp,
 * unless a meet is already waiting or one was held lately. It reads only `believed`, never the
 * truth: if the speaker was wrong about where they are, the chief walks out to find no one.
 */
export function Meets({ state, dispatch }: { state: GameState; dispatch: (a: Action) => void }) {
  if (state.world.travel) return null;
  const near = new Set([state.world.here, ...getNeighbors(state.world.here)]);
  const list = state.clans.met.flatMap((id) => {
    const def = CLANS.find((c) => c.id === id);
    const place = state.clans.believed[id]?.placeId;
    if (!def || !place || !near.has(place)) return [];
    if (state.pending.some((p) => p.parley?.clanId === id)) return [];
    const last = state.clans.parleyed?.[id];
    if (last !== undefined && state.turn - last < PARLEY_COOLDOWN) return [];
    return [def];
  });
  if (!list.length) return null;
  return (
    <div className="ventures" data-testid="meets">
      <div className="reply-label">Neighbouring chiefs</div>
      {list.map((def) => (
        <div key={def.id} className="venture">
          <div>
            <strong>{def.name}</strong>
            <span className="muted small">{` · ${def.chief.name}`}</span>
            <p className="small muted">
              <button
                type="button"
                className="link"
                onClick={() => dispatch({ type: 'meetClan', clanId: def.id })}
              >
                Go meet {def.chief.name}
              </button>
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
