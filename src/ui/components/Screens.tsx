import { useState } from 'react';
import { BRIEFINGS } from '../../content/index.ts';
import {
  AGENDA_HINT,
  type GameState,
  OFFICE_TITLE,
  SEASONS,
  seasonOf,
  WIN_POPULATION,
  yearOf,
} from '../../engine/index.ts';
import { Portrait } from './Portrait.tsx';

export function Title({ onStart }: { onStart: (seed?: number) => void }) {
  const [seed, setSeed] = useState('');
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
        <button
          type="button"
          className="primary"
          onClick={() => onStart(seed ? Number(seed) : undefined)}
        >
          Begin
        </button>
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

export function GameOver({
  state,
  onNew,
  onQuit,
}: {
  state: GameState;
  onNew: () => void;
  onQuit: () => void;
}) {
  const won = state.status.kind === 'won';
  const reason = state.status.kind === 'playing' ? '' : state.status.reason;
  const name = (id: string) => state.characters.find((c) => c.id === id)?.name ?? '?';
  const notable = state.resolutions.filter((r) => r.lied || r.diverted || r.misunderstood);
  return (
    <div className="title">
      <h1>{won ? 'A chiefdom is born' : 'The end of your rule'}</h1>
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
          {state.characters.map((c) => (
            <li key={c.id}>
              <Portrait c={c} size={40} /> <strong>{c.name}</strong> ({OFFICE_TITLE[c.office]}
              {c.alive ? '' : ', gone'}): skill {c.traits.competence}, loyalty {c.traits.loyalty},
              ambition {c.traits.ambition}, honesty {c.traits.honesty}. Secretly{' '}
              {AGENDA_HINT[c.agenda]}.
            </li>
          ))}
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
