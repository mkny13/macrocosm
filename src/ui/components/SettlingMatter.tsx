import { SETTLING_CONTENT, VOICES } from '../../content/index.ts';
import {
  type Action,
  type GameState,
  moodWords,
  officeTitle,
  type Pending,
  type SettlingChoice,
} from '../../engine/index.ts';
import { Portrait } from './Portrait.tsx';

/**
 * The settling decision (#401): the council's fight over whether to stop wandering,
 * the voices of the people, and the chief's choice (Settle / Force it / Let it rest).
 */
export function SettlingMatter({
  state,
  p,
  dispatch,
}: {
  state: GameState;
  p: Pending;
  dispatch: (a: Action) => void;
}) {
  const m = p.settling;
  if (!m) return null;
  const presenter = state.characters.find((c) => c.id === m.presenterId);
  const answer = (choice: SettlingChoice) =>
    dispatch({ type: 'answerSettling', instanceId: p.instanceId, choice });
  const pitch = SETTLING_CONTENT.pitch.replace(/\{presenter\}/g, presenter?.name ?? 'An advisor');
  const voiceSummary = VOICES.map((v) => {
    const mood = state.voices[v.id]?.believedMood ?? 0;
    return `${v.name}: ${moodWords(mood)}`;
  }).join(' · ');

  const speakerLabel = presenter
    ? `${presenter.name}, ${officeTitle(presenter.office)}`
    : 'The council';

  return (
    <div className="briefing-thread" data-testid="settling">
      <div className="msg from-advisor briefing">
        {presenter && <Portrait c={presenter} size={36} />}
        <div className="bubble">
          <div className="speaker">{speakerLabel}</div>
          <h3>{SETTLING_CONTENT.title}</h3>
          <p>{pitch}</p>
          <ul className="settling-stances" data-testid="settling-stances">
            {m.stances.map((st) => {
              const c = state.characters.find((x) => x.id === st.characterId);
              if (!c) return null;
              return (
                <li key={st.characterId} data-testid={`settling-stance-${st.characterId}`}>
                  <strong>{c.name}</strong> ({officeTitle(c.office)},{' '}
                  {st.vote === 'for' ? 'for settling' : 'against'}): "{st.reason}"
                </li>
              );
            })}
          </ul>
          <p className="muted small" data-testid="settling-voices">
            Voices of the camp: {voiceSummary}
          </p>
          <p data-testid="settling-vote">
            <strong>{m.passed ? 'The council backs you.' : 'The vote goes against you.'}</strong>{' '}
            {m.passed ? SETTLING_CONTENT.votePassed : SETTLING_CONTENT.voteFailed}
          </p>
          <div className="options" data-testid="settling-options">
            {m.passed ? (
              <button
                type="button"
                className="option"
                data-testid="settling-settle"
                onClick={() => answer('settle')}
              >
                Settle here
              </button>
            ) : (
              <button
                type="button"
                className="option danger"
                data-testid="settling-force"
                onClick={() => answer('force')}
              >
                Force it
              </button>
            )}
            <button
              type="button"
              className="option secondary"
              data-testid="settling-drop"
              onClick={() => answer('drop')}
            >
              Let it rest
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
