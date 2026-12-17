import { useEffect, useRef } from 'react';
import { BRIEFINGS, getStandingDirective, type OptionDef, VOICES } from '../../content/index.ts';
import {
  beatName,
  type Character,
  deltaText,
  fill,
  fireClue,
  type GameState,
  type Outcome,
  type Resolution,
  yearOfState,
} from '../../engine/index.ts';
import { buildMigrationOptions } from '../../engine/migration.ts';
import { generateScoutOptions } from '../../engine/scouting.ts';
import { claimLine } from '../../engine/voices.ts';
import type { IconName } from '../icons.generated.ts';
import { Icon } from './Icon.tsx';
import { Portrait } from './Portrait.tsx';
import './SeasonSummary.css';

const OUTCOME_WORDS: Record<Outcome, string> = {
  success: 'It went well',
  partial: 'It went poorly in places',
  failure: 'It failed',
};

const EVENT_ICON: Record<string, IconName> = {
  threat: 'stone-spear',
  whisper: 'conversation',
  census: 'tied-scroll',
};

function findOption(state: GameState, briefingId: string, optionId: string): OptionDef | undefined {
  if (briefingId === 'scouts') {
    const opt = generateScoutOptions(state).find((o) => o.id === optionId);
    if (opt) return opt;
  }
  if (briefingId === 'break-camp') {
    const opt = buildMigrationOptions(state).find((o) => o.id === optionId);
    if (opt) return opt;
  }
  const b = BRIEFINGS.find((x) => x.id === briefingId);
  return b?.options.find((o) => o.id === optionId);
}

function getOptionLabel(
  state: GameState,
  briefingId: string,
  optionId: string,
  delegate?: Character,
  clanId?: string,
): string {
  const opt = findOption(state, briefingId, optionId);
  if (opt) return fill(opt.label, state, delegate, clanId);
  if (optionId.startsWith('scout:')) {
    const placeId = optionId.slice(6);
    const placeName =
      state.world.places[placeId]?.name ?? state.world.believed[placeId]?.name ?? placeId;
    return `Send scouts toward ${placeName}.`;
  }
  if (optionId.startsWith('move:')) {
    const placeId = optionId.slice(5);
    const placeName =
      state.world.places[placeId]?.name ?? state.world.believed[placeId]?.name ?? placeId;
    return `Move toward ${placeName}.`;
  }
  return optionId;
}

function getReportedAction(
  state: GameState,
  briefingId: string,
  optionId: string,
  delegate?: Character,
  clanId?: string,
): string {
  const opt = findOption(state, briefingId, optionId);
  if (opt?.done) return fill(opt.done, state, delegate, clanId);
  if (opt?.label) return fill(opt.label, state, delegate, clanId);
  if (optionId.startsWith('scout:')) {
    const placeId = optionId.slice(6);
    const placeName =
      state.world.places[placeId]?.name ?? state.world.believed[placeId]?.name ?? placeId;
    return `scouted toward ${placeName}`;
  }
  if (optionId.startsWith('move:')) {
    const placeId = optionId.slice(5);
    const placeName =
      state.world.places[placeId]?.name ?? state.world.believed[placeId]?.name ?? placeId;
    return `led the band toward ${placeName}`;
  }
  return optionId;
}

