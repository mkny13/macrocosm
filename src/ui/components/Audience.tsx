import { useEffect, useRef, useState } from 'react';
import { type Action, type GameState, OFFICE_TITLE, reduce } from '../../engine/index.ts';
import { audienceTools, buildBrief, buildTurns, splitSpeech } from '../../llm/audience.ts';
import { type CallRecord, migrateLocalTalks, saveTalk } from '../../llm/log.ts';
import { getSample, type Sample, type SampleMessage, sampleErrorText } from '../../llm/sample.ts';
import { freeOrderBook, loadFreeOrders } from '../freeOrders.ts';
import { LeaderPortrait, Portrait } from './Portrait.tsx';

// Talk with the council: you speak to everyone or to chosen advisors, and they answer in
// character, each in their own voice (D-041). Only inside claude.ai. What they say is
// performance; what they do goes through the engine and the order book via tools.

type Line =
  | { kind: 'you'; text: string; to?: string[]; turn?: number }
  | { kind: 'them'; text: string; id?: string; failed?: boolean; turn?: number }
  | { kind: 'event'; text: string; turn?: number };

const keyFor = (s: GameState) => `macrocosm.council.${s.seed}`;

function loadLines(key: string): Line[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Line[]).slice(-60) : [];
  } catch {
    return [];
  }
}

function saveLines(key: string, lines: Line[]) {
  try {
    localStorage.setItem(key, JSON.stringify(lines.slice(-60)));
  } catch {}
}

function loadCalls(key: string): CallRecord[] {
  try {
    const raw = localStorage.getItem(`${key}.calls`);
    return raw ? (JSON.parse(raw) as CallRecord[]).slice(-200) : [];
  } catch {
    return [];
  }
}

function saveCalls(key: string, calls: CallRecord[]) {
  try {
    localStorage.setItem(`${key}.calls`, JSON.stringify(calls.slice(-200)));
  } catch {}
}

/** Where audiences stand: 'on' inside claude.ai with Claude reachable, 'blocked' when the page is
 * inside a Claude viewer that does not offer Claude to pages, 'outside' anywhere else. */
export type Voices = 'checking' | 'on' | 'blocked' | 'outside';

export function useVoices(): Voices {
  const inClaude = typeof (globalThis as { claude?: unknown }).claude !== 'undefined';
  const [v, setV] = useState<Voices>(inClaude ? 'checking' : 'outside');
  useEffect(() => {
    if (!inClaude) return;
    let live = true;
    getSample().then((s) => {
      if (live) setV(s ? 'on' : 'blocked');
      if (s) void migrateLocalTalks();
    });
    return () => {
      live = false;
    };
  }, [inClaude]);
  return v;
}

