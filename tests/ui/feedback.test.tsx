// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../../src/engine/index.ts';
import { FeedbackButton } from '../../src/ui/components/FeedbackButton.tsx';
import { Title } from '../../src/ui/components/Screens.tsx';
import {
  buildRecord,
  describeScreen,
  type Environment,
  RECENT_LOG,
  recordId,
} from '../../src/ui/feedback/capture.ts';
import { clearErrors, ERROR_CAP, recentErrors, recordError } from '../../src/ui/feedback/errors.ts';
import { fitWithin } from '../../src/ui/feedback/images.ts';
import {
  type Backend,
  listNotes,
  type StoredNote,
  setBackend,
} from '../../src/ui/feedback/localStore.ts';
import { exportJson, githubUrl, URL_CAP } from '../../src/ui/feedback/share.ts';
import {
  DOC_BUDGET,
  migrateLocalNotes,
  NO_DB_MESSAGE,
  type SendResult,
  send,
} from '../../src/ui/feedback/sink.ts';
import type { Assets, Db } from '../../src/ui/runtime.ts';

const SAVE_KEY = 'macrocosm.save.v3';

const env: Environment = {
  now: new Date('2026-11-30T12:00:00.000Z'),
  build: 'abc1234 2026-11-30T11:59Z',
  userAgent: 'test-agent',
  viewport: { width: 375, height: 667 },
  surface: 'artifact',
  screen: 'screen: council',
};

function savedGame(logLength = 40) {
  const s = newGame(4242);
  s.turn = 5;
  s.log = Array.from({ length: logLength }, (_, i) => ({
    turn: 0,
    kind: 'report' as const,
    text: `entry ${i}`,
  }));
  return s;
}

function fakeDb() {
  const writes: { path: string; data: Record<string, unknown> }[] = [];
  const db: Db = {
    doc: (path) => ({
      set: async (data) => {
        writes.push({ path, data });
      },
    }),
  };
  return { db, writes };
}

function fakeAssets() {
  const uploads: Blob[] = [];
  const assets: Assets = {
    upload: async (blob) => {
      uploads.push(blob);
      return { id: `a${uploads.length}`, url: `/_blob/a${uploads.length}` };
    },
  };
  return { assets, uploads };
}

function memoryBackend(): Backend & { map: Map<string, StoredNote> } {
  const map = new Map<string, StoredNote>();
  return {
    map,
    put: async (n) => void map.set(n.id, n),
    all: async () => [...map.values()],
    remove: async (id) => void map.delete(id),
  };
}

beforeEach(() => setBackend(memoryBackend()));

describe('feedback record', () => {
  it('carries the words, the moment, the build and the game', () => {
    const game = savedGame();
    const raw = JSON.stringify(game);
    const r = buildRecord({
      text: '  too wordy  ',
      env,
      rawSave: raw,
      errors: [],
      talks: {},
      images: [],
    });
    expect(r.text).toBe('too wordy');
    expect(r.createdAt).toBe('2026-11-30T12:00:00.000Z');
    expect(r.localTime).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d GMT[+-]\d\d:\d\d$/);
    expect(r.build).toBe(env.build);
    expect(r).toMatchObject({
      userAgent: 'test-agent',
      viewport: { width: 375, height: 667 },
      surface: 'artifact',
      screen: 'screen: council',
      seed: 4242,
      turn: 5,
      season: 'Summer of year 2',
      status: 'playing',
      save: raw,
      images: [],
      triaged: false,
    });
    expect(r.recentLog).toHaveLength(RECENT_LOG);
    expect((r.recentLog.at(-1) as { text: string }).text).toBe('entry 39');
    expect(recordId(r)).toBe('2026-11-30T12:00:00.000Z-4242');
  });

  it('works with no game in progress', () => {
    const r = buildRecord({
      text: 'title looks off',
      env,
      rawSave: null,
      errors: [],
      talks: {},
      images: [],
    });
    expect(r).toMatchObject({ seed: null, turn: null, season: null, status: null, save: null });
    expect(recordId(r)).toBe('2026-11-30T12:00:00.000Z-noseed');
  });
});

