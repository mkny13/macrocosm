import type { Action, GameState } from '../../engine/index.ts';
import { AdvisorChannel, pendingMattersOf } from './AdvisorChannel.tsx';
import { Audience } from './Audience.tsx';
import { CouncilChat } from './CouncilChat.tsx';
import { Portrait } from './Portrait.tsx';
import './CouncilPane.css';

/** Tab keys: `council` is the feed; `talk` is whole-council talk; anything else is an advisor id. */
export const COUNCIL_TAB = 'council';
export const TALK_TAB = 'talk';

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
