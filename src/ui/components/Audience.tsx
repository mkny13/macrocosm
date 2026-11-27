import { useEffect, useRef, useState } from 'react';
import {
  type Action,
  type Character,
  type GameState,
  OFFICE_TITLE,
  reduce,
} from '../../engine/index.ts';
import { audienceTools, buildBrief, buildTurns } from '../../llm/audience.ts';
import { type CallRecord, migrateLocalTalks, saveTalk } from '../../llm/log.ts';
import { getSample, type Sample, type SampleMessage, sampleErrorText } from '../../llm/sample.ts';
import { LeaderPortrait, Portrait } from './Portrait.tsx';

// A private audience: you talk, they answer in character (D-039). Only inside claude.ai.
// What they say is performance; what they do goes through the engine via two tools.

type Line =
  | { kind: 'you'; text: string }
  | { kind: 'them'; text: string; failed?: boolean }
  | { kind: 'event'; text: string };

const keyFor = (s: GameState, c: Character) => `macrocosm.audience.${s.seed}.${c.id}`;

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
  c,
  dispatch,
  onClose,
}: {
  state: GameState;
  c: Character;
  dispatch: (a: Action) => void;
  onClose: () => void;
}) {
  const key = keyFor(state, c);
  const [lines, setLines] = useState<Line[]>(() => loadLines(key));
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [deep, setDeep] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const ctl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const sampleRef = useRef<Sample | null>(null);
  const [canTools, setCanTools] = useState(true);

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

  const send = async () => {
    const text = draft.trim();
    const sample = sampleRef.current;
    if (!text || busy || !sample) return;
    setDraft('');
    setNote('');
    setBusy(true);
    const before: Line[] = [...lines, { kind: 'you', text }];
    let reply = '';
    const events: Line[] = [];
    const show = () => setLines([...before, ...events, { kind: 'them', text: reply || '…' }]);
    show();

    const said: SampleMessage[] = before.flatMap((l): SampleMessage[] =>
      l.kind === 'you'
        ? [{ role: 'user', content: l.text }]
        : l.kind === 'them' && !l.failed
          ? [{ role: 'assistant', content: l.text }]
          : l.kind === 'event'
            ? [{ role: 'user', content: `(What happened: ${l.text})` }]
            : [],
    );
    const apply = (a: Action) => {
      const prev = stateRef.current;
      const next = reduce(prev, a);
      if (next === prev) return { ok: false as const };
      stateRef.current = next;
      dispatch(a);
      return { ok: true as const, state: next };
    };
    const tools = canTools
      ? audienceTools(
          c,
          () => stateRef.current,
          apply,
          (t) => {
            used.push(t);
            events.push({ kind: 'event', text: t });
            show();
          },
        )
      : undefined;

    ctl.current = new AbortController();
    const turns = buildTurns(buildBrief(stateRef.current, c), said);
    const started = Date.now();
    const used: string[] = [];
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
      saveTalk(state.seed, c.id, {
        advisor: c.name,
        office: OFFICE_TITLE[c.office],
        turn: stateRef.current.turn,
        lines: final,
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
      const final: Line[] = [...before, ...events, { kind: 'them', text: reply }];
      setLines(final);
      persist(final, record(reply.length));
      if (res.truncated) setNote('They trail off. Ask for less at a time.');
    } catch (e) {
      const partial = (e as { text?: string }).text ?? '';
      const final: Line[] = [
        ...before,
        ...events,
        ...(partial ? [{ kind: 'them' as const, text: partial, failed: true }] : []),
      ];
      setLines(final);
      persist(final, record(partial.length, (e as { code?: string }).code ?? 'error'));
      setNote(sampleErrorText(e));
    } finally {
      setBusy(false);
      ctl.current = null;
    }
  };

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
        aria-label={`Audience with ${c.name}`}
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
          <Portrait c={c} size={56} />
          <div>
            <h2>{c.name}</h2>
            <div className="muted small">
              {OFFICE_TITLE[c.office]} · a private audience. Words are free; orders and honors are
              real.
            </div>
          </div>
        </div>
        <div className="audience-feed">
          {lines.length === 0 && (
            <p className="muted small">
              {c.name} waits by your fire. Ask anything, or give an order on a matter before the
              council.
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
                <div className="bubble you">{l.text}</div>
                <LeaderPortrait seed={state.leaderName} size={28} />
              </div>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: append-only transcript
              <div key={i} className="msg from-advisor">
                <Portrait c={c} size={28} badge={false} />
                <div className="bubble audience-words">
                  {busy && i === lines.length - 1 && l.text === '…' ? (
                    <em className="muted">{c.name} considers…</em>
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
            placeholder={`Speak to ${c.name}…`}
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