describe('error ring buffer', () => {
  beforeEach(clearErrors);
  it(`keeps the last ${ERROR_CAP}`, () => {
    for (let i = 0; i < ERROR_CAP + 20; i++) recordError('console.error', [`boom ${i}`]);
    const errs = recentErrors();
    expect(errs).toHaveLength(ERROR_CAP);
    expect(errs[0]?.message).toBe('boom 20');
    expect(errs.at(-1)?.message).toBe(`boom ${ERROR_CAP + 19}`);
  });
  it('keeps the stack of an Error and survives odd values', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    recordError('error', [new Error('bad'), cyclic, undefined]);
    const [e] = recentErrors();
    expect(e?.message).toContain('Error: bad');
    expect(e?.stack).toBeTruthy();
  });
});

describe('screen description', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });
  it('names the screen, selected tabs and open dialogs, never the note sheet', () => {
    document.body.innerHTML = `
      <div class="shell"><div role="tab" aria-selected="true">Council</div>
        <div role="dialog" aria-labelledby="h">x</div><h2 id="h">Summer, year 2</h2></div>
      <div data-feedback><div role="dialog" aria-label="Leave a note"></div></div>`;
    expect(describeScreen(document)).toBe('screen: council · tabs: Council · open: Summer, year 2');
  });
  it('reads the title screen heading', () => {
    document.body.innerHTML = '<div class="title"><h1>Macrocosm</h1></div>';
    expect(describeScreen(document)).toBe('screen: Macrocosm');
  });
});

describe('images', () => {
  it('fits within 1600 on the longest side without upscaling', () => {
    expect(fitWithin(3200, 1800)).toMatchObject({ width: 1600, height: 900 });
    expect(fitWithin(1200, 3000)).toMatchObject({ width: 640, height: 1600 });
    expect(fitWithin(800, 600)).toMatchObject({ width: 800, height: 600, scale: 1 });
  });
});

describe('sending', () => {
  beforeEach(() => localStorage.clear());

  it('uploads pictures and writes feedback/{isoTime}-{seed}', async () => {
    const { db, writes } = fakeDb();
    const { assets, uploads } = fakeAssets();
    const raw = JSON.stringify(savedGame());
    localStorage.setItem(
      'macrocosm.talk.4242.council',
      JSON.stringify([{ kind: 'you', text: 'hi' }]),
    );
    const res = await send(
      {
        text: 'look',
        images: [{ blob: new Blob(['x'], { type: 'image/webp' }), source: 'screen' }],
      },
      { db, assets, env, rawSave: raw, storage: localStorage },
    );
    expect(res).toEqual({ ok: true, id: '2026-11-30T12:00:00.000Z-4242' });
    expect(uploads).toHaveLength(1);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.path).toBe('feedback/2026-11-30T12:00:00.000Z-4242');
    expect(writes[0]?.data).toMatchObject({
      text: 'look',
      images: [{ id: 'a1', url: '/_blob/a1', source: 'screen' }],
      talks: { council: [{ kind: 'you', text: 'hi' }] },
      triaged: false,
    });
  });

  it('saves without pictures and says so when there is no asset store', async () => {
    const { db, writes } = fakeDb();
    const res = await send(
      { text: '', images: [{ blob: new Blob(['x'], { type: 'image/png' }), source: 'pasted' }] },
      { db, assets: null, env, rawSave: null },
    );
    expect(res.ok).toBe(true);
    expect(res.ok && res.notice).toMatch(/without pictures/);
    expect(writes[0]?.data.images).toEqual([]);
  });

  it('keeps the note on the device without a database', async () => {
    const res = await send(
      { text: 'x', images: [] },
      { db: null, assets: null, env, rawSave: null },
    );
    expect(res.ok).toBe(true);
    expect(await listNotes()).toHaveLength(1);
  });

  it('moves a large save to an asset, keeping the document small', async () => {
    const { db, writes } = fakeDb();
    const { assets, uploads } = fakeAssets();
    // Quotes double when escaped, so a save under the budget in characters can be over it in bytes.
    const raw = JSON.stringify({ ...savedGame(), pad: '"é'.repeat(DOC_BUDGET / 3) });
    await send({ text: 'big', images: [] }, { db, assets, env, rawSave: raw });
    expect(uploads[0]?.type).toBe('application/json');
    expect(writes[0]?.data).toMatchObject({ save: null, saveAsset: { id: 'a1' } });
    const size = new TextEncoder().encode(JSON.stringify(writes[0]?.data)).length;
    expect(size).toBeLessThanOrEqual(DOC_BUDGET);
  });

  it('trims context when even without the save the note is too big', async () => {
    const { db, writes } = fakeDb();
    for (let i = 0; i < 50; i++) recordError('console.error', ['x'.repeat(2000)], 'y'.repeat(2000));
    const huge = Array.from({ length: 60 }, () => ({ kind: 'you', text: 'z'.repeat(4000) }));
    localStorage.setItem('macrocosm.talk.4242.council', JSON.stringify(huge));
    const raw = JSON.stringify(savedGame());
    const res = await send(
      { text: 'w'.repeat(300_000), images: [] },
      { db, assets: null, env, rawSave: raw, storage: localStorage },
    );
    expect(res.ok).toBe(true);
    expect(writes[0]?.data).toMatchObject({ save: null, saveOmitted: true, talks: {} });
    const size = new TextEncoder().encode(JSON.stringify(writes[0]?.data)).length;
    expect(size).toBeLessThanOrEqual(DOC_BUDGET);
    clearErrors();
  });

  it('does not upload pictures twice when a write is retried', async () => {
    const { assets, uploads } = fakeAssets();
    let fail = true;
    const db: Db = {
      doc: () => ({
        set: async () => {
          if (fail) throw { code: 'unavailable' };
        },
      }),
    };
    const draft = {
      text: 'x',
      images: [{ blob: new Blob(['i'], { type: 'image/png' }), source: 'pasted' as const }],
    };
    const deps = { db, assets, env, rawSave: null };
    expect((await send(draft, deps)).ok).toBe(false);
    fail = false;
    expect((await send(draft, deps)).ok).toBe(true);
    expect(uploads).toHaveLength(1);
  });
});

