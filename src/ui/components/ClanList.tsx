import { useState } from 'react';
import { CLANS } from '../../content/index.ts';
import { SEASONS, seasonOf, yearOf } from '../../engine/index.ts';
import type { GameState } from '../../engine/types.ts';
import { clanAge, REMEMBERED_WORDS, sizeWords } from '../clanView.ts';
import './ClanList.css';

function seasonYear(turn: number): string {
  return `${SEASONS[seasonOf(turn)] ?? 'Spring'} of year ${yearOf(turn)}`;
}

/** Met clans as the chief has heard of them (#235). Reads `clans.believed` only. */
export function ClanList({ state }: { state: GameState }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = state.clans.met.flatMap((id) => {
    const def = CLANS.find((c) => c.id === id);
    const b = state.clans.believed[id];
    return def && b ? [{ id, def, b }] : [];
  });
  if (!rows.length) return null;
  return (
    <div className="clans" data-testid="clans">
      <div className="reply-label">Clans</div>
      <ul>
        {rows.map(({ id, def, b }) => {
          const by = b.reporterId
            ? (state.characters.find((c) => c.id === b.reporterId)?.name ?? 'a messenger')
            : 'your own eyes';
          const isOpen = open === id;
          const remembered = b.remembered ?? [];
          return (
            <li key={id}>
              <button
                type="button"
                className={`clan-row clan-age-${clanAge(state.turn, b.lastHeard)}`}
                data-testid="clan-row"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : id)}
              >
                <span className="clan-name">{def.name}</span>
                <span className="clan-chief">chief {def.chief.name}</span>
                <span className="clan-facts">
                  {sizeWords(b.sizeGuess)}, {b.mood ?? 'mood unknown'}
                </span>
                <span className="clan-heard muted">
                  Last heard {seasonYear(b.lastHeard)}, from {by}
                </span>
              </button>
              {isOpen && (
                <ul className="clan-dossier" data-testid="clan-dossier">
                  {remembered.length ? (
                    remembered.map((r) => (
                      <li key={`${r.kind}-${r.turn}`}>
                        {REMEMBERED_WORDS[r.kind] ?? r.kind} in {seasonYear(r.turn)}
                      </li>
                    ))
                  ) : (
                    <li>Nothing remembered yet</li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