export function SeasonSummary({
  state,
  onDismiss,
  waiting = false,
}: {
  state: GameState;
  onDismiss: () => void;
  /** The season replay is still playing in the scene behind; stay out of its way until it ends. */
  waiting?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevTurn = state.turn - 1;
  const prevSeasonName = beatName({ ...state, turn: prevTurn });
  const prevYear = yearOfState({ ...state, turn: prevTurn });

  const nextSeasonName = beatName(state);
  const nextYear = yearOfState(state);
  const fireLine = fireClue(state);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog) {
      const focusable = dialog.querySelectorAll<HTMLElement>(
        'button:not([tabindex="-1"]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      focusable[0]?.focus();
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
        return;
      }
      if (e.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not([tabindex="-1"]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !el.hasAttribute('disabled'));

        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;

        if (e.shiftKey) {
          if (document.activeElement === first || !dialog.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !dialog.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  // Exclude environmental, raid, and set piece resolutions: they are created only when reporters lie or divert,
  // so displaying them as order cards would expose concealed lies before the census.
  // Exclude standing order resolutions as well; they are listed in their own Standing orders section.
  const isOrderResolution = (r: Resolution) =>
    !r.instanceId.startsWith('env') &&
    !r.instanceId.startsWith('raid') &&
    !r.clanReport &&
    !r.instanceId.startsWith('setpiece') &&
    r.briefingId !== 'rival-raid-plan' &&
    !r.standing &&
    !r.instanceId.startsWith('standing');

  const ownOrders = state.log.filter((e) => e.turn === prevTurn && e.judged);
  const resolutions = state.resolutions.filter((r) => r.turn === prevTurn && isOrderResolution(r));
  const standingResolutions = state.resolutions.filter(
    (r) => r.turn === prevTurn && (r.standing || r.instanceId.startsWith('standing')),
  );
  const seasonalEvents = state.log.filter(
    (e) =>
      e.turn === prevTurn &&
      (e.kind === 'threat' || e.kind === 'whisper' || e.kind === 'census' || e.trade),
  );

  const claimLines = Object.entries(state.claims ?? {})
    .filter(([, c]) => c.season === prevTurn)
    .flatMap(([voiceId, c]) => {
      const advisor = state.characters.find((x) => x.id === c.advisorId);
      const voice = VOICES.find((v) => v.id === voiceId);
      return advisor && voice ? [claimLine(advisor.name, voice.name, c.claimedMood)] : [];
    });

  return (
    <div className={`season-summary-backdrop${waiting ? ' waiting' : ''}`}>
      <button
        type="button"
        className="sheet-dismiss"
        aria-label="Dismiss summary"
        tabIndex={-1}
        onClick={onDismiss}
      />
      <div
        ref={dialogRef}
        className="season-summary"
        role="dialog"
        aria-modal="true"
        aria-labelledby="season-summary-title"
        data-testid="season-summary"
      >
        <button type="button" className="ghost small close" onClick={onDismiss} aria-label="Close">
          ✕
        </button>

        <header className="season-summary-head">
          <h2 id="season-summary-title">
            Season Summary: {prevSeasonName}, Year {prevYear}
          </h2>
          <p className="muted small">
            What you commanded vs. what your council reported before the{' '}
            {nextSeasonName?.toLowerCase()} begins.
          </p>
          {fireLine && (
            <p className="muted small" data-testid="season-fire-clue">
              {fireLine}
            </p>
          )}
        </header>

        <section className="season-summary-resolutions">
          <h3>Orders & Reports</h3>
          {resolutions.length === 0 ? (
            <p className="muted small">No orders were resolved this season.</p>
          ) : (
            <div className="summary-cards">
              {resolutions.map((r) => (
                <ResolutionCard key={r.instanceId} r={r} state={state} />
              ))}
            </div>
          )}
        </section>

        {ownOrders.length > 0 && (
          <section className="season-summary-events" data-testid="own-orders">
            <h3>Your Own Orders</h3>
            <div className="summary-events-list">
              {ownOrders.map((e, idx) => {
                const speaker = state.characters.find((c) => c.id === e.characterId);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: reports have no unique id
                  <div key={`own-${idx}`} className="summary-event-item event-report">
                    {speaker && <Portrait c={speaker} size={28} badge={false} />}
                    <div className="event-text">
                      <span>{e.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {standingResolutions.length > 0 && (
          <section className="season-summary-standing" data-testid="season-summary-standing">
            <h3>Standing orders</h3>
            <div className="summary-cards">
              {standingResolutions.map((r) => (
                <StandingResolutionCard key={r.instanceId} r={r} state={state} />
              ))}
            </div>
          </section>
        )}

        {seasonalEvents.length > 0 && (
          <section className="season-summary-events">
            <h3>Seasonal Events</h3>
            <div className="summary-events-list">
              {seasonalEvents.map((e, idx) => {
                const speaker = state.characters.find((c) => c.id === e.characterId);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: seasonal events have no unique id
                  <div key={`${e.kind}-${idx}`} className={`summary-event-item event-${e.kind}`}>
                    <span className="event-icon" aria-hidden="true">
                      <Icon name={EVENT_ICON[e.kind] ?? 'scroll-quill'} size={16} />
                    </span>
                    {speaker && <Portrait c={speaker} size={28} badge={false} />}
                    <div className="event-text">
                      <span className="event-kind-tag">
                        {e.trade
                          ? 'Trade'
                          : e.kind === 'threat'
                            ? 'Raid'
                            : e.kind === 'whisper'
                              ? 'Whisper'
                              : 'Census'}
                      </span>
                      <span>{e.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {claimLines.length > 0 && (
          <section className="season-summary-voices" data-testid="season-summary-voices">
            <h3>The people</h3>
            {claimLines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </section>
        )}

        <footer className="season-summary-actions">
          <button type="button" className="primary" onClick={onDismiss}>
            Continue to {nextSeasonName} of year {nextYear}
          </button>
        </footer>
      </div>
    </div>
  );
}

function ResolutionCard({ r, state }: { r: Resolution; state: GameState }) {
  const delegate = state.characters.find((c) => c.id === r.delegateId);
  const briefing = BRIEFINGS.find((b) => b.id === r.briefingId);
  const rawTitle = briefing?.title ?? r.briefingId;
  const titleNoPresenter = fill(rawTitle, state, undefined, r.clanId);
  const titleWithPresenter = fill(rawTitle, state, delegate, r.clanId);

  const delegateResolutions = state.resolutions.filter(
    (x) =>
      x.turn === r.turn &&
      x.delegateId === r.delegateId &&
      !x.instanceId.startsWith('env') &&
      !x.instanceId.startsWith('raid'),
  );

  // Check if player left this briefing unanswered and advisor acted independently
  const actedAlone = state.log.some(
    (e) =>
      e.turn === r.turn &&
      e.kind === 'court' &&
      e.characterId === r.delegateId &&
      e.text.startsWith('With no word from you') &&
      (delegateResolutions.length === 1 ||
        e.text.includes(`"${titleNoPresenter}"`) ||
        e.text.includes(`"${titleWithPresenter}"`)),
  );

  const briefingTitle = titleWithPresenter;

  const isScout =
    r.briefingId === 'scouts' ||
    r.orderedOptionId.startsWith('scout:') ||
    r.executedOptionId.startsWith('scout:');

  // For scouts, destination misunderstandings are concealed: the advisor reports scouting
  // toward the commanded destination (matching their in-character report), rather than
  // revealing the alternate destination visited before arrival.
  const reportedOptionId =
    isScout && r.orderedOptionId.startsWith('scout:') ? r.orderedOptionId : r.executedOptionId;

  const orderedText = actedAlone
    ? 'No order given (acted independently)'
    : getOptionLabel(state, r.briefingId, r.orderedOptionId, delegate, r.clanId);
  const reportedActionText = getReportedAction(
    state,
    r.briefingId,
    reportedOptionId,
    delegate,
    r.clanId,
  );

  const isMismatch = !actedAlone && r.orderedOptionId !== reportedOptionId;
  const outcomeText = OUTCOME_WORDS[r.reportedOutcome] ?? r.reportedOutcome;
  const deltaStr = deltaText(r.reportedEffects.resources);

  return (
    <article className={`summary-card ${isMismatch ? 'mismatch' : ''}`} data-testid="summary-card">
      <div className="card-top">
        <div className="card-delegate">
          {delegate && <Portrait c={delegate} size={36} />}
          <div>
            <strong>{delegate?.name ?? 'Unknown advisor'}</strong>
            <div className="muted small">{briefingTitle}</div>
          </div>
        </div>
        {isMismatch && (
          <span className="mismatch-badge mismatch" data-testid="mismatch-badge">
            Order mismatched
          </span>
        )}
      </div>

      <div className="card-details">
        <div className="detail-row">
          <span className="detail-label">Ordered:</span>
          <span className="detail-value">{orderedText}</span>
        </div>
        <div className="detail-row">
          <span className="detail-label">Reported action:</span>
          <span className="detail-value">{reportedActionText}</span>
        </div>
        <div className="detail-row">
          <span className="detail-label">Reported outcome:</span>
          <span className="detail-value">
            <span className={`outcome-tag outcome-${r.reportedOutcome}`}>{outcomeText}</span>
            {deltaStr && <span className="delta-text">{deltaStr}</span>}
          </span>
        </div>
      </div>
    </article>
  );
}

function StandingResolutionCard({ r, state }: { r: Resolution; state: GameState }) {
  const holder = state.characters.find((c) => c.id === r.delegateId);
  let directiveLabel = r.briefingId;
  try {
    directiveLabel = getStandingDirective(r.briefingId).label;
  } catch {}

  const standingResolutionsForHolder = state.resolutions.filter(
    (x) =>
      x.turn === r.turn &&
      (x.standing || x.instanceId.startsWith('standing')) &&
      x.delegateId === r.delegateId,
  );
  const orderIndex = standingResolutionsForHolder.indexOf(r);
  const logEntriesForHolder = state.log.filter(
    (e) => e.turn === r.turn && e.standing && e.characterId === r.delegateId,
  );
  const logEntry = logEntriesForHolder[orderIndex] ?? logEntriesForHolder[0];
  const target = logEntry?.targetCharacterId
    ? state.characters.find((c) => c.id === logEntry.targetCharacterId)
    : undefined;

  const outcomeText = OUTCOME_WORDS[r.reportedOutcome] ?? r.reportedOutcome;
  const deltaStr = deltaText(r.reportedEffects.resources);

  return (
    <article className="summary-card" data-testid="standing-summary-card">
      <div className="card-top">
        <div className="card-delegate">
          {holder && <Portrait c={holder} size={36} />}
          <div>
            <strong>{holder?.name ?? 'Unknown advisor'}</strong>
            <div className="muted small">
              {directiveLabel}
              {target ? ` · Watching ${target.name}` : ''}
            </div>
          </div>
        </div>
      </div>

      <div className="card-details">
        {logEntry && (
          <div className="detail-row">
            <span className="detail-label">Report:</span>
            <span className="detail-value">{logEntry.text}</span>
          </div>
        )}
        <div className="detail-row">
          <span className="detail-label">Reported outcome:</span>
          <span className="detail-value">
            <span className={`outcome-tag outcome-${r.reportedOutcome}`}>{outcomeText}</span>
            {deltaStr && <span className="delta-text">{deltaStr}</span>}
          </span>
        </div>
      </div>
    </article>
  );
}
