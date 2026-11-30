import { useEffect, useState } from 'react';
import type { Environment } from '../feedback/capture.ts';
import { captureScreen } from '../feedback/images.ts';
import type { StoredNote } from '../feedback/localStore.ts';
import { downloadNotes, fileOnGithub, PASTE_HINT } from '../feedback/share.ts';
import {
  currentEnvironment,
  type Draft,
  migrateFromPage,
  type SendResult,
  sendFromPage,
} from '../feedback/sink.ts';
import { FeedbackSheet } from './FeedbackSheet.tsx';
import { Icon } from './Icon.tsx';
import './Feedback.css';

const TOAST_MS = 2600;
const TOAST_ACTIONS_MS = 15000;
const OPEN_EVENT = 'macrocosm:note';

/** The same note, opened from a game screen's top bar (the corner button hides while it shows). */
export function NoteButton() {
  return (
    <button
      type="button"
      className="ghost small note-button"
      aria-label="Note"
      title="Leave a note about the game ( ` )"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
    >
      <Icon name="scroll-quill" size={18} />
    </button>
  );
}

function typingInField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  const NOT_TEXT = ['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'];
  return el.tagName === 'INPUT' && !NOT_TEXT.includes((el as HTMLInputElement).type);
}

/**
 * Always-on "Note" button (and the backtick key on desktop): opens a sheet to leave feedback with
 * a snapshot and the game's context. Lives outside the game; never dispatches.
 */
export function FeedbackButton({
  send = sendFromPage,
  capture = captureScreen,
}: {
  send?: (draft: Draft, env: Environment) => Promise<SendResult>;
  capture?: () => Promise<Blob | null>;
}) {
  const [open, setOpen] = useState<null | { env: Environment; shot: Promise<Blob | null> }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [kept, setKept] = useState<StoredNote | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  // Notes kept on this device move into the database when this page has one.
  useEffect(() => {
    void migrateFromPage().catch(() => 0);
  }, []);

  const openSheet = () => {
    if (open) return;
    // Read the screen before the sheet exists, so the note describes what the player saw.
    const env = currentEnvironment();
    setOpen({ env, shot: capture() });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`' || e.metaKey || e.ctrlKey || e.altKey || typingInField(e.target)) return;
      e.preventDefault();
      openSheet();
    };
    const onOpen = () => openSheet();
    document.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(
      () => {
        setToast(null);
        setKept(null);
        setHint(null);
      },
      kept ? TOAST_ACTIONS_MS : TOAST_MS,
    );
    return () => clearTimeout(t);
  }, [toast, kept]);

  return (
    <>
      <button
        type="button"
        className="fb-button"
        data-feedback=""
        aria-label="Note"
        title="Leave a note about the game ( ` )"
        onClick={openSheet}
      >
        <Icon name="scroll-quill" size={20} />
      </button>
      {open && (
        <FeedbackSheet
          env={open.env}
          screenshot={open.shot}
          onSend={send}
          onClose={(sent) => {
            setOpen(null);
            if (!sent?.ok) return;
            setHint(null);
            setKept(sent.local ?? null);
            if (sent.local) setToast('Noted, and kept on this device.');
            else setToast(sent.notice ? `Noted. ${sent.notice}` : 'Noted. Thank you.');
          }}
        />
      )}
      {toast && (
        <div className="fb-toast" role="status" data-feedback="">
          {hint ?? toast}
          {kept && (
            <span className="fb-toast-actions">
              <button
                type="button"
                className="ghost small"
                onClick={() =>
                  void fileOnGithub(kept).then(({ copied }) => {
                    if (kept.images.length)
                      setHint(copied ? `Screenshot copied. ${PASTE_HINT}` : PASTE_HINT);
                  })
                }
              >
                File on GitHub
              </button>
              <button
                type="button"
                className="ghost small"
                onClick={() => void downloadNotes([kept])}
              >
                Download
              </button>
            </span>
          )}
        </div>
      )}
    </>
  );
}
