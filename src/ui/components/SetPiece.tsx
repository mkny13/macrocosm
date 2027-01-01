import { type ReactNode, type Ref, useState } from 'react';
import { getSetPiece } from '../../content/index.ts';
import {
  type Action,
  describeLevel,
  type GameState,
  getSetPieceStep,
  hasOffice,
  OFFICE_TITLE,
  type Office,
  officeTitle,
  sameSeat,
  WAR_SETPIECE_ID,
  type WarPosture,
} from '../../engine/index.ts';
import { Icon } from './Icon.tsx';
import { LeaderPortrait, Portrait } from './Portrait.tsx';
import './SetPiece.css';

export function SetPiece({
  state,
  dispatch,
  onSelect,
  ref,
}: {
  state: GameState;
  dispatch: (a: Action) => void;
  onSelect: (id: string) => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const active = state.setPiece;
  if (!active) return null;
  const def = getSetPiece(active.defId);
  if (!def) return null;
  const stepIndex = active.stepIndex;
  const step = getSetPieceStep(state, def, stepIndex) ?? def.steps[stepIndex];
  if (!step) return null;
  const isWar = def.id === WAR_SETPIECE_ID;

  return (
    <div ref={ref} className="setpiece-scene" data-testid="setpiece">
      <div className="setpiece-header">
        <div className="setpiece-badge">
          <Icon
            name={def.clanMeet ? 'campfire' : isWar ? 'crossed-swords' : 'hunting-horn'}
            size={16}
          />
          <span>Set Piece · {def.title}</span>
        </div>
        <h3>{step.title}</h3>
      </div>

      {def.clanMeet && (
        <MeetStep
          key={stepIndex}
          state={state}
          step={step}
          stepIndex={stepIndex}
          dispatch={dispatch}
        />
      )}

      {isWar && step.id !== 'resolution' && (
        <WarPostureStep
          key={stepIndex}
          state={state}
          step={step}
          stepIndex={stepIndex}
          dispatch={dispatch}
        />
      )}

      {isWar && step.id === 'resolution' && (
        <WarReturnStep state={state} step={step} stepIndex={stepIndex} dispatch={dispatch} />
      )}

      {!def.clanMeet && step.id === 'quarry' && (
        <QuarryStep
          key={stepIndex}
          state={state}
          step={step}
          stepIndex={stepIndex}
          dispatch={dispatch}
          onSelect={onSelect}
        />
      )}

      {!def.clanMeet && step.id === 'plan' && (
        <PlanStep
          key={stepIndex}
          state={state}
          step={step}
          stepIndex={stepIndex}
          dispatch={dispatch}
        />
      )}

      {!def.clanMeet && !isWar && step.id === 'resolution' && (
        <ResolutionStep
          key={stepIndex}
          state={state}
          step={step}
          stepIndex={stepIndex}
          dispatch={dispatch}
        />
      )}
    </div>
  );
}

function QuarryStep({
  state,
  step,
  stepIndex,
  dispatch,
  onSelect,
}: {
  state: GameState;
  step: NonNullable<ReturnType<typeof getSetPieceStep>>;
  stepIndex: number;
  dispatch: (a: Action) => void;
  onSelect: (id: string) => void;
}) {
  const hunter = state.characters.find((c) => c.alive && hasOffice(c, 'huntmaster'));
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);

  return (
    <div className="setpiece-step" data-testid="setpiece-quarry">
      <div className="msg from-advisor briefing setpiece-prompt-block">
        {hunter && (
          <button
            type="button"
            className="avatar-btn"
            onClick={() => onSelect(hunter.id)}
            aria-label={`Open ${hunter.name}`}
          >
            <Portrait c={hunter} size={36} />
          </button>
        )}
        <div className="bubble">
          <div className="speaker">
            {hunter?.name ?? 'The Hunt Master'}{' '}
            <span className="muted">· {hunter ? officeTitle(hunter.office) : 'Hunters'}</span>
          </div>
          <p data-testid="setpiece-prompt">{step.prompt}</p>
        </div>
      </div>

      <div className="reply">
        <div className="reply-label">Choose quarry</div>
        <div className="choices">
          {step.options.map((o) => {
            const isChosen = selectedOptionId === o.id;
            return (
              <button
                type="button"
                key={o.id}
                aria-pressed={isChosen}
                className={`choice setpiece-choice ${isChosen ? 'chosen' : ''}`}
                onClick={() => setSelectedOptionId(o.id)}
              >
                <div className="choice-header">
                  <strong>{o.label}</strong>
                  {o.riskyRole && (
                    <span className="tag danger">
                      <Icon name="skull-crossed-bones" size={12} /> Perilous
                    </span>
                  )}
                </div>
                <div className="choice-sub muted">
                  Difficulty:{' '}
                  {o.difficulty > 60 ? 'Formidable' : o.difficulty > 40 ? 'Moderate' : 'Simple'} ·
                  Clarity: {o.clarity}%
                </div>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="primary setpiece-action-btn"
          disabled={!selectedOptionId}
          onClick={() => {
            if (!selectedOptionId) return;
            dispatch({ type: 'setPieceChoice', stepIndex, optionId: selectedOptionId });
          }}
        >
          Choose quarry
        </button>
      </div>
    </div>
  );
}

function PlanStep({
  state,
  step,
  stepIndex,
  dispatch,
}: {
  state: GameState;
  step: NonNullable<ReturnType<typeof getSetPieceStep>>;
  stepIndex: number;
  dispatch: (a: Action) => void;
}) {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>('chief');
  const council = state.characters.filter((c) => c.alive);
  const selectedPlan = step.options.find((o) => o.id === selectedPlanId);

  return (
    <div className="setpiece-step" data-testid="setpiece-plan">
      <div className="msg from-advisor briefing setpiece-prompt-block">
        <div className="bubble">
          <div className="speaker">Council of Hunters</div>
          <p data-testid="setpiece-prompt">{step.prompt}</p>
        </div>
      </div>

      <div className="reply">
        <div className="reply-label">Tactical Plan</div>
        <div className="choices">
          {step.options.map((o) => {
            const isChosen = selectedPlanId === o.id;
            return (
              <button
                type="button"
                key={o.id}
                aria-pressed={isChosen}
                className={`choice setpiece-choice ${isChosen ? 'chosen' : ''}`}
                onClick={() => setSelectedPlanId(o.id)}
              >
                <div className="choice-header">
                  <strong>{o.label}</strong>
                  {o.riskyRole && (
                    <span className="tag danger">
                      <Icon name="skull-crossed-bones" size={12} /> High Risk
                    </span>
                  )}
                </div>
                <div className="choice-sub muted">
                  Difficulty: {o.difficulty > 55 ? 'High' : 'Moderate'} · Clarity: {o.clarity}%
                </div>
              </button>
            );
          })}
        </div>

        <div className="reply-label" style={{ marginTop: '0.5rem' }}>
          Risky Lead Role (Line of Thrust)
        </div>
        <div className="delegates setpiece-roles">
          <button
            type="button"
            aria-pressed={selectedRoleId === 'chief'}
            className={`delegate setpiece-role ${selectedRoleId === 'chief' ? 'chosen' : ''}`}
            onClick={() => setSelectedRoleId('chief')}
          >
            <LeaderPortrait seed={state.leaderName} size={32} />
            <span>
              <strong>Lead personally ({state.leaderName})</strong>
              <span className="muted">
                Glory if victorious (+12 cohesion); risk of personal wound
              </span>
            </span>
          </button>

          {council.map((c) => {
            const isFit =
              selectedPlan?.delegates.some((d) => sameSeat(c.office, d as Office)) ?? false;
            const compWord = describeLevel(c.perceived.competence, [
              'seems inept',
              'seems unremarkable',
              'seems capable',
              'seems gifted',
            ]);
            return (
              <button
                type="button"
                key={c.id}
                aria-pressed={selectedRoleId === c.id}
                className={`delegate setpiece-role ${selectedRoleId === c.id ? 'chosen' : ''}`}
                onClick={() => setSelectedRoleId(c.id)}
              >
                <Portrait c={c} size={32} />
                <span>
                  <strong>
                    {c.name} · <span className="muted">{officeTitle(c.office)}</span>
                  </strong>
                  <span className="muted">
                    {compWord} {isFit ? '· natural fit' : ''} · spares chief from injury
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="primary setpiece-action-btn"
          disabled={!selectedPlanId || !selectedRoleId}
          onClick={() => {
            if (!selectedPlanId || !selectedRoleId) return;
            dispatch({
              type: 'setPieceChoice',
              stepIndex,
              optionId: selectedPlanId,
              roleCharacterId: selectedRoleId,
            });
          }}
        >
          Launch the hunt
        </button>
      </div>
    </div>
  );
}

function ResolutionStep({
  state,
  step,
  stepIndex,
  dispatch,
}: {
  state: GameState;
  step: NonNullable<ReturnType<typeof getSetPieceStep>>;
  stepIndex: number;
  dispatch: (a: Action) => void;
}) {
  const res = state.setPiece?.resolution;
  const lastReportLog = [...state.log]
    .reverse()
    .find(
      (l) =>
        l.kind === 'report' &&
        (l.text.includes('hunt') || l.text.includes('kill') || l.text.includes('beasts')),
    );
  const reportedMeat = res?.reportedEffects.resources?.food ?? 0;
  const reportedWarriors = res?.reportedEffects.resources?.warriors ?? 0;
  const isChiefInjured = res?.chiefInjured;
  const outcomeKind = res?.reportedOutcome ?? 'success';

  return (
    <div className="setpiece-step setpiece-resolution" data-testid="setpiece-resolution">
      <div className="resolution-card">
        <div className="resolution-banner">
          <span className={`outcome-tag outcome-${outcomeKind}`}>
            {outcomeKind === 'success'
              ? 'Triumphant Hunt'
              : outcomeKind === 'partial'
                ? 'Hard-fought Partial'
                : 'Empty-handed Return'}
          </span>
          <span className="muted small">Reported outcome</span>
        </div>

        <div className="resolution-body">
          <p className="resolution-narrative">{lastReportLog?.text ?? step.prompt}</p>

          <div className="resolution-spoils">
            {reportedMeat !== 0 && (
              <div className="spoil-item ok">
                <Icon name="meat" size={18} />
                <span>{reportedMeat > 0 ? `+${reportedMeat}` : reportedMeat} Food</span>
              </div>
            )}
            {reportedWarriors < 0 && (
              <div className="spoil-item danger">
                <Icon name="crossed-swords" size={18} />
                <span>{reportedWarriors} Warriors</span>
              </div>
            )}
            {isChiefInjured && (
              <div className="spoil-item danger">
                <Icon name="skull-crossed-bones" size={18} />
                <span>Chief Wounded in Action</span>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className="primary setpiece-action-btn"
          data-testid="conclude-hunt"
          onClick={() => {
            const concludeOpt = step.options[0]?.id ?? 'conclude';
            dispatch({ type: 'setPieceChoice', stepIndex, optionId: concludeOpt });
          }}
        >
          Conclude hunt
        </button>
      </div>
    </div>
  );
}

/** The trading meet: offer, then accept, push or walk. Shows only what the reader told the chief. */
function MeetStep({
  state,
  step,
  stepIndex,
  dispatch,
}: {
  state: GameState;
  step: NonNullable<ReturnType<typeof getSetPieceStep>>;
  stepIndex: number;
  dispatch: (a: Action) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [readerId, setReaderId] = useState<string>(
    state.characters.find((c) => c.alive && hasOffice(c, 'speaker'))?.id ?? 'chief',
  );
  const isOffer = step.id === 'offer';
  const isEnd = step.id === 'resolution';
  const council = state.characters.filter((c) => c.alive);
  const res = state.setPiece?.resolution;
  const lastReport = [...state.log].reverse().find((l) => l.kind === 'report');

  return (
    <div className="setpiece-step" data-testid={`setpiece-meet-${step.id}`}>
      <div className="msg from-advisor briefing setpiece-prompt-block">
        <div className="bubble">
          <div className="speaker">The trading ground</div>
          <p data-testid="setpiece-prompt">{step.prompt}</p>
          {isEnd && res && lastReport && <p className="muted">{lastReport.text}</p>}
        </div>
      </div>

      <div className="reply">
        <div className="choices">
          {step.options.map((o) => (
            <OptionChoice
              key={o.id}
              label={o.label}
              chosen={selected === o.id}
              testId={`meet-option-${o.id}`}
              onPick={() => (isEnd ? undefined : setSelected(o.id))}
              disabled={isEnd}
            >
              {o.trade && o.trade.cost > 0 && (
                <div className="choice-sub muted">Costs {o.trade.cost} food</div>
              )}
            </OptionChoice>
          ))}
        </div>

        {isOffer && (
          <>
            <div className="reply-label" style={{ marginTop: '0.5rem' }}>
              Who reads the envoys beside you
            </div>
            <div className="delegates setpiece-roles">
              {[{ id: 'chief', label: `${state.leaderName}, alone` }].map((r) => (
                <button
                  type="button"
                  key={r.id}
                  aria-pressed={readerId === r.id}
                  className={`delegate setpiece-role ${readerId === r.id ? 'chosen' : ''}`}
                  onClick={() => setReaderId(r.id)}
                >
                  <LeaderPortrait seed={state.leaderName} size={32} />
                  <span>
                    <strong>{r.label}</strong>
                  </span>
                </button>
              ))}
              {council.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  aria-pressed={readerId === c.id}
                  className={`delegate setpiece-role ${readerId === c.id ? 'chosen' : ''}`}
                  onClick={() => setReaderId(c.id)}
                >
                  <Portrait c={c} size={32} />
                  <span>
                    <strong>
                      {c.name} · <span className="muted">{officeTitle(c.office)}</span>
                    </strong>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        <button
          type="button"
          className="primary setpiece-action-btn"
          data-testid="meet-confirm"
          disabled={!isEnd && !selected}
          onClick={() => {
            const optionId = isEnd ? (step.options[0]?.id ?? 'conclude') : selected;
            if (!optionId) return;
            dispatch({
              type: 'setPieceChoice',
              stepIndex,
              optionId,
              roleCharacterId: isOffer ? readerId : undefined,
            });
            setSelected(null);
          }}
        >
          {isEnd ? 'Let them go' : isOffer ? 'Lay it down' : 'Answer the envoys'}
        </button>
      </div>
    </div>
  );
}

type Step = NonNullable<ReturnType<typeof getSetPieceStep>>;

/** One pickable option in a set-piece step. */
function OptionChoice({
  label,
  chosen,
  testId,
  onPick,
  disabled,
  children,
}: {
  label: string;
  chosen: boolean;
  testId: string;
  onPick: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      className={`choice setpiece-choice ${chosen ? 'chosen' : ''}`}
      data-testid={testId}
      onClick={onPick}
      disabled={disabled}
    >
      <div className="choice-header">
        <strong>{label}</strong>
      </div>
      {children}
    </button>
  );
}

/** Who leads the spears, as the scene names them. Never their rein. */
function warCommander(state: GameState) {
  const id = state.war?.commanderId;
  return id && id !== 'chief' ? state.characters.find((c) => c.id === id) : undefined;
}

/** A posture call in the war party (#394): the fogged scout word, then the chief's order. */
function WarPostureStep({
  state,
  step,
  stepIndex,
  dispatch,
}: {
  state: GameState;
  step: Step;
  stepIndex: number;
  dispatch: (a: Action) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const cmd = warCommander(state);
  return (
    <div className="setpiece-step" data-testid={`setpiece-war-${step.id}`}>
      <div className="msg from-advisor briefing setpiece-prompt-block">
        {cmd ? (
          <Portrait c={cmd} size={36} />
        ) : (
          <LeaderPortrait seed={state.leaderName} size={36} />
        )}
        <div className="bubble">
          <div className="speaker">
            {cmd ? (
              <>
                {cmd.name} <span className="muted">· leads the spears</span>
              </>
            ) : (
              <>
                {state.leaderName} <span className="muted">· you lead the spears</span>
              </>
            )}
          </div>
          <p data-testid="setpiece-prompt">{step.prompt}</p>
        </div>
      </div>
      <div className="reply">
        <div className="reply-label">{cmd ? `Your word to ${cmd.name}` : 'Your call'}</div>
        <div className="choices">
          {step.options.map((o) => (
            <OptionChoice
              key={o.id}
              label={o.label}
              chosen={selected === o.id}
              testId={`war-posture-${o.id}`}
              onPick={() => setSelected(o.id)}
            />
          ))}
        </div>
        <button
          type="button"
          className="primary setpiece-action-btn"
          disabled={!selected}
          onClick={() => {
            if (!selected) return;
            dispatch({
              type: 'setPieceChoice',
              stepIndex,
              optionId: selected,
              roleCharacterId: state.war?.commanderId ?? 'chief',
            });
          }}
        >
          Give the word
        </button>
      </div>
    </div>
  );
}

const POSTURE_ORDERED: Record<WarPosture, string> = {
  hold: 'hold the line',
  feint: 'feint at their flank',
  strike: 'strike hard',
};

const POSTURE_KEPT: Record<WarPosture, string> = {
  hold: 'held the line as you ordered',
  feint: 'feinted at their flank as you ordered',
  strike: 'struck hard as you ordered',
};

const POSTURE_BROKE: Record<WarPosture, string> = {
  hold: 'held back, against your word',
  feint: 'swung wide at their flank, against your word',
  strike: 'struck early, against your word',
};

const WAR_BANNER = {
  success: 'Victory',
  partial: 'A bloody draw',
  failure: 'Thrown back',
} as const;

/** The war party's return: the report, and what the commander did beside what was ordered. */
function WarReturnStep({
  state,
  step,
  stepIndex,
  dispatch,
}: {
  state: GameState;
  step: Step;
  stepIndex: number;
  dispatch: (a: Action) => void;
}) {
  const active = state.setPiece;
  const res = active?.resolution;
  const cmd = warCommander(state);
  const report = [...state.log].reverse().find((l) => l.kind === 'report');
  const executed = state.war?.executed ?? [];
  const outcome = res?.reportedOutcome ?? 'success';
  const food = res?.reportedEffects.resources?.food ?? 0;
  const warriors = res?.reportedEffects.resources?.warriors ?? 0;
  const calls = [0, 1].flatMap((i) => {
    const ordered = active?.choices[i]?.optionId as WarPosture | undefined;
    const done = executed[i];
    return ordered && done ? [{ i, ordered, done }] : [];
  });

  return (
    <div className="setpiece-step setpiece-resolution" data-testid="setpiece-war-return">
      <div className="resolution-card">
        <div className="resolution-banner">
          <span className={`outcome-tag outcome-${outcome}`}>{WAR_BANNER[outcome]}</span>
          <span className="muted small">{cmd ? `As ${cmd.name} tells it` : 'As you saw it'}</span>
        </div>
        <div className="resolution-body">
          <p className="resolution-narrative">{report?.text ?? step.prompt}</p>
          {cmd && calls.length > 0 && (
            <ul className="war-deeds">
              {calls.map(({ i, ordered, done }) => (
                <li
                  key={i}
                  data-testid={`war-deed-${i}`}
                  className={done === ordered ? 'war-deed kept' : 'war-deed broke'}
                >
                  <strong>{i === 0 ? 'At the approach' : 'At the clash'}:</strong> {cmd.name}{' '}
                  {done === ordered ? POSTURE_KEPT[done] : POSTURE_BROKE[done]}.
                  {done !== ordered && (
                    <span className="muted"> You ordered: {POSTURE_ORDERED[ordered]}.</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="resolution-spoils">
            {food > 0 && (
              <div className="spoil-item ok">
                <Icon name="meat" size={18} />
                <span>+{food} Food</span>
              </div>
            )}
            {warriors < 0 && (
              <div className="spoil-item danger">
                <Icon name="crossed-swords" size={18} />
                <span>{warriors} Warriors</span>
              </div>
            )}
            {res?.chiefInjured && (
              <div className="spoil-item danger">
                <Icon name="skull-crossed-bones" size={18} />
                <span>Chief Wounded in Action</span>
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          className="primary setpiece-action-btn"
          data-testid="conclude-war"
          onClick={() =>
            dispatch({
              type: 'setPieceChoice',
              stepIndex,
              optionId: step.options[0]?.id ?? 'conclude',
            })
          }
        >
          {step.options[0]?.label ?? 'Hear the reckoning'}
        </button>
      </div>
    </div>
  );
}
