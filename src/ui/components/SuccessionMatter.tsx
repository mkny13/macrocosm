import { type Action, type GameState, officeTitle, type Pending } from '../../engine/index.ts';

const CAUSE: Record<string, string> = {
  age: 'Age took them',
  illness: 'Sickness took them',
  wounds: 'Their wounds took them',
};

/**
 * The chief is dead and the band must acclaim a successor (#398). Shows each candidate and their
 * backer's name and office (as the chief sees them); never true power.
 */
export function SuccessionMatter({
  state,
  p,
  dispatch,
}: {
  state: GameState;
  p: Pending;
  dispatch: (a: Action) => void;
}) {
  const m = p.succession;
  if (!m) return null;
  const answer = (speakFor: number | null) =>
    dispatch({ type: 'answerSuccession', instanceId: p.instanceId, speakFor });
  return (
    <div className="briefing-thread" data-testid="succession">
      <div className="msg from-advisor briefing">
        <div className="bubble">
          <div className="speaker">The council</div>
          <h3>{m.deadName} is dead</h3>
          <p>
            {CAUSE[m.cause] ?? 'Death took them'}. The fire burns low and the band gathers. Someone
            must be raised in their place, and whoever it is, the council will have to be won all
            over again.
          </p>
          <ul data-testid="succession-candidates">
            {m.candidates.map((c) => {
              const backer = c.backerId
                ? state.characters.find((x) => x.id === c.backerId)
                : undefined;
              return (
                <li key={c.name}>
                  <strong>{c.name}</strong>{' '}
                  {backer
                    ? `is backed by ${backer.name}, ${officeTitle(backer.office)}.`
                    : 'is put forward by the elders of the band.'}
                </li>
              );
            })}
          </ul>
          <div className="options" data-testid="succession-options">
            {m.candidates.map((c, i) => (
              <button
                key={c.name}
                type="button"
                className="option"
                data-testid={`succession-speak-${i}`}
                onClick={() => answer(i)}
              >
                Speak for {c.name}
              </button>
            ))}
            <button
              type="button"
              className="option"
              data-testid="succession-aside"
              onClick={() => answer(null)}
            >
              Stand aside
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
