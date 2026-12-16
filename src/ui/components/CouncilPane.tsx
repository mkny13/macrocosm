import { useState } from 'react';
import { CUSTOMS, type CustomDef, type CustomPath, VOICES } from '../../content/index.ts';
import {
  type Action,
  canAdoptCustom,
  type GameState,
  type ResourceKey,
} from '../../engine/index.ts';
import { AdvisorChannel, pendingMattersOf } from './AdvisorChannel.tsx';
import { Audience } from './Audience.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { CouncilChat } from './CouncilChat.tsx';
import { Portrait } from './Portrait.tsx';
import './CouncilPane.css';

/** Tab keys: `council` is the feed; `talk` is whole-council talk; anything else is an advisor id. */
export const COUNCIL_TAB = 'council';
export const TALK_TAB = 'talk';

const PATH_LABELS: Record<CustomPath, string> = {
  ancestors: 'The Ancestors',
  hunt: 'The Hunt',
  hearth: 'The Hearth',
};

const PATH_ORDER: readonly CustomPath[] = ['ancestors', 'hunt', 'hearth'];

const UPKEEP_WORDS: Record<ResourceKey, { pos: string; neg: string }> = {
  cohesion: { pos: 'steadies unity', neg: 'strains unity' },
  knowledge: { pos: 'grows lore', neg: 'costs lore' },
  food: { pos: 'brings in food', neg: 'takes food' },
  population: { pos: 'draws more people', neg: 'thins the band' },
  warriors: { pos: 'trains more warriors', neg: 'costs warriors' },
};

function voiceName(id: string): string {
  return VOICES.find((v) => v.id === id)?.name ?? id;
}

function describeUpkeep(upkeep: CustomDef['upkeep']): string {
  const parts: string[] = [];
  for (const [key, delta] of Object.entries(upkeep)) {
    if (!delta) continue;
    const words = UPKEEP_WORDS[key as ResourceKey];
    if (words) parts.push(delta > 0 ? words.pos : words.neg);
  }
  return parts.length ? `Each season: ${parts.join(', ')}.` : '';
}

function describeVoices(voices: CustomDef['voices']): string {
  const pleased: string[] = [];
  const angered: string[] = [];
  for (const [id, delta] of Object.entries(voices)) {
    if (!delta) continue;
    if (delta > 0) pleased.push(voiceName(id));
    else angered.push(voiceName(id));
  }
  const parts: string[] = [];
  if (pleased.length) parts.push(`Pleases ${pleased.join(', ')}`);
  if (angered.length) parts.push(`angers ${angered.join(', ')}`);
  return parts.length ? `${parts.join('; ')}.` : '';
}

function describeEffects(def: CustomDef): string {
  return [describeUpkeep(def.upkeep), describeVoices(def.voices)].filter(Boolean).join(' ');
}

function seasonBlockReason(state: GameState): string | null {
  if (state.lastCustomTurn === state.turn) return 'Already adopted a custom this season.';
  if (state.attention < 1) return 'No attention left this season.';
  return null;
}

