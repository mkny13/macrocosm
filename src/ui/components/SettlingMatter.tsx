import { useState } from 'react';
import { POLITY_DEFS, SETTLING_CONTENT, VOICES } from '../../content/index.ts';
import {
  type Action,
  type GameState,
  moodWords,
  officeTitle,
  type Pending,
  type Polity,
  polityAdvisorStances,
  type SettlingChoice,
} from '../../engine/index.ts';
import { Portrait } from './Portrait.tsx';

/**
 * The settling decision (#401, #402): the council's fight over whether to stop wandering,
 * the voices of the people, the choice of first political system, and the chief's choice
 * (Settle / Force it / Let it rest).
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
  const [selectedPolity, setSelectedPolity] = useState<Polity | undefined>(undefined);
  const m = p.settling;
  if (!m) return null;
  const presenter = state.characters.find((c) => c.id === m.presenterId);
  const answer = (choice: SettlingChoice) =>
    dispatch({
      type: 'answerSettling',
      instanceId: p.instanceId,
      choice,
      ...(selectedPolity && choice !== 'drop' ? { polity: selectedPolity } : {}),
    });
  const pitch = SETTLING_CONTENT.pitch.replace(/\{presenter\}/g, presenter?.name ?? 'An advisor');
  const voiceSummary = VOICES.map((v) => {
    const mood = state.voices[v.id]?.believedMood ?? 0;
    return `${v.name}: ${moodWords(mood)}`;
  }).join(' · ');
  const polityStances = polityAdvisorStances(state);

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
          <div className="polity-choice" data-testid="settling-polity-choice">
            <p className="muted small">
              <strong>Choose how the settlement will be ruled:</strong>
            </p>
            <div className="options">
              {POLITY_DEFS.map((pol) => {
                const backers = polityStances
                  .filter((st) => st.favours === pol.id)
                  .map((st) => state.characters.find((c) => c.id === st.characterId)?.name)
                  .filter((n): n is string => Boolean(n));
                const active = selectedPolity === pol.id;
                return (
                  <button
                    key={pol.id}
                    type="button"
                    className={`option${active ? ' active' : ' secondary'}`}
                    data-testid={`polity-${pol.id}`}
                    aria-pressed={active}
                    onClick={() => setSelectedPolity(pol.id)}
                  >
                    <strong>{pol.name}</strong> — {pol.summary}
                    {backers.length > 0 && (
                      <span className="muted small"> (Favoured by: {backers.join(', ')})</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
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
