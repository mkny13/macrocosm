import { useEffect, useRef, useState } from 'react';
import { getSetPiece, getTech } from '../../content/index.ts';
import {
  type Action,
  beatName,
  type Character,
  clanName,
  type GameState,
  hasOffice,
  type LogEntry,
  OFFICE_TITLE,
  officeTitle,
  yearOfState,
} from '../../engine/index.ts';
import { hasModel } from '../../llm/sample.ts';
import type { IconName } from '../icons.generated.ts';
import { Agenda } from './Agenda.tsx';
import { AttentionMeter } from './AttentionMeter.tsx';
import { ClanList } from './ClanList.tsx';
import { CustomsSection } from './CouncilPane.tsx';
import { Icon } from './Icon.tsx';
import { MatterCard } from './MatterCard.tsx';
import { Portrait } from './Portrait.tsx';
import { SetPiece } from './SetPiece.tsx';
import { SettlementPanel } from './SettlementPanel.tsx';
import { ThreadList } from './ThreadList.tsx';
import { Ventures } from './Ventures.tsx';
import './CouncilChat.css';

// The council chamber as a conversation: past seasons scroll up, this season's matters wait
// at the bottom with their choices inline. Built so free-text speech can slot in later.

export { competenceWord } from './MatterCard.tsx';

const SYSTEM_ICON: Partial<Record<LogEntry['kind'], IconName>> = {
  census: 'tied-scroll',
  tech: 'open-book',
  coup: 'backstab',
  era: 'crown',
  court: 'crown',
};

export function CouncilChat({
  state,
  dispatch,
  onSelect,
  onTalk,
}: {
  state: GameState;
  dispatch: (a: Action) => void;
  onSelect: (id: string) => void;
  /** Opens an audience; an empty list means the whole council. Offered only with a model. */
  onTalk?: (advisorIds: string[]) => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  const setPieceRef = useRef<HTMLDivElement>(null);
  const byId = (id?: string) => state.characters.find((c) => c.id === id);
  const history = state.log.map((e, n) => ({ e, n })).slice(-80);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [flash, setFlash] = useState<string | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (flashTimer.current !== null) clearTimeout(flashTimer.current);
    },
    [],
  );
  // The current and previous season stay expanded; older ones fold to a line.
  const groups: { turn: number; items: typeof history }[] = [];
  for (const h of history) {
    const last = groups[groups.length - 1];
    if (last && last.turn === h.e.turn) last.items.push(h);
    else groups.push({ turn: h.e.turn, items: [h] });
  }
  const jump = (target: string) => {
    const el = feedRef.current?.querySelector<HTMLElement>(
      target === 'setpiece' ? '[data-setpiece-wrap]' : `[data-matter="${target}"]`,
    );
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    el.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    if (flashTimer.current !== null) clearTimeout(flashTimer.current);
    setFlash(target);
    flashTimer.current = setTimeout(() => {
      flashTimer.current = null;
      setFlash(null);
    }, 1500);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the season, log, or set piece changes
  useEffect(() => {
    if (state.setPiece) {
      setPieceRef.current?.scrollIntoView?.({ block: 'start' });
    } else {
      end.current?.scrollIntoView?.({ block: 'end' });
    }
  }, [state.turn, state.log.length, state.setPiece?.stepIndex, Boolean(state.setPiece)]);

  return (
    <section className="chat" aria-label="Council">
      <header className="chat-head">
        <h2>Council</h2>
        {hasModel() && (
          <button type="button" className="ghost small" onClick={() => onTalk?.([])}>
            Talk to the council
          </button>
        )}
        <AttentionMeter attention={state.attention} />
      </header>
      <Agenda state={state} onJump={jump} />
      <div className="feed" ref={feedRef}>
        <SettlementPanel state={state} dispatch={dispatch} />
        <Ventures state={state} dispatch={dispatch} onSelect={onSelect} />
        <ThreadList state={state} />
        <ClanList state={state} dispatch={dispatch} />
        <CustomsSection state={state} dispatch={dispatch} />
        {groups.map((g) => {
          const folded = g.turn < state.turn - 1 && !open.has(g.turn);
          if (folded) {
            return (
              <button
                type="button"
                key={`fold-${g.turn}`}
                className="ghost small season-fold"
                data-testid={`season-fold-${g.turn}`}
                onClick={() => setOpen(new Set(open).add(g.turn))}
              >
                {foldLine(
                  state,
                  g.turn,
                  g.items.map((h) => h.e),
                )}
              </button>
            );
          }
          return g.items.map(({ e, n }) => (
            <LogMessage key={n} e={e} who={byId(e.characterId)} state={state} onSelect={onSelect} />
          ));
        })}
        <div className="divider now">
          <span>
            Now: {beatName(state)}, year {yearOfState(state)}
          </span>
        </div>
        {state.setPiece && (
          <div
            data-setpiece-wrap
            className={flash === 'setpiece' ? 'setpiece-wrap flash' : 'setpiece-wrap'}
          >
            <SetPiece ref={setPieceRef} state={state} dispatch={dispatch} onSelect={onSelect} />
          </div>
        )}
        {state.pending.map((p) => (
          <div
            key={p.instanceId}
            data-matter={p.instanceId}
            className={flash === p.instanceId ? 'matter-wrap flash' : 'matter-wrap'}
          >
            <MatterCard
              state={state}
              instanceId={p.instanceId}
              dispatch={dispatch}
              onSelect={onSelect}
              onTalk={onTalk}
            />
          </div>
        ))}
        <div ref={end} data-testid="chat-feed-end" />
      </div>
      <EndSeason state={state} onEnd={() => dispatch({ type: 'endSeason' })} onJump={jump} />
    </section>
  );
}