export function CustomsSection({
  state,
  dispatch,
}: {
  state: GameState;
  dispatch: (a: Action) => void;
}) {
  const [open, setOpen] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const activeIds = state.customs ?? [];
  const adopted = CUSTOMS.filter((c) => activeIds.includes(c.id));
  const nextByPath = PATH_ORDER.flatMap((path) => {
    const next = CUSTOMS.find((c) => c.path === path && !activeIds.includes(c.id));
    return next ? [{ path, def: next }] : [];
  });
  const blocked = seasonBlockReason(state);
  const revokingDef = revokingId ? CUSTOMS.find((c) => c.id === revokingId) : undefined;
  const likedByRevoked = revokingDef
    ? Object.entries(revokingDef.voices)
        .filter(([, delta]) => delta !== undefined && delta > 0)
        .map(([id]) => voiceName(id))
    : [];

  return (
    <section className="customs-section" aria-label="Customs" data-testid="customs-section">
      <button
        type="button"
        className="customs-toggle"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        <span>{open ? '▾' : '▸'} Customs</span>
        <span className="muted small">
          {adopted.length ? adopted.map((c) => c.title).join(' · ') : 'none held'}
        </span>
      </button>
      {open && (
        <div className="customs-body">
          {adopted.length > 0 && (
            <div className="customs-group" data-testid="customs-adopted">
              <div className="reply-label">Held by the band</div>
              {adopted.map((c) => (
                <div key={c.id} className="custom-card">
                  <div className="custom-head">
                    <strong>{c.title}</strong>
                    <span className="muted small">{PATH_LABELS[c.path]}</span>
                  </div>
                  <p className="custom-text">{c.text}</p>
                  <p className="custom-effects muted small">{describeEffects(c)}</p>
                  <button
                    type="button"
                    className="danger small"
                    onClick={() => setRevokingId(c.id)}
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
          {nextByPath.length > 0 && (
            <div className="customs-group" data-testid="customs-next">
              <div className="reply-label">Next steps</div>
              {blocked && <p className="custom-blocked muted small">{blocked}</p>}
              {nextByPath.map(({ path, def }) => {
                const allowed = canAdoptCustom(state, def.id);
                const tooEarly = !blocked && def.minTurn !== undefined && state.turn < def.minTurn;
                return (
                  <div key={def.id} className="custom-card">
                    <div className="custom-head">
                      <strong>{def.title}</strong>
                      <span className="muted small">{PATH_LABELS[path]}</span>
                    </div>
                    <p className="custom-text">{def.text}</p>
                    <p className="custom-effects muted small">{describeEffects(def)}</p>
                    {tooEarly && (
                      <p className="custom-blocked muted small">
                        The band is not yet ready for this.
                      </p>
                    )}
                    <button
                      type="button"
                      className="secondary small"
                      disabled={!allowed}
                      onClick={() => dispatch({ type: 'adoptCustom', id: def.id })}
                    >
                      Adopt
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {revokingDef && (
        <ConfirmDialog
          title={`Set aside ${revokingDef.title}?`}
          body={
            likedByRevoked.length
              ? `Setting this custom aside will fray the band's unity and anger those who held it dear (${likedByRevoked.join(', ')}).`
              : "Setting this custom aside will fray the band's unity and anger those who held it dear."
          }
          confirmLabel="Set aside"
          cancelLabel="Keep it"
          onConfirm={() => {
            dispatch({ type: 'revokeCustom', id: revokingDef.id });
            setRevokingId(null);
          }}
          onCancel={() => setRevokingId(null)}
        />
      )}
    </section>
  );
}

/**
 * The council pane: a tab strip (Council always first, then one tab per advisor opened this
 * session) over the matching channel. Talking to an advisor never leaves the page (D-046).
 * The feed stays mounted when another tab is focused, so its scroll position survives.
 */
export function CouncilPane({
  state,
  dispatch,
  tabs,
  active,
  onActivate,
  onCloseTab,
  onOpen,
  onTalk,
}: {
  state: GameState;
  dispatch: (a: Action) => void;
  tabs: string[];
  active: string;
  onActivate: (key: string) => void;
  onCloseTab: (key: string) => void;
  onOpen: (advisorId: string) => void;
  onTalk: (advisorIds: string[]) => void;
}) {
  const advisor = state.characters.find((c) => c.id === active);
  return (
    <div className="council-pane">
      <div className="council-tabs" role="tablist" aria-label="Council tabs">
        <button
          type="button"
          role="tab"
          data-tab-key={COUNCIL_TAB}
          aria-selected={active === COUNCIL_TAB}
          className={active === COUNCIL_TAB ? 'ctab active' : 'ctab'}
          onClick={() => onActivate(COUNCIL_TAB)}
        >
          Council
        </button>
        {tabs.map((key) => {
          const c = state.characters.find((x) => x.id === key);
          if (key !== TALK_TAB && !c) return null;
          const dot = c ? pendingMattersOf(state, c.id).length > 0 : false;
          const isActive = active === key;
          return (
            <span key={key} className={isActive ? 'ctab-wrap active' : 'ctab-wrap'}>
              <button
                type="button"
                role="tab"
                data-tab-key={key}
                aria-selected={isActive}
                className={isActive ? 'ctab active' : 'ctab'}
                onClick={() => onActivate(key)}
              >
                {c && <Portrait c={c} size={20} badge={false} />}
                <span>{c ? c.name : 'The council'}</span>
                {dot && (
                  <span
                    className="ctab-dot"
                    role="img"
                    aria-label="A matter waits for your order"
                    data-testid="tab-dot"
                  />
                )}
              </button>
              <button
                type="button"
                className="ctab-close"
                aria-label={`Close ${c ? c.name : 'the council'} tab`}
                onClick={() => onCloseTab(key)}
              >
                ×
              </button>
            </span>
          );
        })}
      </div>
      <div className="council-body" hidden={active !== COUNCIL_TAB}>
        <CouncilChat state={state} dispatch={dispatch} onSelect={onOpen} onTalk={onTalk} />
      </div>
      {advisor && active !== COUNCIL_TAB && (
        <AdvisorChannel
          key={advisor.id}
          state={state}
          c={advisor}
          dispatch={dispatch}
          onClose={() => onCloseTab(advisor.id)}
        />
      )}
      {active === TALK_TAB && (
        <Audience
          key="talk"
          inline
          state={state}
          initial={[]}
          dispatch={dispatch}
          onClose={() => onCloseTab(TALK_TAB)}
        />
      )}
    </div>
  );
}
