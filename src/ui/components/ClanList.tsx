import { useState } from 'react';
import {
  type Action,
  canWageWar,
  clanIdentity,
  describeLevel,
  getNeighbors,
  officeTitle,
  PARLEY_COOLDOWN,
  turnLabel,
} from '../../engine/index.ts';
import type { GameState, WarObjective } from '../../engine/types.ts';
import { clanAge, REMEMBERED_WORDS, sizeWords } from '../clanView.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { Icon } from './Icon.tsx';
import { LeaderPortrait, Portrait } from './Portrait.tsx';
import './ClanList.css';

function seasonYear(state: Pick<GameState, 'era' | 'settlement'>, turn: number): string {
  return turnLabel({ ...state, turn });
}

/** Met clans as the chief has heard of them (#235). Reads `clans.believed` only. */
export function ClanList({
  state,
  dispatch,
}: {
  state: GameState;
  dispatch?: (a: Action) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [warOn, setWarOn] = useState<string | null>(null);
  const rows = state.clans.met.flatMap((id) => {
    const def = clanIdentity(state, id);
    const b = state.clans.believed[id];
    return def && b ? [{ id, def, b }] : [];
  });
  if (!rows.length) return null;
  const near = state.world.travel
    ? null
    : new Set([state.world.here, ...getNeighbors(state.world.here)]);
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
          const lastParley = state.clans.parleyed?.[id];
          const canMeet =
            Boolean(dispatch) &&
            Boolean(near && b.placeId && near.has(b.placeId)) &&
            !state.pending.some((p) => p.parley?.clanId === id) &&
            (lastParley === undefined || state.turn - lastParley >= PARLEY_COOLDOWN);
          return (
            <li key={id}>
              <div className="clan-item-row">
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
                    Last heard {seasonYear(state, b.lastHeard)}, from {by}
                  </span>
                </button>
                {canMeet && dispatch && (
                  <button
                    type="button"
                    className="secondary small clan-meet"
                    onClick={() => dispatch({ type: 'meetClan', clanId: id })}
                  >
                    Go meet {def.chief.name}
                  </button>
                )}
                {dispatch && canWageWar(state, id) && (
                  <button
                    type="button"
                    className="danger small clan-war"
                    data-testid={`make-war-${id}`}
                    onClick={() => setWarOn(id)}
                  >
                    <Icon name="crossed-swords" size={14} /> Make war
                  </button>
                )}
              </div>
              {isOpen && (
                <ul className="clan-dossier" data-testid="clan-dossier">
                  {remembered.length ? (
                    remembered.map((r) => (
                      <li key={`${r.kind}-${r.turn}`}>
                        {REMEMBERED_WORDS[r.kind] ?? r.kind} in {seasonYear(state, r.turn)}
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
      {dispatch && warOn && canWageWar(state, warOn) && (
        <WarSheet
          state={state}
          clanId={warOn}
          clanName={clanIdentity(state, warOn)?.name ?? 'them'}
          onClose={() => setWarOn(null)}
          onWage={(objective, commanderId) => {
            dispatch({ type: 'wageWar', clanId: warOn, objective, commanderId });
            setWarOn(null);
          }}
        />
      )}
    </div>
  );
}

const OBJECTIVES: { id: WarObjective; label: string; line: string }[] = [
  {
    id: 'raid',
    label: 'Raid them',
    line: 'Fall on their camp by night and carry off whatever meat the spears can bear.',
  },
  {
    id: 'grounds',
    label: 'Take their hunting grounds',
    line: 'Drive them from the land that feeds them, and make its game ours.',
  },
  {
    id: 'break',
    label: 'Break them',
    line: 'Shatter their spears so their sons will not dare raise them for a generation.',
  },
];

/** The chief's war council: what to take, and who carries the spears. Perceived traits only. */
function WarSheet({
  state,
  clanId,
  clanName,
  onClose,
  onWage,
}: {
  state: GameState;
  clanId: string;
  clanName: string;
  onClose: () => void;
  onWage: (objective: WarObjective, commanderId: string | 'chief') => void;
}) {
  const [objective, setObjective] = useState<WarObjective | null>(null);
  const [commander, setCommander] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const living = state.characters.filter((c) => c.alive);
  const advisors = [
    ...living.filter((c) => c.office === 'warleader'),
    ...living.filter((c) => c.office !== 'warleader'),
  ];
  const ready = objective !== null && commander !== null;
  const objectiveLabel = OBJECTIVES.find((o) => o.id === objective)?.label.toLowerCase() ?? '';
  const leaderName =
    commander === 'chief' ? 'you' : (living.find((c) => c.id === commander)?.name ?? '');
  return (
    <div className="sheet-backdrop">
      <button
        type="button"
        className="sheet-dismiss"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        className="sheet war-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`Make war on ${clanName}`}
        data-testid="war-sheet"
        data-clan={clanId}
      >
        <h2>War on {clanName}</h2>
        <p className="muted">Once the spears leave camp, there is no calling them back.</p>
        <div className="reply-label">What the spears are for</div>
        <div className="choices">
          {OBJECTIVES.map((o) => (
            <button
              type="button"
              key={o.id}
              aria-pressed={objective === o.id}
              className={`choice ${objective === o.id ? 'chosen' : ''}`}
              data-testid={`war-objective-${o.id}`}
              onClick={() => setObjective(o.id)}
            >
              <div className="choice-header">
                <strong>{o.label}</strong>
              </div>
              <div className="choice-sub muted">{o.line}</div>
            </button>
          ))}
        </div>
        <div className="reply-label">Who leads them</div>
        <div className="delegates setpiece-roles">
          <button
            type="button"
            aria-pressed={commander === 'chief'}
            className={`delegate setpiece-role ${commander === 'chief' ? 'chosen' : ''}`}
            data-testid="war-commander-chief"
            onClick={() => setCommander('chief')}
          >
            <LeaderPortrait seed={state.leaderName} size={32} />
            <span>
              <strong>I will lead</strong>
              <span className="muted">Your own spear at the front. Glory, or a wound.</span>
            </span>
          </button>
          {advisors.map((c) => (
            <button
              type="button"
              key={c.id}
              aria-pressed={commander === c.id}
              className={`delegate setpiece-role ${commander === c.id ? 'chosen' : ''}`}
              data-testid={`war-commander-${c.id}`}
              onClick={() => setCommander(c.id)}
            >
              <Portrait c={c} size={32} />
              <span>
                <strong>
                  {c.name} · <span className="muted">{officeTitle(c.office)}</span>
                </strong>
                <span className="muted">
                  {describeLevel(c.perceived.competence, [
                    'seems inept',
                    'seems unremarkable',
                    'seems capable',
                    'seems gifted',
                  ])}
                  ,{' '}
                  {describeLevel(c.perceived.loyalty, [
                    'seems disloyal',
                    'loyalty uncertain',
                    'seems loyal',
                    'seems devoted',
                  ])}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="confirm-actions">
          <button type="button" onClick={onClose}>
            Not yet
          </button>
          <button
            type="button"
            className="danger"
            disabled={!ready}
            onClick={() => setConfirming(true)}
          >
            Go to war
          </button>
        </div>
      </div>
      {confirming && objective && commander && (
        <ConfirmDialog
          title={`War on ${clanName}`}
          body={`The spears go out to ${objectiveLabel}, and ${leaderName} will lead them. Blood spilled cannot be gathered back.`}
          confirmLabel="March"
          cancelLabel="Wait"
          onConfirm={() => onWage(objective, commander)}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