const FOLD_WORDS: Partial<Record<LogEntry['kind'], [string, string]>> = {
  report: ['order', 'orders'],
  threat: ['raid', 'raids'],
  whisper: ['whisper', 'whispers'],
  court: ['court change', 'court changes'],
  tech: ['discovery', 'discoveries'],
  coup: ['coup', 'coups'],
};

function foldLine(state: GameState, turn: number, entries: LogEntry[]) {
  const counts = new Map<string, number>();
  for (const e of entries) {
    const w = FOLD_WORDS[e.kind];
    if (w) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  }
  const parts = [...counts].map(([k, n]) => {
    const w = FOLD_WORDS[k as LogEntry['kind']] as [string, string];
    return `${n} ${n === 1 ? w[0] : w[1]}`;
  });
  return `${beatName({ ...state, turn })}, year ${yearOfState({ ...state, turn })}: ${parts.join(', ') || 'quiet'}`;
}

function LogMessage({
  e,
  who,
  state,
  onSelect,
}: {
  e: LogEntry;
  who: Character | undefined;
  state: GameState;
  onSelect: (id: string) => void;
}) {
  if (e.kind === 'season') {
    return e.text.endsWith('begins.') ? (
      <div className="divider">
        <span>{e.text.replace(' begins.', '')}</span>
      </div>
    ) : (
      <div className="sys">{e.text}</div>
    );
  }
  if (e.kind === 'court' && who && (e.text.includes('joins') || e.text.includes('steps forward'))) {
    return (
      <div className="msg from-advisor arrival card-arrival">
        <button
          type="button"
          className="avatar-btn"
          onClick={() => onSelect(who.id)}
          aria-label={`Open ${who.name}`}
        >
          <Portrait c={who} size={40} />
        </button>
        <div className="bubble arrival-bubble">
          <div className="speaker">
            <Icon name="crown" size={14} /> New Council Member · {officeTitle(who.office)}
          </div>
          <strong>{e.text}</strong>
        </div>
      </div>
    );
  }

  const isArrival =
    e.kind === 'report' &&
    (e.text.includes('The band arrives at') || e.text.includes('arrives at'));
  const isMigrationReport = e.kind === 'report' && e.text.includes('led the band toward');
  const isDeparture = isMigrationReport && !e.text.toLowerCase().includes('fail');
  const presenter =
    state.characters.find((c) => hasOffice(c, 'huntmaster') && c.alive) ??
    state.characters.find((c) => c.alive);
  const speaker = who ?? (isArrival || isMigrationReport ? presenter : undefined);

  if ((e.kind === 'report' || e.kind === 'whisper' || e.kind === 'threat') && speaker) {
    const text =
      e.kind === 'report' ? e.text.replace(new RegExp(`^${speaker.name}: `), '') : e.text;

    let mismatchLine: string | null = null;
    if (isArrival && e.priorBelief) {
      const revealed = e.revealedTraits ?? state.world.believed[state.world.here]?.traits;
      if (revealed) {
        const diffs = (['game', 'water', 'shelter', 'danger'] as const).filter(
          (t) => e.priorBelief && e.priorBelief[t] !== revealed[t],
        );
        if (diffs.length > 0) {
          mismatchLine = `It is not what we were told: ${diffs.join(', ')}.`;
        }
      }
    }

    return (
      <div className={`msg from-advisor ${e.kind}${isArrival ? ' card-arrival' : ''}`}>
        <button
          type="button"
          className="avatar-btn"
          onClick={() => onSelect(speaker.id)}
          aria-label={`Open ${speaker.name}`}
        >
          <Portrait c={speaker} size={36} />
        </button>
        <div className="bubble">
          <div className="speaker">
            {speaker.name}
            {isDeparture && (
              <span className="tag">
                <Icon name="meeple" size={12} /> set out
              </span>
            )}
            {isArrival && (
              <span className="tag">
                <Icon name="campfire" size={12} /> arrived
              </span>
            )}
            {e.kind === 'whisper' && (
              <span className="tag">
                <Icon name="hood" size={12} /> whispers
              </span>
            )}
            {e.kind === 'threat' && (
              <span className="tag danger">
                <Icon name="crossed-swords" size={12} /> raid
              </span>
            )}
          </div>
          <div>{text}</div>
          {mismatchLine && (
            <div className="mismatch-line">
              <em>{mismatchLine}</em>
            </div>
          )}
        </div>
      </div>
    );
  }
  const icon = SYSTEM_ICON[e.kind];
  const text =
    e.kind === 'tech' ? e.text.replace(/: ([\w-]+)\.$/, (_, id) => `: ${techName(id)}.`) : e.text;
  return (
    <div className={`sys card-${e.kind}`}>
      {who ? (
        <button
          type="button"
          className="avatar-btn"
          onClick={() => onSelect(who.id)}
          aria-label={`Open ${who.name}`}
        >
          <Portrait c={who} size={24} badge={false} />
        </button>
      ) : (
        icon && <Icon name={icon} size={16} />
      )}{' '}
      {text}
    </div>
  );
}

