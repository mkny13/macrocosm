import { useCallback, useEffect, useState } from 'react';
import {
  deleteNote,
  listNotes,
  NOTES_CHANGED_EVENT,
  type StoredNote,
} from '../feedback/localStore.ts';
import { downloadNotes, fileOnGithub, PASTE_HINT } from '../feedback/share.ts';
import './Feedback.css';

/** Title-screen list of notes kept on this device and not yet sent anywhere. */
export function LocalNotes() {
  const [notes, setNotes] = useState<StoredNote[]>([]);
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setNotes((await listNotes()).filter((n) => !n.sent));
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener(NOTES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(NOTES_CHANGED_EVENT, refresh);
  }, [refresh]);

  if (notes.length === 0) return null;
  return (
    <div className="local-notes">
      <button type="button" className="ghost small" onClick={() => setOpen(!open)}>
        Notes kept on this device ({notes.length})
      </button>
      {open && (
        <>
          <ul aria-label="Notes kept on this device">
            {notes.map((n) => (
              <li key={n.id}>
                <p className="note-text small">{n.record.text || '(picture only)'}</p>
                <span className="muted small">{n.record.localTime}</span>
                <div className="note-actions">
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() =>
                      void fileOnGithub(n).then(({ copied }) => {
                        if (n.images.length)
                          setHint(copied ? `Screenshot copied. ${PASTE_HINT}` : PASTE_HINT);
                      })
                    }
                  >
                    File on GitHub
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => void deleteNote(n.id)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {hint && <p className="muted small">{hint}</p>}
          <button type="button" className="ghost small" onClick={() => void downloadNotes(notes)}>
            Download all
          </button>
        </>
      )}
    </div>
  );
}
