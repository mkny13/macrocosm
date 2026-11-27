import { useState } from 'react';
import { BRIEFINGS } from '../../content/index.ts';
import {
  type GameState,
  getMotivator,
  OFFICE_TITLE,
  SEASONS,
  seasonOf,
  WIN_POPULATION,
  yearOf,
} from '../../engine/index.ts';
import { Portrait } from './Portrait.tsx';

export function Title({
  onStart,
  voices,
  skipIntro: propSkipIntro,
  onToggleSkipIntro,
}: {
  onStart: (seed?: number) => void;
  /** Whether advisors can speak freely here (claude.ai only). */
  voices?: 'checking' | 'on' | 'blocked' | 'outside';
  skipIntro?: boolean;
  onToggleSkipIntro?: (skip: boolean) => void;
}) {
  const [seed, setSeed] = useState('');
  const [localSkip, setLocalSkip] = useState(() => {
    try {
      return localStorage.getItem('macrocosm.skipIntro') === 'true';
    } catch {
      return false;
    }
  });

  const isSkip = propSkipIntro !== undefined ? propSkipIntro : localSkip;

  const handleToggle = (checked: boolean) => {
    setLocalSkip(checked);
    try {
      localStorage.setItem('macrocosm.skipIntro', String(checked));
    } catch {}
    onToggleSkipIntro?.(checked);
  };

  return (
    <div className="title">
      <h1>Macrocosm</h1>
      <p className="tagline">
        You do not move armies. You choose who does, and you hear what they choose to tell you.
      </p>
      <div className="paper">
        <p>
          You lead a small tribe. Each season your four advisors bring you matters to decide. You
          choose what is done and who does it. They may misunderstand you, fail you, bend your
          orders to their own ends, or lie about how it went. Treat them well or badly; either has a
          price. The winter count reveals the truth, sometimes.
        </p>
        <p>
          <strong>Goal:</strong> grow to {WIN_POPULATION} people and unite the clans into a
          chiefdom. Don't starve, don't scatter, don't get overthrown.
        </p>
        {voices === 'on' && (
          <p className="small" data-testid="voices">
            <strong>Voices on.</strong> Use Summon at the top, or Speak in any advisor's dossier, to
            talk with them freely.
          </p>
        )}
        {voices === 'blocked' && (
          <p className="small warn" data-testid="voices">
            Voices off: Claude can't be reached from this view. Open the link on claude.ai in a
            browser, signed in.
          </p>
        )}
        <button
          type="button"
          className="primary"
          onClick={() => onStart(seed ? Number(seed) : undefined)}
        >
          Begin
        </button>
        <label className="skip-intro">
          <input
            type="checkbox"
            checked={isSkip}
            onChange={(e) => handleToggle(e.target.checked)}
          />
          Skip the telling
        </label>
        <label className="seed">
          Seed (optional, to replay a world):{' '}
          <input
            inputMode="numeric"
            value={seed}
            onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))}
          />
        </label>
      </div>
    </div>
  );
}

export function Triumph({ state, onContinue }: { state: GameState; onContinue: () => void }) {
  return (
    <div className="title">
      <h1>A Triumph: The Gathering of Clans</h1>
      <p className="tagline">The first great turning point of your people.</p>
      <div className="paper">
        <p className="big">
          The fires of a dozen clans burn together under the night sky. For the first time in
          memory, the valleys answer to a single voice: {state.leaderName}'s. The people of{' '}
          {state.tribeName} are no longer a scattered band; a chiefdom is born.
        </p>
        <p className="muted">
          Year {yearOf(state.turn)} · seed {state.seed} · {state.resources.population} people
          gathered
        </p>
        <p>
          Yet a chiefdom is heavier than a tribe. Other clans watch from beyond the hills, and
          within your council, ambition only grows. Your people await your command.
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={onContinue}>
            Continue ruling
          </button>
        </div>
      </div>
    </div>
  );
}

export function GameOver({
  state,
  onNew,
  onQuit,
}: {
  state: GameState;
  onNew: () => void;
  onQuit: () => void;
}) {
  const reason = state.status.kind === 'lost' ? state.status.reason : '';
  const name = (id: string) => state.characters.find((c) => c.id === id)?.name ?? '?';
  const notable = state.resolutions.filter((r) => r.lied || r.diverted || r.misunderstood);
  return (
    <div className="title">
      <h1>The end of your rule</h1>
      <div className="paper">
        <p className="big">{reason}</p>
        <p className="muted">
          Year {yearOf(state.turn)} · seed {state.seed} · {state.resources.population} people
        </p>
        <h3>What really happened</h3>
        {notable.length === 0 ? (
          <p>Your advisors served you faithfully, as far as anyone knows.</p>
        ) : (
          <ul className="truth">
            {notable.map((r) => {
              const b = BRIEFINGS.find((x) => x.id === r.briefingId);
              const ordered = b?.options.find((o) => o.id === r.orderedOptionId)?.label;
              const did = b?.options.find((o) => o.id === r.executedOptionId)?.label;
              return (
                <li key={r.instanceId}>
                  <strong>
                    {SEASONS[seasonOf(r.turn)]} y{yearOf(r.turn)}, {name(r.delegateId)}:
                  </strong>{' '}
                  {r.misunderstood && (
                    <>
                      misunderstood "{ordered}" and did "{did}".{' '}
                    </>
                  )}
                  {r.diverted && <>bent the order to serve themselves. </>}
                  {r.lied && <>told you it went well; it was a {r.outcome}. </>}
                  {r.exposed ? <em>(you found out)</em> : <em>(you never knew)</em>}
                </li>
              );
            })}
          </ul>
        )}
        <h3>Who they really were</h3>
        <ul className="truth people">
          {state.characters.map((c) => {
            const m = getMotivator(c.motivator);
            return (
              <li key={c.id}>
                <Portrait c={c} size={40} /> <strong>{c.name}</strong> ({OFFICE_TITLE[c.office]}
                {c.alive ? '' : ', gone'}): skill {c.traits.competence}, loyalty {c.traits.loyalty},
                ambition {c.traits.ambition}, honesty {c.traits.honesty}. True motivator: {m.name} (
                {m.description.toLowerCase()}). Talents:{' '}
                {c.talents.map((t) => OFFICE_TITLE[t]).join(', ')}.
              </li>
            );
          })}
        </ul>
        <div className="actions">
          <button type="button" className="primary" onClick={onNew}>
            Rule again
          </button>
          <button type="button" className="ghost" onClick={onQuit}>
            Title screen
          </button>
        </div>
      </div>
    </div>
  );
}
