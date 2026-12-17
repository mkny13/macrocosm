import { useEffect, useState } from 'react';
import './HallTour.css';

export const HALL_TOUR_KEY = 'macrocosm.hallTourSeen';

export function isHallTourSeen(): boolean {
  try {
    return localStorage.getItem(HALL_TOUR_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markHallTourSeen(): void {
  try {
    localStorage.setItem(HALL_TOUR_KEY, 'true');
  } catch {}
}

const TOUR_STEPS: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: 'Council seats around the hall',
    body: 'Your advisors no longer crowd one fire. Each office holder now keeps a seat around the hall — tap any seat to open their ear.',
  },
  {
    title: 'Council and agenda, front and centre',
    body: 'The council feed and pinned agenda now take the centre of the hall so orders, matters, and talk sit side by side.',
  },
  {
    title: 'The settlement and Look',
    body: 'Your huts, fields, and herds sit beside the hall — or tap Look at any time to view the settlement or map full screen.',
  },
  {
    title: 'The half-year beat',
    body: 'Time moves by sowing and harvest now. When every matter is answered, press End the beat to turn the half-year.',
  },
];

/**
 * One-time, skippable tour of what moved when entering the hall preset (D-046).
 */
export function HallTour({ onDismiss }: { onDismiss: () => void }) {
  const [step, setStep] = useState(0);
  const current = TOUR_STEPS[step] ?? TOUR_STEPS[0]!;
  const isLast = step === TOUR_STEPS.length - 1;

  const dismiss = () => {
    markHallTourSeen();
    onDismiss();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <div
      className="hall-tour-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tour of the hall"
      data-testid="hall-tour"
    >
      <div className="paper hall-tour-card">
        <div className="hall-tour-head">
          <span className="muted small">
            What moved · {step + 1} / {TOUR_STEPS.length}
          </span>
          <button type="button" className="ghost small" onClick={dismiss}>
            Skip tour
          </button>
        </div>
        <h2>{current.title}</h2>
        <p>{current.body}</p>
        <div className="hall-tour-actions">
          <button
            type="button"
            className="ghost"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            Back
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (isLast) dismiss();
              else setStep((s) => Math.min(TOUR_STEPS.length - 1, s + 1));
            }}
          >
            {isLast ? 'Begin ruling' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
