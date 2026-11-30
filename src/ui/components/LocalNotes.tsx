import { useCallback, useEffect, useState } from 'react';
import { copyPicture, downloadNotes, issueUrl } from '../feedback/handover.ts';
import {
  deviceStore,
  keptNotes,
  type LocalNote,
  NOTES_CHANGED,
  type NoteStore,
} from '../feedback/localStore.ts';
import './Feedback.css';

/** "File on GitHub": a real link (never popup-blocked) that copies the first picture as it opens. */
export function FileOnGitHub({
  note,
  onCopied,
  className = 'ghost small',
}: {
  note: LocalNote;
  onCopied?: (copied: boolean) => void;
  className?: string;
}) {
  const first = note.pictures[0];
  return (
    <a
      className={`button-link ${className}`}
      href={issueUrl(note.record, note.pictures.length)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        if (first) void copyPicture(first.blob).then((ok) => onCopied?.(ok));
      }}
    >
      File on GitHub
    </a>
  );
}

function preview(note: LocalNote): string {
  const t = note.record.text.trim();
  if (!t) return note.pictures.length ? '(pictures only)' : '(empty)';
  return t.length > 90 ? `${t.slice(0, 89)}…` : t;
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

  const refresh = useCallback(() => {
    void keptNotes(store).then(setNotes);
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
                    <FileOnGitHub
                      note={n}
                      onCopied={(ok) =>
                        setMessage(ok ? 'Screenshot copied. Paste it into the issue.' : null)
                      }
                    />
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
