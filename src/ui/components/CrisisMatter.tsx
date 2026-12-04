import { getBriefing } from '../../content/index.ts';
import {
  type Action,
  fill,
  type GameState,
  OFFICE_TITLE,
  officeTitle,
  type Pending,
  presenterOf,
} from '../../engine/index.ts';
import { Portrait } from './Portrait.tsx';

/**
 * A coup that has broken (#259): flee, fight or bargain. Shows only what the chief can see
 * (believed standing); who really turned is told in the log after the choice.
 */
export function CrisisMatter({
  state,
  p,
  dispatch,
}: {
  state: GameState;
  p: Pending;
  dispatch: (a: Action) => void;
}) {
  const b = getBriefing(p.briefingId);
  const presenter = presenterOf(state, b);
  const plotter = state.characters.find((c) => c.id === p.crisis?.plotterId);
  const others = state.characters.filter((c) => c.alive && c.id !== plotter?.id);
  const trusted = others.filter((c) => c.perceived.loyalty >= 50);
  const doubted = others.filter((c) => c.perceived.loyalty < 50);
  const answer = (choice: 'fight' | 'bargain' | 'flee') =>
    dispatch({ type: 'answerCrisis', instanceId: p.instanceId, choice });
  const names = (list: typeof others) =>
    list.length ? list.map((c) => c.name).join(', ') : 'no one';
  return (
    <div className="briefing-thread" data-testid="crisis">
      <div className="msg from-advisor briefing">
        {presenter && <Portrait c={presenter} size={36} />}
        <div className="bubble">
          <div className="speaker">
            {presenter ? `${presenter.name}, ${officeTitle(presenter.office)}` : 'The council'}
          </div>
          <h3>{fill(b.title, state)}</h3>
          <p>{fill(b.body, state, presenter)}</p>
          {plotter && (
            <p data-testid="crisis-plotter">
              <strong>{plotter.name}</strong> leads the armed men.
            </p>
          )}
          <p className="muted small" data-testid="crisis-sides">
            You would trust: {names(trusted)}. You are unsure of: {names(doubted)}.
          </p>
          <div className="options" data-testid="crisis-options">
            {b.options.map((o) => (
              <button
                key={o.id}
                type="button"
                className="option"
                data-testid={`crisis-${o.id}`}
                onClick={() => answer(o.id as 'fight' | 'bargain' | 'flee')}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
