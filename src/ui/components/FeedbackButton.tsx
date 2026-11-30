import { useEffect, useState } from 'react';
import type { Environment } from '../feedback/capture.ts';
import { downloadNotes } from '../feedback/handover.ts';
import { captureScreen } from '../feedback/images.ts';
import type { LocalNote } from '../feedback/localStore.ts';
import {
  currentEnvironment,
  type Draft,
  type SendResult,
  sendFromPage,
  uploadKeptFromPage,
} from '../feedback/sink.ts';
import { FeedbackSheet } from './FeedbackSheet.tsx';
import { Icon } from './Icon.tsx';
import { FileOnGitHub } from './LocalNotes.tsx';
import './Feedback.css';

const TOAST_MS = 2600;
/** Long enough to choose how to hand a kept note over; the title screen lists it after. */
const KEPT_TOAST_MS = 15_000;

export const KEPT_MESSAGE =
  'Kept on this device. Hand it over now, or later from the title screen.';
const KEPT_WITH_PICTURE =
  'Kept on this device. On GitHub, paste your screenshot into the issue. Or download the note.';

interface Kept {
  note: LocalNote;
  text: string;
}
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
  handOver = uploadKeptFromPage,
}: {
  send?: (draft: Draft, env: Environment) => Promise<SendResult>;
  capture?: () => Promise<Blob | null>;
  /** On load inside the artifact, notes kept on the device go up to its database. */
  handOver?: () => Promise<number>;
}) {
  const [open, setOpen] = useState<null | { env: Environment; shot: Promise<Blob | null> }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [kept, setKept] = useState<Kept | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: once per page load.
  useEffect(() => {
    void handOver();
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
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!kept) return;
    const t = setTimeout(() => setKept(null), KEPT_TOAST_MS);
    return () => clearTimeout(t);
  }, [kept]);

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
            if (sent.kept) {
              setToast(null);
              const text = sent.kept.pictures.length ? KEPT_WITH_PICTURE : KEPT_MESSAGE;
              setKept({ note: sent.kept, text });
            } else setToast(sent.notice ? `Noted. ${sent.notice}` : 'Noted. Thank you.');
          }}
        />
      )}
      {kept && (
        <div className="fb-toast fb-kept-toast" role="status" data-feedback="">
          <span className="fb-toast-text">{kept.text}</span>
          <FileOnGitHub
            note={kept.note}
            onCopied={(ok) =>
              setKept((k) =>
                k && ok ? { ...k, text: 'Screenshot copied. Paste it into the issue.' } : k,
              )
            }
          />
          <button
            type="button"
            className="ghost small"
            onClick={() =>
              void downloadNotes([kept.note]).then((ok) => {
                if (!ok) setKept((k) => (k ? { ...k, text: 'The download did not start.' } : k));
              })
            }
          >
            Download
          </button>
          <button
            type="button"
            className="ghost small"
            aria-label="Dismiss"
            onClick={() => setKept(null)}
          >
            ✕
          </button>
        </div>
      )}
      {toast && (
        <div className="fb-toast" role="status" data-feedback="">
          {toast}
        </div>
      )}
    </>
  );
}