describe('note button and sheet', () => {
  afterEach(cleanup);
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(SAVE_KEY, JSON.stringify(savedGame()));
  });

  function setup(result: SendResult = { ok: true, id: 'x' }) {
    const sendSpy = vi.fn(async () => result);
    const capture = vi.fn(async () => new Blob(['shot'], { type: 'image/jpeg' }));
    render(<FeedbackButton send={sendSpy} capture={capture} />);
    return { sendSpy, capture };
  }

  it('opens from the button, sends words and the snapshot, then thanks you', async () => {
    const { sendSpy, capture } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Note' }));
    expect(capture).toHaveBeenCalledOnce();
    const box = screen.getByRole('textbox', { name: 'Your note' });
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: 'the fire is too bright' } });
    await screen.findByAltText('Snapshot of the screen');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send' })));
    expect(sendSpy).toHaveBeenCalledOnce();
    const [draft] = sendSpy.mock.calls[0] as unknown as [
      { text: string; images: { source: string }[] },
    ];
    expect(draft.text).toBe('the fire is too bright');
    expect(draft.images.map((i) => i.source)).toEqual(['screen']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Noted. Thank you.');
  });

  it('opens with backtick, but not while typing in a field', () => {
    setup();
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: '`' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document.body, { key: '`' });
    expect(screen.getByRole('dialog', { name: 'Leave a note' })).toBeTruthy();
    input.remove();
  });

  it('sends a pasted picture alone, without the snapshot', async () => {
    const { sendSpy } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Note' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Capture this screen' }));
    const file = new File(['img'], 'p.png', { type: 'image/png' });
    fireEvent.paste(screen.getByRole('dialog'), {
      clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
    });
    await screen.findByAltText('Pasted picture');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send' })));
    const [draft] = sendSpy.mock.calls[0] as unknown as [
      { text: string; images: { source: string }[] },
    ];
    expect(draft.text).toBe('');
    expect(draft.images.map((i) => i.source)).toEqual(['pasted']);
  });

  it('caps pictures at three and lets one be removed', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Note' }));
    const input = screen.getByLabelText('Attach pictures') as HTMLInputElement;
    const files = Array.from(
      { length: 5 },
      (_, i) => new File([`${i}`], `${i}.png`, { type: 'image/png' }),
    );
    fireEvent.change(input, { target: { files } });
    await waitFor(() => expect(screen.getAllByAltText('Attached picture')).toHaveLength(3));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove picture' })[0] as HTMLElement);
    expect(screen.getAllByAltText('Attached picture')).toHaveLength(2);
  });

  it('keeps the words when the note cannot be saved', async () => {
    setup({ ok: false, reason: 'no-db', message: NO_DB_MESSAGE });
    fireEvent.click(screen.getByRole('button', { name: 'Note' }));
    const box = screen.getByRole('textbox', { name: 'Your note' });
    fireEvent.change(box, { target: { value: 'keep me' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send' })));
    expect(screen.getByRole('alert').textContent).toBe(NO_DB_MESSAGE);
    expect((box as HTMLTextAreaElement).value).toBe('keep me');
  });

  it('closes on Escape without touching the save', () => {
    const before = localStorage.getItem(SAVE_KEY);
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Note' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Your note' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem(SAVE_KEY)).toBe(before);
  });
});

