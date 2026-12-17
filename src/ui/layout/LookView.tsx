import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Stage } from './stage.ts';

/** The eye glyph (the game-icons set has none). */
export function EyeIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7S18.5 19 12 19 1.5 12 1.5 12Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3.2" fill="currentColor" />
    </svg>
  );
}

/**
 * A full-screen look at the scene or the map, under the top and status bars. No game actions
 * live here. Closes on the Close button, Escape, or the browser/Android back button (it owns a
 * history entry while open).
 *
 * `scenes` is keyed by stage so later presets can supply a settlement or realm view.
 */
export function LookView({
  stage,
  scenes,
  map,
  top,
  initialWhich = 'scene',
  onClose,
}: {
  stage: Stage;
  scenes: Partial<Record<Stage, ReactNode>>;
  map: ReactNode;
  /** Distance in px from the top of the shell to just under the status bar. */
  top: number;
  initialWhich?: 'scene' | 'map';
  onClose: () => void;
}) {
  const [which, setWhich] = useState<'scene' | 'map'>(initialWhich);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const ownsEntry = useRef(false);

  useEffect(() => {
    window.history.pushState({ macrocosmLook: true }, '');
    ownsEntry.current = true;
    const onPop = () => {
      ownsEntry.current = false;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('keydown', onKey);
      // Closed some other way: drop the history entry we added.
      if (ownsEntry.current) {
        ownsEntry.current = false;
        window.history.back();
      }
    };
  }, []);

  const scene = scenes[stage] ?? scenes.fire;
  return (
    <div className="look-view" data-testid="look-view" style={{ top }}>
      <div className="look-bar">
        <div className="view-toggle" role="tablist" aria-label="What to look at">
          <button
            type="button"
            role="tab"
            aria-selected={which === 'scene'}
            className={which === 'scene' ? 'active' : ''}
            onClick={() => setWhich('scene')}
          >
            {stage === 'hall' ? 'Hall' : 'Camp'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={which === 'map'}
            className={which === 'map' ? 'active' : ''}
            onClick={() => setWhich('map')}
          >
            Map
          </button>
        </div>
        <button type="button" className="ghost small look-close" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="look-body">{which === 'map' ? map : scene}</div>
    </div>
  );
}