export function Audience({
  state,
  initial,
  dispatch,
  onClose,
}: {
  state: GameState;
  /** Advisors called to the fire when the talk opens; empty means the whole council. */
  initial: string[];
  dispatch: (a: Action) => void;
  onClose: () => void;
}) {
  const key = keyFor(state);
  const council = state.characters.filter((c) => c.alive);
  const [lines, setLines] = useState<Line[]>(() => loadLines(key));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [deep, setDeep] = useState(false);
  const [present, setPresent] = useState<string[]>(() =>
    initial.length ? initial : council.map((c) => c.id),
  );
  const [, bump] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const ctl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const sampleRef = useRef<Sample | null>(null);
  const [canTools, setCanTools] = useState(true);
  const here = council.filter((c) => present.includes(c.id));
  const nameOf = (id?: string) => state.characters.find((c) => c.id === id)?.name ?? '';
  const myOrders = loadFreeOrders(state.seed).filter((o) => o.turn === state.turn);

  useEffect(() => {
    getSample().then(async (s) => {
      sampleRef.current = s;
      const lim = await s?.limits().catch(() => null);
      setCanTools(!!lim?.tools);
    });
    return () => ctl.current?.abort();
  }, []);
  useEffect(() => saveLines(key, lines), [key, lines]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll as the talk grows
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [lines]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const toggle = (id: string) =>
    setPresent((p) =>
      p.includes(id) ? (p.length > 1 ? p.filter((x) => x !== id) : p) : [...p, id],
    );
  const everyone = present.length === council.length;

  const send = async () => {
    const text = draft.trim();
    const sample = sampleRef.current;
    if (!text || busy || !sample || !here.length) return;
    setDraft('');
    setNote('');
    setBusy(true);
    const to = everyone ? [] : here.map((c) => c.id);
    const turn = stateRef.current.turn;
    const before: Line[] = [...lines, { kind: 'you', text, to, turn }];
    let reply = '';
    const events: Line[] = [];
    const speeches = (t: string): Line[] =>
      splitSpeech(t, here).map((x) => ({ kind: 'them' as const, id: x.id, text: x.text, turn }));
    const show = () => {
      const said = speeches(reply);
      setLines([
        ...before,
        ...events,
        ...(said.length ? said : [{ kind: 'them' as const, text: '…' }]),
      ]);
    };
    show();

    // The conversation so far, as the model sees it. Adjacent turns of one role are merged.
    const said: SampleMessage[] = [];
    const add = (role: 'user' | 'assistant', content: string) => {
      const last = said.at(-1);
      if (last && last.role === role) last.content += `\n${content}`;
      else said.push({ role, content });
    };
    // Only this season's words go to the model; earlier seasons live on in the chronicle.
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
    const book = freeOrderBook(state.seed, () => bump((n) => n + 1));
    const used: string[] = [];
    const tools = canTools
      ? audienceTools(
          here,
          () => stateRef.current,
          apply,
          (t) => {
            used.push(t);
            events.push({ kind: 'event', text: t, turn });
            show();
          },
          book,
        )
      : undefined;

    ctl.current = new AbortController();
    const turns = buildTurns(buildBrief(stateRef.current, here, book.list()), said);
    const started = Date.now();
    const record = (replyChars: number, error?: string) => {
      const calls = [
        ...loadCalls(key),
        {
          at: new Date().toISOString(),
          tier: deep ? 'default' : 'quick',
          promptChars: turns.reduce((n, t) => n + t.content.length, 0),
          replyChars,
          ms: Date.now() - started,
          tools: used,
          ...(error ? { error } : {}),
        },
      ];
      saveCalls(key, calls);
      return calls;
    };
    const persist = (final: Line[], calls: CallRecord[]) =>
      saveTalk(state.seed, 'council', {
        advisor: here.map((c) => c.name).join(', '),
        office: 'council',
        turn: stateRef.current.turn,
        lines: final.map((l) => (l.kind === 'them' && l.id ? { ...l, name: nameOf(l.id) } : l)),
        calls,
      });
    try {
      const res = await sample(turns, {
        cache: false,
        signal: ctl.current.signal,
        modelTier: deep ? 'default' : 'quick',
        ...(tools ? { tools } : {}),
        onText: ({ text: t }) => {
          reply = t;
          show();
        },
      });
      reply = res.text;
      const final: Line[] = [...before, ...events, ...speeches(reply)];
      setLines(final);
      persist(final, record(reply.length));
      if (res.truncated) setNote('They trail off. Ask for less at a time.');
    } catch (e) {
      const partial = (e as { text?: string }).text ?? '';
      const final: Line[] = [
        ...before,
        ...events,
        ...speeches(partial).map((l) => ({ ...l, failed: true })),
      ];
      setLines(final);
      persist(final, record(partial.length, (e as { code?: string }).code ?? 'error'));
      setNote(sampleErrorText(e));
    } finally {
      setBusy(false);
      ctl.current = null;
    }
  };

  const title = here.length === 1 ? (here[0]?.name ?? '') : everyone ? 'The council' : 'Council';
  return (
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
              title={OFFICE_TITLE[c.office]}
            >
              <Portrait c={c} size={20} badge={false} /> {c.name}
            </button>
          ))}
        </fieldset>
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
        {myOrders.length > 0 && (
          <details className="free-orders">
            <summary className="muted small">
              Your orders this season ({myOrders.length}), judged at season's end
            </summary>
            <ul className="small">
              {myOrders.map((o) => (
                <li key={o.id}>
                  {nameOf(o.advisorId)}: “{o.instructions}”
                  {o.objection ? ' (against their counsel)' : ''}
                </li>
              ))}
            </ul>
          </details>
        )}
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
              <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} />{' '}
              Let them think (slower)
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
      </div>
    </div>
  );
}