describe('notes kept on the device', () => {
  const png = () => new Blob(['pixels'], { type: 'image/png' });
  async function keep(text: string, withImage = true) {
    const res = await send(
      { text, images: withImage ? [{ blob: png(), source: 'screen' }] : [] },
      { db: null, assets: null, env, rawSave: JSON.stringify(savedGame(3)) },
    );
    if (!res.ok || !res.local) throw new Error('not kept');
    return res.local;
  }

  it('shows the count on the title screen once a note is kept', async () => {
    const { unmount } = render(<Title onStart={() => {}} />);
    expect(screen.queryByText(/Notes kept on this device/)).toBeNull();
    unmount();
    await keep('first');
    render(<Title onStart={() => {}} />);
    await waitFor(() => screen.getByText('Notes kept on this device (1)'));
    fireEvent.click(screen.getByText('Notes kept on this device (1)'));
    expect(screen.getByRole('button', { name: 'Download all' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'File on GitHub' })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete' })));
    await waitFor(() => expect(screen.queryByText(/Notes kept on this device/)).toBeNull());
    expect(await listNotes()).toHaveLength(0);
  });

  it('keeps the words and says so when the device will not store', async () => {
    setBackend({
      put: async () => {
        throw new Error('full');
      },
      all: async () => [],
      remove: async () => {},
    });
    const res = await send(
      { text: 'x', images: [] },
      { db: null, assets: null, env, rawSave: null },
    );
    expect(res.ok).toBe(false);
    expect(!res.ok && res.message).toMatch(/Your words stay in the box/);
  });

  it('builds a prefilled issue url under the cap', async () => {
    const note = await keep('short note');
    const url = new URL(githubUrl(note));
    expect(url.origin + url.pathname).toBe('https://github.com/mkny13/macrocosm/issues/new');
    expect(url.searchParams.get('template')).toBe('playtest-feedback.yml');
    expect(url.searchParams.get('what')).toContain('short note');
    expect(url.searchParams.get('what')).toContain('turn: 5');
    expect(url.searchParams.get('seed')).toContain('seed 4242');
    const huge = await keep('é&#?'.repeat(5000), false);
    const long = githubUrl(huge);
    expect(long.length).toBeLessThanOrEqual(URL_CAP);
    expect(new URL(long).searchParams.get('what')).toContain('…');
  });

  it('exports valid JSON with pictures as data urls', async () => {
    const note = await keep('with picture');
    const parsed = JSON.parse(await exportJson([note]));
    expect(parsed.text).toBe('with picture');
    expect(parsed.images[0].dataUrl).toMatch(/^data:image\/png;base64,/);
    const many = JSON.parse(await exportJson([note, note]));
    expect(many).toHaveLength(2);
  });

  it('uploads unsent notes to the db once and marks them sent', async () => {
    await keep('migrate me');
    const { db, writes } = fakeDb();
    const { assets, uploads } = fakeAssets();
    expect(await migrateLocalNotes(db, assets)).toBe(1);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.data).toMatchObject({
      text: 'migrate me',
      images: [{ id: 'a1', source: 'screen' }],
    });
    expect(uploads).toHaveLength(1);
    expect(await migrateLocalNotes(db, assets)).toBe(0);
    expect(writes).toHaveLength(1);
    expect((await listNotes())[0]?.sent).toBe(true);
  });
});
