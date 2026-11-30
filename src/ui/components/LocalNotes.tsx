import { useCallback, useEffect, useRef, useState } from 'react';
import { copyPicture, cut, downloadNotes, safeIssueUrl } from '../feedback/handover.ts';
import {
  deviceStore,
  keptNotes,
  type LocalNote,
  NOTES_CHANGED,
  type NoteStore,
} from '../feedback/localStore.ts';
import './Feedback.css';

export const COPIED = 'Screenshot copied. Paste it into the issue.';
export const NOT_COPIED =
  "The screenshot couldn't be copied here. Attach it from a downloaded note instead.";
export const OPEN_AGAIN = 'Tap File on GitHub again to open the issue.';

/**
 * "File on GitHub". With a picture, the first tap copies it and only then opens the issue: copying
 * needs the page focused, which it no longer is once GitHub opens. Without one, or once copied,
 * it is a plain link.
 */
export function FileOnGitHub({
  note,
  onStatus,
  className = 'ghost small',
}: {
  note: LocalNote;
  /** Says what happened to the screenshot, or that the issue needs another tap. */
  onStatus?: (text: string) => void;
  className?: string;
}) {
  const [copyTried, setCopyTried] = useState(false);
  const href = safeIssueUrl(note.record, note.pictures.length);
  const first = note.pictures[0];
  return (
    <a
      className={`button-link ${className}`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        if (!first || copyTried) return;
        e.preventDefault();
        setCopyTried(true);
        void copyPicture(first.blob).then((ok) => {
          let win: Window | null = null;
          try {
            win = window.open(href, '_blank');
            if (win) win.opener = null;
          } catch {}
          onStatus?.(
            win ? (ok ? COPIED : NOT_COPIED) : `${ok ? COPIED : NOT_COPIED} ${OPEN_AGAIN}`,
          );
        });
      }}
    >
      File on GitHub
    </a>
  );
}

function preview(note: LocalNote): string {
  const t = note.record.text.trim();
  if (!t) return note.pictures.length ? '(pictures only)' : '(empty)';
  return Array.from(t).length > 90 ? `${cut(t, 89)}…` : t;
}

/**
 * Title screen: "Notes kept on this device (N)", shown only when there are some, opening a list
 * to file, download or delete them. Recounts whenever a note is kept, sent or deleted.
 */
export function LocalNotes({ store = deviceStore() }: { store?: NoteStore | null }) {
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Counts can finish out of order; only the latest one is shown.
  const latest = useRef(0);
  const refresh = useCallback(() => {
    const ask = ++latest.current;
    void keptNotes(store).then((n) => {
      if (ask === latest.current) setNotes(n);
    });
  }, [store]);

  useEffect(() => {
    refresh();
    window.addEventListener(NOTES_CHANGED, refresh);
    return () => window.removeEventListener(NOTES_CHANGED, refresh);
  }, [refresh]);

  useEffect(() => {
    if (open && notes.length === 0) setOpen(false);
  }, [open, notes.length]);

  if (notes.length === 0) return null;

  const remove = async (id: string) => {
    setConfirming(null);
    try {
      await store?.remove(id);
    } catch {
      setMessage('That note could not be deleted.');
    }
    refresh();
  };

  const downloadAll = async () => {
    setMessage((await downloadNotes(notes)) ? null : 'The download did not start.');
  };

  return (
    <>
      <button type="button" className="ghost small kept-notes" onClick={() => setOpen(true)}>
        Notes kept on this device ({notes.length})
      </button>
      {open && (
        <div className="fb-backdrop" data-feedback="">
          <button
            type="button"
            className="fb-dismiss"
            aria-label="Dismiss"
            tabIndex={-1}
            onClick={() => setOpen(false)}
          />
          <div
            className="fb-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Notes kept on this device"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setOpen(false);
            }}
          >
            <h2>Notes kept on this device</h2>
            <p className="muted small">
              These notes have not reached the builders yet. File each on GitHub, or download them
              all and share the file.
            </p>
            <ul className="fb-kept">
              {notes.map((n) => (
                <li key={n.id} className="fb-kept-note">
                  <span className="fb-kept-when muted small">
                    {n.record.localTime}
                    {n.record.season ? ` · ${n.record.season}` : ''}
                    {n.pictures.length ? ` · ${n.pictures.length} picture(s)` : ''}
                  </span>
                  <span className="fb-kept-text">{preview(n)}</span>
                  <span className="fb-actions">
                    <FileOnGitHub note={n} onStatus={setMessage} />
                    <span className="fb-spacer" />
                    {confirming === n.id ? (
                      <>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => setConfirming(null)}
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          className="danger small"
                          onClick={() => void remove(n.id)}
                        >
                          Delete for good
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => setConfirming(n.id)}
                      >
                        Delete
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {message && (
              <p className="fb-message fb-info" role="status">
                {message}
              </p>
            )}
            <div className="fb-actions">
              <button type="button" className="ghost" onClick={() => void downloadAll()}>
                Download all
              </button>
              <span className="fb-spacer" />
              <button type="button" className="primary" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
