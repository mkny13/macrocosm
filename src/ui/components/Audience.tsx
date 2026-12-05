import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  type Action,
  clanIdentity,
  type GameState,
  interruptionDue,
  OFFICE_TITLE,
  officeTitle,
  reduce,
} from '../../engine/index.ts';
import { parleyChiefIds, splitSpeech as splitSpeechFor, talk } from '../../llm/audience.ts';
import { getSample, type Sample, type SampleMessage, sampleErrorText } from '../../llm/sample.ts';
import type { TranscriptLine } from '../../llm/talkMemory.ts';
import { freeOrderBook } from '../freeOrders.ts';
import { loadLines, saveLines, talkKey } from '../talkLog.ts';
import { LeaderPortrait, Portrait } from './Portrait.tsx';
import './Audience.css';

// Talk with the council: you speak to one advisor or to everyone, and they answer in character,
// each in their own voice (D-044). Only when a model is present. What they say is performance;
// what they do goes through the engine via two tools. The transcript lives in localStorage,
// never in GameState.

type Line = TranscriptLine;

export function Audience({
  state,
  initial,
  dispatch,
  onClose,
  inline = false,
}: {
  state: GameState;
  /** Advisors called to the fire when the talk opens; empty means the whole council. */
  initial: string[];
  dispatch: (a: Action) => void;
  onClose: () => void;
  /** Render in place (a council-pane tab) instead of as a modal sheet. */
  inline?: boolean;
}) {
  const council = state.characters.filter((c) => c.alive);
  const scope = initial.length === 1 ? (initial[0] ?? 'council') : 'council';
  const key = talkKey(state.seed, scope);
  const [lines, setLines] = useState<Line[]>(() => loadLines(key));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [deep, setDeep] = useState(false);
  const [present, setPresent] = useState<string[]>(() =>
    initial.length ? initial : council.map((c) => c.id),
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const ctl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const sampleRef = useRef<Sample | null>(null);
  const here = council.filter((c) => present.includes(c.id));
  const nameOf = (id?: string) =>
    state.characters.find((c) => c.id === id)?.name ??
    (id?.startsWith('clan:') ? clanIdentity(state, id.slice(5))?.chief.name : undefined) ??
    '';

  useEffect(() => {
    getSample().then((s) => {
      sampleRef.current = s;
      if (!s) setNote(sampleErrorText({ code: 'not_granted' }));
    });
    return () => ctl.current?.abort();
  }, []);
  useEffect(() => saveLines(key, lines), [key, lines]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll as the talk grows
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [lines]);
  useEffect(() => {
    if (inline) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose, inline]);

  const toggle = (id: string) =>
    setPresent((p) =>
      p.includes(id) ? (p.length > 1 ? p.filter((x) => x !== id) : p) : [...p, id],
    );
  const everyone = present.length === council.length;

  /** Runs one exchange of the talk on the lines so far; returns false when it failed. */
  const exchange = async (before: Line[]): Promise<{ ok: boolean; lines: Line[] }> => {
    const sample = sampleRef.current;
    if (!sample) return { ok: false, lines: before };
    const turn = stateRef.current.turn;
    const toLines = (speeches: { id: string; text: string }[]): Line[] =>
      speeches.map((x) => ({ kind: 'them' as const, id: x.id, text: x.text, turn }));
    const eventLines = (events: string[]): Line[] =>
      events.map((t) => ({ kind: 'event' as const, text: t, turn }));
    const splitFor = (reply: string) =>
      splitSpeechFor(reply, here, parleyChiefIds(stateRef.current));
    const show = (reply: string, events: string[]) => {
      const said = toLines(splitFor(reply));
      setLines([
        ...before,
        ...eventLines(events),
        ...(said.length ? said : [{ kind: 'them' as const, text: '…' }]),
      ]);
    };
    show('', []);

    // The conversation so far, as the model sees it. Only this season's words go to the model.
    const said: SampleMessage[] = [];
    const add = (role: 'user' | 'assistant', content: string) => {
      const last = said.at(-1);
      if (last && last.role === role) last.content += `\n${content}`;
      else said.push({ role, content });
    };
    for (const l of before.filter((x) => x.turn === turn)) {
      if (l.kind === 'you') {
        const names = (l.to ?? []).map(nameOf).filter(Boolean);
        add('user', `(To ${names.length ? names.join(', ') : 'the whole council'}) ${l.text}`);
      } else if (l.kind === 'them' && !l.failed && l.id) add('assistant', `[[${l.id}]]\n${l.text}`);
      else if (l.kind === 'event') add('user', `(What happened: ${l.text})`);
    }
    const apply = (a: Action) => {
      const prev = stateRef.current;
      const next = reduce(prev, a);
      if (next === prev) return { ok: false as const };
      stateRef.current = next;
      dispatch(a);
      return { ok: true as const, state: next };
    };

    ctl.current = new AbortController();
    let events: string[] = [];
    try {
      const res = await talk({
        sample,
        present: here,
        getState: () => stateRef.current,
        apply,
        said,
        deep,
        book: freeOrderBook(stateRef.current.seed),
        signal: ctl.current.signal,
        onUpdate: (u) => {
          events = [...u.events];
          show(u.reply, u.events);
        },
      });
      const done = [...before, ...eventLines(res.events), ...toLines(res.speeches)];
      setLines(done);
      if (res.truncated) setNote('They trail off. Ask for less at a time.');
      return { ok: true, lines: done };
    } catch (e) {
      const partial = (e as { text?: string }).text ?? '';
      const failed = [
        ...before,
        ...eventLines(events),
        ...toLines(splitFor(partial)).map((l) => ({ ...l, failed: true })),
      ];
      setLines(failed);
      setNote(sampleErrorText(e));
      return { ok: false, lines: failed };
    } finally {
      ctl.current = null;
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || busy || !sampleRef.current || !here.length) return;
    setDraft('');
    setNote('');
    setBusy(true);
    try {
      const to = everyone ? [] : here.map((c) => c.id);
      const turn = stateRef.current.turn;
      // Now and then a thread near its end breaks into the talk (#172): the event goes in the
      // talk, its matter joins the season's, and those at the fire react to it. An order given in
      // the exchange may already have let it break in; it is shown all the same.
      const due = interruptionDue(stateRef.current);
      const first = await exchange([...lines, { kind: 'you', text, to, turn }]);
      if (due && first.ok) {
        if (interruptionDue(stateRef.current)) {
          const next = reduce(stateRef.current, { type: 'interrupt' });
          if (next !== stateRef.current) {
            stateRef.current = next;
            dispatch({ type: 'interrupt' });
          }
        }
        if (stateRef.current.lastInterruption === turn)
          await exchange([...first.lines, { kind: 'event', text: due, turn }]);
      }
    } finally {
      setBusy(false);
    }
  };

  const title = here.length === 1 ? (here[0]?.name ?? '') : everyone ? 'The council' : 'Council';
  const frame = (children: ReactNode) =>
    inline ? (
      <section className="audience-inline" data-testid="audience" aria-label={`Talk with ${title}`}>
        {children}
      </section>
    ) : (
      <div className="sheet-backdrop">
        <button
          type="button"
          className="sheet-dismiss"
          aria-label="Close"
          tabIndex={-1}
          onClick={() => !busy && onClose()}
        />
        <div
          className="sheet audience"
          role="dialog"
          aria-modal="true"
          aria-label={`Talk with ${title}`}
          data-testid="audience"
        >
          <button
            type="button"
            className="ghost small close"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            ✕
          </button>
          <div className="sheet-head">
            <h2>At your fire</h2>
            <div className="muted small">Words are free; orders and honors are real.</div>
          </div>
          {children}
        </div>
      </div>
    );
  return frame(
    <>
      {!(inline && initial.length === 1) && (
        <fieldset className="present" disabled={busy}>
          <legend className="muted small">Who is with you</legend>
          <button
            type="button"
            className={everyone ? 'chip on' : 'chip'}
            aria-pressed={everyone}
            onClick={() => setPresent(council.map((c) => c.id))}
          >
            Everyone
          </button>
          {council.map((c) => (
            <button
              key={c.id}
              type="button"
              className={present.includes(c.id) ? 'chip on' : 'chip'}
              aria-pressed={present.includes(c.id)}
              onClick={() => toggle(c.id)}
              title={officeTitle(c.office)}
            >
              <Portrait c={c} size={20} badge={false} /> {c.name}
            </button>
          ))}
        </fieldset>
      )}
      <div className="audience-feed">
        {lines.length === 0 && (
          <p className="muted small">
            The council waits by your fire. Speak to all of them, or choose who you want with you
            above. Ask anything, give any order; they will tell you what they think of it.
          </p>
        )}
        {lines.map((l, i) =>
          l.kind === 'event' ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: append-only transcript
            <div key={i} className="sys card-court">
              {l.text}
            </div>
          ) : l.kind === 'you' ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: append-only transcript
            <div key={i} className="msg from-you">
              <div className="bubble you">
                {l.to?.length ? (
                  <span className="muted small">To {l.to.map(nameOf).join(', ')}: </span>
                ) : null}
                {l.text}
              </div>
              <LeaderPortrait seed={state.leaderName} size={28} />
            </div>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: append-only transcript
            <div key={i} className="msg from-advisor">
              {(() => {
                const who = state.characters.find((c) => c.id === l.id);
                return who ? <Portrait c={who} size={28} badge={false} /> : null;
              })()}
              <div className="bubble audience-words">
                {l.id && <div className="speaker">{nameOf(l.id)}</div>}
                {busy && i === lines.length - 1 && l.text === '…' ? (
                  <em className="muted">
                    {here.length === 1 ? `${here[0]?.name} considers…` : 'The council considers…'}
                  </em>
                ) : (
                  l.text
                )}
              </div>
            </div>
          ),
        )}
        <div ref={end} />
      </div>
      {note && <p className="warn">{note}</p>}
      <form
        className="audience-say"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          value={draft}
          rows={2}
          aria-label="Your words"
          placeholder={
            everyone ? 'Speak to the council…' : `Speak to ${here.map((c) => c.name).join(', ')}…`
          }
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <div className="audience-actions">
          <label className="muted small">
            <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> Let
            them think (slower)
          </label>
          {busy ? (
            <button type="button" className="secondary" onClick={() => ctl.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="primary" disabled={!draft.trim()}>
              Speak
            </button>
          )}
        </div>
      </form>
    </>,
  );
}
