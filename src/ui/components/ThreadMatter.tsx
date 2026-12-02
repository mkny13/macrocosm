import type { Action, GameState, Pending } from '../../engine/index.ts';
import { CLAN_AMENDS_FOOD } from '../../engine/index.ts';
import { hasModel } from '../../llm/sample.ts';
import { matterPresenter, matterTitle, threadOf } from '../matterView.ts';
import { Portrait } from './Portrait.tsx';
import './ThreadList.css';

/**
 * A thread whose clock filled, back as a matter (#180). It has no fixed options: the chief settles
 * it their own way by talking (#153), and the ways are only suggestions. Left alone, it costs.
 */
export function ThreadMatter({
  state,
  p,
  onSelect,
  onTalk,
  dispatch,
}: {
  state: GameState;
  p: Pending;
  onSelect: (id: string) => void;
  onTalk?: (advisorIds: string[]) => void;
  dispatch?: (a: Action) => void;
}) {
  const t = threadOf(state, p);
  const presenter = matterPresenter(state, p);
  const situation = p.threadText?.situation ?? t?.stakes ?? '';
  const ways = p.threadText?.ways ?? [];
  return (
    <div className="briefing-thread" data-testid="briefing" data-thread={t?.id}>
      <div className="msg from-advisor briefing">
        {presenter && (
          <button
            type="button"
            className="avatar-btn"
            onClick={() => onSelect(presenter.id)}
            aria-label={`Open ${presenter.name}`}
          >
            <Portrait c={presenter} size={36} />
          </button>
        )}
        <div className="bubble">
          <div className="speaker">
            {presenter?.name ?? 'The council'}{' '}
            <span className="muted">· {p.interrupted ? 'it breaks in' : 'it comes back'}</span>
          </div>
          <h3>{matterTitle(state, p)}</h3>
          <p data-testid="matter-situation">{situation}</p>
          {ways.length > 0 && (
            <ul className="thread-ways" data-testid="thread-ways">
              {ways.map((w, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the model may repeat a way
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="reply matter-talk">
        {hasModel() ? (
          <button
            type="button"
            className="primary"
            data-testid="own-way"
            onClick={() => onTalk?.(presenter ? [presenter.id] : [])}
          >
            Settle it your own way: speak to {presenter?.name ?? 'the council'}
          </button>
        ) : t?.clan && dispatch ? (
          <button
            type="button"
            className="primary"
            data-testid="make-amends"
            onClick={() => dispatch({ type: 'settleClanThread', id: t.id })}
          >
            Send word and meat to make it right ({CLAN_AMENDS_FOOD} food)
          </button>
        ) : (
          <p className="muted small" data-testid="own-way">
            Only your own words can settle this, and there is no one to carry them. Left alone, it
            will cost you.
          </p>
        )}
      </div>
    </div>
  );
}
