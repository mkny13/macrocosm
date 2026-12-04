import { type Ref, useState } from 'react';
import { getSetPiece } from '../../content/index.ts';
import {
  type Action,
  describeLevel,
  type GameState,
  getSetPieceStep,
  OFFICE_TITLE,
  officeTitle,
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

  return (
    <div ref={ref} className="setpiece-scene" data-testid="setpiece">
      <div className="setpiece-header">
        <div className="setpiece-badge">
          <Icon name={def.clanMeet ? 'campfire' : 'hunting-horn'} size={16} />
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

      {!def.clanMeet && step.id === 'resolution' && (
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
  const hunter = state.characters.find((c) => c.alive && c.office === 'huntmaster');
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
            const isFit = c.office !== undefined && selectedPlan?.delegates.includes(c.office);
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
    state.characters.find((c) => c.alive && c.office === 'speaker')?.id ?? 'chief',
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
            <button
              type="button"
              key={o.id}
              aria-pressed={selected === o.id}
              className={`choice setpiece-choice ${selected === o.id ? 'chosen' : ''}`}
              data-testid={`meet-option-${o.id}`}
              onClick={() => (isEnd ? undefined : setSelected(o.id))}
              disabled={isEnd}
            >
              <div className="choice-header">
                <strong>{o.label}</strong>
              </div>
              {o.trade && o.trade.cost > 0 && (
                <div className="choice-sub muted">Costs {o.trade.cost} food</div>
              )}
            </button>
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
