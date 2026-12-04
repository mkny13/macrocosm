import { useState } from 'react';
import {
  ADVISOR_GREETINGS,
  COACHED_STEPS,
  INTRO_BEATS,
  INTRO_CONTENT,
} from '../../content/index.ts';
import {
  type Action,
  type Character,
  fill,
  type GameState,
  introSlideText,
  OFFICE_TITLE,
  officeTitle,
} from '../../engine/index.ts';
import { AdvisorSheet } from './AdvisorSheet.tsx';
import { LeaderPortrait, Portrait } from './Portrait.tsx';
import './Intro.css';

export interface IntroProps {
  state: GameState;
  onComplete: () => void;
  onSkip: () => void;
  initialPhase?: 'slides' | 'council' | 'coached';
  onPhaseChange?: (phase: 'slides' | 'council' | 'coached') => void;
  coachedStep?: number;
  onCoachedStepChange?: (step: number) => void;
  dispatch?: (a: Action) => void;
}

export function Intro({
  state,
  onComplete,
  onSkip,
  initialPhase = 'slides',
  onPhaseChange,
  coachedStep: externalStep,
  onCoachedStepChange,
  dispatch,
}: IntroProps) {
  const [phase, setPhaseState] = useState<'slides' | 'council' | 'coached'>(initialPhase);
  const [slideIdx, setSlideIdx] = useState(0);
  const [internalCoachedStep, setInternalCoachedStep] = useState(0);
  const [selectedAdvisor, setSelectedAdvisor] = useState<Character | null>(null);

  const currentCoachedStep = externalStep !== undefined ? externalStep : internalCoachedStep;

  const setPhase = (p: 'slides' | 'council' | 'coached') => {
    setPhaseState(p);
    onPhaseChange?.(p);
  };

  const setCoachedStep = (step: number) => {
    setInternalCoachedStep(step);
    onCoachedStepChange?.(step);
  };

  const hasClaudeVoice =
    typeof window !== 'undefined' && Boolean((window as unknown as { claude?: unknown }).claude);

  const startingAdvisors = state.characters.filter((c) => c.alive);
  const currentSlide = INTRO_BEATS[slideIdx] ?? INTRO_BEATS[0]!;
  const slideText = introSlideText(state, currentSlide);

  return (
    <div
      className={`intro-container intro-phase-${phase} coach-step-${currentCoachedStep + 1}`}
      data-testid="intro-container"
    >
      {phase === 'slides' && (
        <div className="title intro-overlay">
          <div className="intro-header">
            <LeaderPortrait seed={state.leaderName} size={48} />
            <div className="who">
              <strong>{state.leaderName}</strong>
              <span className="muted small"> of {state.tribeName}</span>
            </div>
            <button type="button" className="ghost small skip-telling" onClick={onSkip}>
              Skip the telling
            </button>
          </div>

          <div className="paper intro-slide-paper" data-testid="intro-slide">
            <h2>{slideText.title}</h2>
            <p className="intro-body">{slideText.body}</p>

            <div className="intro-controls">
              <button
                type="button"
                className="ghost"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              >
                Previous
              </button>
              <span className="intro-counter">
                {slideIdx + 1} / {INTRO_BEATS.length}
              </span>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  if (slideIdx < INTRO_BEATS.length - 1) {
                    setSlideIdx((i) => i + 1);
                  } else {
                    setPhase('council');
                  }
                }}
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'council' && (
        <div className="title intro-overlay" data-testid="council-intro">
          <div className="intro-header">
            <LeaderPortrait seed={state.leaderName} size={48} />
            <div className="who">
              <strong>{state.leaderName}</strong>
              <span className="muted small"> of {state.tribeName}</span>
            </div>
            <button type="button" className="ghost small skip-telling" onClick={onSkip}>
              Skip the telling
            </button>
          </div>

          <div className="paper intro-council-paper">
            <h2>The Council at the Fire</h2>
            <p className="tagline">
              Your predecessor is gone. Two advisors step forward from the shadows of{' '}
              {fill('{here}', state)} to speak.
            </p>

            <div className="council-intro-cards">
              {startingAdvisors.map((advisor) => {
                const greetingDef = ADVISOR_GREETINGS.find((g) => g.office === advisor.office);
                const dialogue = greetingDef
                  ? fill(greetingDef.dialogue, state, advisor)
                  : `${advisor.name} bows solemnly.`;
                return (
                  <div key={advisor.id} className="council-advisor-card">
                    <div className="advisor-card-top">
                      <Portrait c={advisor} size={56} />
                      <div className="advisor-card-meta">
                        <strong>{advisor.name}</strong>
                        <span className="muted small">{officeTitle(advisor.office)}</span>
                      </div>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => setSelectedAdvisor(advisor)}
                      >
                        Inspect dossier
                      </button>
                    </div>
                    <blockquote className="advisor-dialogue">"{dialogue}"</blockquote>
                  </div>
                );
              })}
            </div>

            {hasClaudeVoice && (
              <div className="voice-intro" data-testid="voice-intro">
                <p>
                  <strong>The Council Voices:</strong> {INTRO_CONTENT.voiceIntro}
                </p>
              </div>
            )}

            <div className="intro-controls">
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setPhase('slides');
                  setSlideIdx(INTRO_BEATS.length - 1);
                }}
              >
                Previous
              </button>
              <button type="button" className="primary" onClick={() => setPhase('coached')}>
                Proceed to council
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'coached' && (
        <div className="coached-matter-card" data-testid="coached-matter">
          <div className="coached-header">
            <span className="coached-badge">Coached Matter</span>
            <span className="muted small">
              Step {currentCoachedStep + 1} of {COACHED_STEPS.length}
            </span>
            <button type="button" className="ghost small skip-telling" onClick={onComplete}>
              Skip guide
            </button>
          </div>

          <div className="coached-content">
            <h3>{COACHED_STEPS[currentCoachedStep]?.title}</h3>
            <p>{COACHED_STEPS[currentCoachedStep]?.instruction}</p>
          </div>

          <div className="coached-controls">
            <button
              type="button"
              className="ghost small"
              onClick={() => {
                if (currentCoachedStep > 0) {
                  setCoachedStep(currentCoachedStep - 1);
                } else {
                  setPhase('council');
                }
              }}
            >
              {currentCoachedStep > 0 ? 'Previous' : 'Back to council'}
            </button>

            {currentCoachedStep < COACHED_STEPS.length - 1 ? (
              <button
                type="button"
                className="primary small"
                onClick={() => setCoachedStep(currentCoachedStep + 1)}
              >
                Next step
              </button>
            ) : (
              <button type="button" className="primary small" onClick={onComplete}>
                Begin ruling
              </button>
            )}
          </div>
        </div>
      )}

      {selectedAdvisor && (
        <AdvisorSheet
          state={state}
          c={selectedAdvisor}
          onClose={() => setSelectedAdvisor(null)}
          onTreat={(t) => {
            dispatch?.({
              type: 'treat',
              characterId: selectedAdvisor.id,
              treatment: t,
            });
          }}
          dispatch={dispatch}
        />
      )}
    </div>
  );
}
