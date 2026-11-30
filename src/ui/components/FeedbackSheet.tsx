import { type ClipboardEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { Environment, ImageRef } from '../feedback/capture.ts';
import { MAX_IMAGES, shrinkImage } from '../feedback/images.ts';
import type { Draft, SendResult } from '../feedback/sink.ts';

interface Picked {
  key: number;
  blob: Blob;
  url: string;
  source: Exclude<ImageRef['source'], 'screen'>;
}

function objectUrl(blob: Blob): string {
  try {
    return URL.createObjectURL(blob);
  } catch {
    return '';
  }
}

function revoke(url: string) {
  try {
    if (url) URL.revokeObjectURL(url);
  } catch {}
}

/**
 * The note itself: words, an optional snapshot of the screen as it was, and up to three pasted or
 * attached pictures. Sits over the game and never touches its state.
 */
export function FeedbackSheet({
  env,
  screenshot,
  onSend,
  onClose,
}: {
  env: Environment;
  /** The snapshot taken as the sheet opened; resolves null when it could not be taken. */
  screenshot: Promise<Blob | null>;
  onSend: (draft: Draft, env: Environment) => Promise<SendResult>;
  onClose: (sent: SendResult | null) => void;
}) {
  const [text, setText] = useState('');
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null | 'pending'>('pending');
  const [useShot, setUseShot] = useState(true);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const nextKey = useRef(0);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    textRef.current?.focus();
  }, []);

  useEffect(() => {
    let live = true;
    let url = '';
    void screenshot.then((blob) => {
      if (!live) return;
      if (!blob) return setShot(null);
      url = objectUrl(blob);
      setShot({ blob, url });
    });
    return () => {
      live = false;
      revoke(url);
    };
  }, [screenshot]);

  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  useEffect(
    () => () => {
      for (const p of pickedRef.current) revoke(p.url);
    },
    [],
  );

  const addImages = async (blobs: Blob[], source: Picked['source']) => {
    const room = MAX_IMAGES - pickedRef.current.length;
    if (room <= 0) {
      setMessage(`At most ${MAX_IMAGES} pictures.`);
      return;
    }
    const chosen = blobs.filter((b) => b.type.startsWith('image/')).slice(0, room);
    const shrunk = await Promise.all(chosen.map(shrinkImage));
    setPicked((p) =>
      [
        ...p,
        ...shrunk.map((blob) => ({ key: nextKey.current++, blob, url: objectUrl(blob), source })),
      ].slice(0, MAX_IMAGES),
    );
  };

  const remove = (key: number) => {
    setPicked((p) => {
      const gone = p.find((x) => x.key === key);
      if (gone) revoke(gone.url);
      return p.filter((x) => x.key !== key);
    });
  };

  const shotBlob = useShot && shot && shot !== 'pending' ? shot.blob : null;
  const canSend = !sending && (text.trim().length > 0 || shotBlob !== null || picked.length > 0);

  const submit = async () => {
    if (!canSend) return;
    setSending(true);
    setMessage(null);
    const images: Draft['images'] = [
      ...(shotBlob ? [{ blob: shotBlob, source: 'screen' as const }] : []),
      ...picked.map((p) => ({ blob: p.blob, source: p.source })),
    ];
    const result = await onSend({ text, images }, env);
    setSending(false);
    if (result.ok) onClose(result);
    else setMessage(result.message);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // Keys typed here are the note's, never the game's.
    e.stopPropagation();
    if (e.key === 'Escape') onClose(null);
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submit();
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.items]
      .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
      .map((i) => i.getAsFile())
      .filter((f): f is File => f !== null);
    if (files.length) {
      e.preventDefault();
      void addImages(files, 'pasted');
    }
  };

  return (
    <div className="fb-backdrop" data-feedback="">
      <button
        type="button"
        className="fb-dismiss"
        aria-label="Dismiss"
        tabIndex={-1}
        onClick={() => onClose(null)}
      />
      <div
        className="fb-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Leave a note"
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      >
        <h2>Leave a note</h2>
        <textarea
          ref={textRef}
          aria-label="Your note"
          placeholder="What happened, what felt wrong, what you wanted. Paste a picture if you have one."
          value={text}
          rows={5}
          onChange={(e) => setText(e.target.value)}
        />
        <label className="fb-capture">
          <input type="checkbox" checked={useShot} onChange={(e) => setUseShot(e.target.checked)} />
          Capture this screen
        </label>
        <div className="fb-thumbs">
          {useShot &&
            (shot === 'pending' ? (
              <span className="fb-thumb fb-pending muted small">Capturing…</span>
            ) : shot ? (
              <span className="fb-thumb">
                <img src={shot.url} alt="Snapshot of the screen" />
              </span>
            ) : (
              <span className="fb-thumb fb-pending muted small">No snapshot</span>
            ))}
          {picked.map((p) => (
            <span className="fb-thumb" key={p.key}>
              <img
                src={p.url}
                alt={p.source === 'pasted' ? 'Pasted picture' : 'Attached picture'}
              />
              <button
                type="button"
                className="fb-remove"
                aria-label="Remove picture"
                onClick={() => remove(p.key)}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Attach pictures"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            void addImages(files, 'attached');
          }}
        />
        {message && (
          <p className="fb-message" role="alert">
            {message}
          </p>
        )}
        <div className="fb-actions">
          <button
            type="button"
            className="ghost small"
            disabled={picked.length >= MAX_IMAGES}
            onClick={() => fileRef.current?.click()}
          >
            Attach picture
          </button>
          <span className="fb-spacer" />
          <button type="button" className="ghost" onClick={() => onClose(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={!canSend}
            onClick={() => void submit()}
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}