function techName(id: string) {
  try {
    return getTech(id).name;
  } catch {
    return id;
  }
}

function safeSetPiece(id: string) {
  try {
    return getSetPiece(id);
  } catch {
    return undefined;
  }
}

function EndSeason({
  state,
  onEnd,
  onJump,
}: {
  state: GameState;
  onEnd: () => void;
  onJump: (target: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const coup = state.pending.find((p) => p.crisis);
  const unansweredMatters = state.pending.filter(
    (p) => !p.crisis && !p.candidates && !state.orders.some((o) => o.instanceId === p.instanceId),
  );
  const pendingAppointments = state.pending.filter((p) => p.candidates && p.candidates.length > 0);
  const needsConfirm = unansweredMatters.length > 0 || pendingAppointments.length > 0;
  const setPiece = state.setPiece;
  const setPieceDef = setPiece ? safeSetPiece(setPiece.defId) : undefined;
  const isSetPieceActive = Boolean(setPiece);
  const isClanMeet = Boolean(setPieceDef?.clanMeet);
  const isHunt = setPiece?.defId === 'the-great-hunt';
  const locked = Boolean(coup) || isSetPieceActive;

  const warnParts: string[] = [];
  if (coup) {
    warnParts.push('The coup must be answered before the season can end.');
  }
  if (setPiece) {
    if (isClanMeet && setPieceDef) {
      const meetClan = setPiece.clanId ? clanName(state, setPiece.clanId) : undefined;
      warnParts.push(
        meetClan
          ? `${setPieceDef.title} with ${meetClan} waits on you. Settle it before the season can end.`
          : `${setPieceDef.title} waits on you. Settle it before the season can end.`,
      );
    } else if (isHunt) {
      warnParts.push(
        'The Great Hunt requires your command. Resolve the hunt before the season can end.',
      );
    } else {
      const title = setPieceDef?.title ?? 'Set piece';
      warnParts.push(`${title} requires your command. Resolve it before the season can end.`);
    }
  } else if (!coup) {
    // A thread come-back is a lead whether it arrives as a thread matter or as a
    // face-to-face parley carrying the thread (#283). Either way, leaving it
    // unanswered applies the thread's penalty, so it must not be counted as plain.
    const isLead = (p: (typeof unansweredMatters)[number]) =>
      Boolean(p.threadId || p.parley?.threadId);
    const plain = unansweredMatters.filter((p) => !isLead(p));
    const leads = unansweredMatters.length - plain.length;
    if (plain.length > 0) {
      warnParts.push(
        `${plain.length} matter${plain.length > 1 ? 's' : ''} still await your word. Your advisors will act on their own, and gain standing for it.`,
      );
    }
    if (leads > 0) {
      warnParts.push(
        `${leads === 1 ? 'An old lead has' : `${leads} old leads have`} come back. Left unanswered, ${leads === 1 ? 'it' : 'they'} will cost you.`,
      );
    }
    if (pendingAppointments.length > 0) {
      warnParts.push(
        `${pendingAppointments.length} appointment${pendingAppointments.length > 1 ? 's remain' : ' remains'} unmade; the office${pendingAppointments.length > 1 ? 's' : ''} will stay vacant.`,
      );
    }
  }

  const turnWord = state.era === 'chiefdom' ? 'beat' : 'season';
  return (
    <footer className="chat-foot">
      {(locked || (needsConfirm && confirm)) && (
        <p className="warn">
          {warnParts.join(' ')}
          {coup && (
            <button type="button" className="link" onClick={() => onJump(coup.instanceId)}>
              Answer the coup
            </button>
          )}
          {isSetPieceActive && (
            <button
              type="button"
              className="link"
              data-testid="end-season-setpiece-link"
              onClick={() => onJump('setpiece')}
            >
              {isClanMeet ? 'Settle the meet' : isHunt ? 'Resolve the hunt' : 'Resolve it'}
            </button>
          )}
        </p>
      )}
      <button
        type="button"
        className={needsConfirm && !confirm && !locked ? 'secondary' : 'primary'}
        data-testid={needsConfirm && !confirm ? undefined : 'end-season'}
        disabled={locked}
        title={
          coup
            ? `The coup must be answered before ending the ${turnWord}.`
            : isSetPieceActive
              ? `Resolve the active set piece before ending the ${turnWord}.`
              : undefined
        }
        onClick={() => {
          if (locked) return;
          if (needsConfirm && !confirm) return setConfirm(true);
          setConfirm(false);
          onEnd();
        }}
      >
        {!locked && needsConfirm && confirm
          ? unansweredMatters.length > 0
            ? `Let them decide. End the ${turnWord}.`
            : `Leave vacant. End the ${turnWord}.`
          : `End the ${turnWord}`}
      </button>
    </footer>
  );
}
