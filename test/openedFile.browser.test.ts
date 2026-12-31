// Saving to the file that the design was opened from, and changes of that file by something else, in the whole app in Chrome.
// The files are real ones, in the storage that Chrome has for each site, where no dialog asks for permission. The file dialogs
// are replaced by functions that choose one of them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { fileMenu } from '../src/app/barMenus.ts';
import { dialogs } from '../src/app/dialog.svelte.ts';
import { digest, removeFiles } from '../src/app/fileHandles.ts';
import { removeDesigns } from '../src/app/indexedDb.ts';
import { chooseFile, hasEdits, isUnsaved, link, loaded, loadText, opened } from '../src/app/files.svelte.ts';
import { lookAtFile, saveFile, saveFileAs } from '../src/app/openedFile.svelte.ts';
import { rope } from '../src/app/rope.svelte.ts';
import { start, storage } from '../src/app/storage.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

/** A design with this many helices, as Python might write it. */
const text = (helices: number) => JSON.stringify({ grid: 'square', helices: Array.from({ length: helices }, (_, v) => ({ max_offset: 40, grid_position: [0, v] })), strands: [] });

let folder: FileSystemDirectoryHandle, target: HTMLDivElement, stop: (() => void) | undefined;
const handleOf = (name: string) => folder.getFileHandle(name, { create: true });
const put = async (name: string, content: string) => {
  const handle = await handleOf(name), stream = await handle.createWritable();
  await stream.write(content);
  await stream.close();
  return handle;
};
const read = async (name: string) => (await (await folder.getFileHandle(name)).getFile()).text();
const helicesIn = async (name: string) => (JSON.parse(await read(name)) as { helices: unknown[] }).helices.length;
const helices = () => app.state.design?.helices.size;
const addHelix = (v = 9) => app.dispatch({ type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v } });
const openPicker = vi.fn(), savePicker = vi.fn();
const open = async (name: string) => {
  openPicker.mockResolvedValueOnce([await handleOf(name)]);
  await chooseFile();
};
const press = (keys: string) => userEvent.keyboard(keys);
const button = (name: string) => page.getByRole('button', { name, exact: true });
const until = (check: () => unknown) => vi.waitFor(check, { timeout: 4000, interval: 30 });
const canceled = () => Promise.reject(new DOMException('The user aborted a request.', 'AbortError'));

/** Makes a method of files wait until `go` is called. */
const hold = (method: 'getFile' | 'createWritable' | 'queryPermission') => {
  let go = () => {};
  const gate = new Promise<void>((resolve) => { go = resolve; }), original = FileSystemFileHandle.prototype[method] as () => Promise<never>;
  vi.spyOn(FileSystemFileHandle.prototype as unknown as Record<string, () => Promise<never>>, method).mockImplementation(async function (this: FileSystemFileHandle) {
    await gate;
    return original.call(this);
  });
  return { go, isReached: () => until(() => expect(FileSystemFileHandle.prototype[method]).toHaveBeenCalled()) };
};

const blank = () => {
  link(null);
  dialogs.open?.answer(undefined);
  rope.corners = [];
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  Object.assign(loaded, { filename: null, error: null });
};
/** Waits for the saving in the browser to settle, the saves that the effects set off as well. */
const settled = async () => {
  for (let round = 0; round < 3; round++) {
    await new Promise((resolve) => setTimeout(resolve));
    await storage.writing;
  }
};

/** What closing the page and opening it again does, with `meanwhile` in between. */
const reopen = async (meanwhile?: () => unknown) => {
  await until(() => expect(opened.file === null || opened.id !== undefined).toBe(true));
  window.dispatchEvent(new Event('pagehide'));
  await settled();
  stop?.();
  blank();
  await meanwhile?.();
  stop = await start();
};

beforeEach(async () => {
  localStorage.clear();
  await Promise.all([removeFiles(), removeDesigns()]);
  const root = await navigator.storage.getDirectory(), name = `designs${Math.random()}`;
  folder = await root.getDirectoryHandle(name, { create: true });
  blank();
  storage.problem = undefined;
  vi.stubGlobal('showOpenFilePicker', openPicker.mockReset());
  vi.stubGlobal('showSaveFilePicker', savePicker.mockReset().mockImplementation(canceled));
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  await put('a.sc', text(2));
  stop = await start();
  target = document.body.appendChild(document.createElement('div'));
  render(App, { target });
});
afterEach(async () => {
  stop?.();
  await userEvent.cleanup();
  target.remove();
  blank();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  for await (const entry of (folder as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) await folder.removeEntry(entry.name);
});

describe('saving', () => {
  test('Ctrl+S writes to the opened file without a dialog', async () => {
    await open('a.sc');
    expect(isUnsaved()).toBe(false);
    addHelix();
    await until(() => expect(document.title).toBe('*a.sc'));
    await press('{Control>}s{/Control}');
    await until(() => expect(document.title).toBe('a.sc'));
    expect(await helicesIn('a.sc')).toBe(3);
    expect(savePicker).not.toHaveBeenCalled();
    // its own save is no change by something else
    await lookAtFile();
    expect([helices(), app.state.undoRedo.undo.length, dialogs.open]).toEqual([3, 1, undefined]);
  });

  test('a design without a file is unsaved, and Ctrl+S asks for one, which later saves go to', async () => {
    loadText(text(1), 'example.sc');
    expect([isUnsaved(), hasEdits()]).toEqual([true, false]);
    await press('{Control>}s{/Control}'); // canceled
    expect([savePicker.mock.lastCall![0].suggestedName, isUnsaved(), opened.file]).toEqual(['example.sc', true, null]);
    expect(alert).not.toHaveBeenCalled();
    savePicker.mockResolvedValueOnce(await handleOf('b.sc'));
    await saveFile();
    expect([loaded.filename, isUnsaved(), await helicesIn('b.sc')]).toEqual(['b.sc', false, 1]);
    addHelix();
    await saveFile();
    expect(await helicesIn('b.sc')).toBe(2);
    expect(savePicker).toHaveBeenCalledTimes(2);
  });

  test('Save As changes the file, and leaves the one before', async () => {
    await open('a.sc');
    addHelix();
    savePicker.mockResolvedValueOnce(await handleOf('c.sc'));
    await press('{Control>}{Shift>}s{/Shift}{/Control}');
    await until(() => expect(loaded.filename).toBe('c.sc'));
    expect([await helicesIn('a.sc'), await helicesIn('c.sc'), isUnsaved()]).toEqual([2, 3, false]);
  });

  test('an edit during a save stays unsaved, and a second Ctrl+S saves it too', async () => {
    await open('a.sc');
    addHelix(8);
    const saving = saveFile();
    addHelix(9);
    void saveFile();
    await saving;
    expect([await helicesIn('a.sc'), isUnsaved()]).toEqual([4, false]);
  });

  test('if writing or the permission fails, it says so, and the design stays unsaved', async () => {
    await open('a.sc');
    addHelix();
    const writing = vi.spyOn(FileSystemFileHandle.prototype, 'createWritable').mockRejectedValueOnce(new Error('disk full'));
    await saveFile();
    expect(vi.mocked(alert).mock.lastCall![0]).toContain('disk full');
    vi.spyOn(FileSystemFileHandle.prototype, 'queryPermission').mockResolvedValueOnce('prompt');
    vi.spyOn(FileSystemFileHandle.prototype, 'requestPermission').mockResolvedValueOnce('denied');
    await saveFile();
    expect(vi.mocked(alert).mock.lastCall![0]).toContain('does not allow');
    expect(writing).toHaveBeenCalledOnce();
    expect([isUnsaved(), await helicesIn('a.sc'), opened.file?.handle.name]).toEqual([true, 2, 'a.sc']);
  });

  test.for([['Overwrite it', 3, 3], ['Load the changed file', 5, 5], ['Cancel', 5, 3]] as const)(
    'if the file has changed unnoticed, it asks first: %s', async ([answer, inFile, shown]) => {
      vi.stubGlobal('FileSystemObserver', undefined);
      await open('a.sc');
      addHelix();
      await put('a.sc', text(5));
      const saving = saveFile();
      await button(answer).click();
      await saving;
      expect([await helicesIn('a.sc'), helices()]).toEqual([inFile, shown]);
      expect(isUnsaved()).toBe(answer === 'Cancel');
    });

  test.for(['queryPermission', 'getFile', 'createWritable'] as const)('another design that arrives during a save (%s) is never written to the file', async (step) => {
    await open('a.sc');
    addHelix();
    const { go, isReached } = hold(step), saving = saveFile();
    await isReached();
    loadText(text(7), 'example.sc');
    go();
    await saving;
    expect(await helicesIn('a.sc')).toBe(step === 'createWritable' ? 3 : 2);
    expect([helices(), loaded.filename, opened.file, isUnsaved()]).toEqual([7, 'example.sc', null, true]);
  });

  test('another design that arrives while the user chooses a file is not taken for the saved one', async () => {
    loadText(text(1), 'one.sc');
    savePicker.mockImplementationOnce(async () => { loadText(text(6), 'example.sc'); return handleOf('d.sc'); });
    await saveFile();
    expect([await helicesIn('d.sc'), helices(), loaded.filename, opened.file, isUnsaved()]).toEqual([1, 6, 'example.sc', null, true]);
  });

  test('Ctrl+S for a design that arrived during a save asks for a file', async () => {
    await open('a.sc');
    addHelix();
    const { go, isReached } = hold('createWritable'), saving = saveFile();
    await isReached();
    loadText(text(6), 'example.sc');
    void saveFile();
    go();
    await saving;
    expect(savePicker).toHaveBeenCalledOnce();
  });

  test('Save As during a save still asks for a file', async () => {
    await open('a.sc');
    addHelix(8);
    const { go, isReached } = hold('createWritable'), saving = saveFile();
    await isReached();
    addHelix(9);
    savePicker.mockResolvedValueOnce(await handleOf('e.sc'));
    void saveFileAs();
    void saveFile();
    go();
    await saving;
    expect([await helicesIn('e.sc'), loaded.filename]).toEqual([4, 'e.sc']);
    expect(await helicesIn('a.sc')).toBe(3);
  });

  test('canceling because the file has changed is not followed by the same question, and the next save asks again', async () => {
    vi.stubGlobal('FileSystemObserver', undefined);
    await open('a.sc');
    addHelix();
    await put('a.sc', text(5));
    for (let i = 0; i < 2; i++) {
      const saving = saveFile();
      await button('Cancel').click();
      await saving;
      await new Promise((resolve) => { setTimeout(resolve, 700); });
      expect(dialogs.open).toBeUndefined();
    }
    app.dispatch({ type: 'undo', times: 1 });
    expect(isUnsaved()).toBe(true);
  });

  test('a deleted file is not made again without asking', async () => {
    await open('a.sc');
    addHelix();
    await folder.removeEntry('a.sc');
    await saveFile();
    expect(savePicker).toHaveBeenCalledOnce();
    expect([opened.file, isUnsaved()]).toEqual([null, true]);
  });

  test('an imported cadnano file is never saved over', async () => {
    const cadnano = JSON.stringify({ name: 'x', vstrands: [{ row: 0, col: 0, num: 0, scaf: [[-1, -1, 0, 1], [0, 0, -1, -1]], stap: [[-1, -1, -1, -1], [-1, -1, -1, -1]], loop: [0, 0], skip: [0, 0], scafLoop: [], stapLoop: [], stap_colors: [] }] });
    await put('origami.json', cadnano);
    await open('origami.json');
    expect([loaded.error, loaded.filename, opened.file]).toEqual([null, 'origami.sc', null]);
    await saveFile();
    expect([savePicker.mock.lastCall![0].suggestedName, await read('origami.json')]).toEqual(['origami.sc', cadnano]);
  });
});

describe('when something else changes the file', () => {
  test('the design is shown soon after, as an edit that can be undone', async () => {
    await open('a.sc');
    const { fits } = loaded;
    await put('a.sc', text(5));
    await until(() => expect(helices()).toBe(5));
    expect([isUnsaved(), loaded.fits, dialogs.open]).toEqual([false, fits, undefined]);
    app.dispatch({ type: 'undo', times: 1 });
    expect([helices(), isUnsaved()]).toEqual([2, true]);
  });

  test('also without the observer, and after the file was deleted and made again', async () => {
    vi.stubGlobal('FileSystemObserver', undefined);
    await open('a.sc');
    await put('a.sc', text(4));
    await until(() => expect(helices()).toBe(4));
    vi.unstubAllGlobals();
    vi.stubGlobal('showOpenFilePicker', openPicker);
    vi.stubGlobal('showSaveFilePicker', savePicker);
    await put('b.sc', text(1));
    await open('b.sc');
    for (const n of [3, 6]) {
      await folder.removeEntry('b.sc');
      await put('b.sc', text(n));
      await until(() => expect(helices()).toBe(n));
      expect(opened.file).not.toBeNull();
    }
  });

  test.for([['Keep my edits', 3, true], ['Load the changed file', 5, false]] as const)('with edits, it asks: %s', async ([answer, shown, unsaved]) => {
    await open('a.sc');
    addHelix();
    await put('a.sc', text(5));
    await button(answer).click();
    await until(() => expect([helices(), isUnsaved()]).toEqual([shown, unsaved]));
    await lookAtFile();
    expect(dialogs.open).toBeUndefined();
    // which was decided already
    await saveFile();
    expect(await helicesIn('a.sc')).toBe(shown);
  });

  test('after keeping the edits, undoing them is not what the file has', async () => {
    await open('a.sc');
    addHelix();
    await put('a.sc', text(5));
    await button('Keep my edits').click();
    await until(() => expect(dialogs.open).toBeUndefined());
    app.dispatch({ type: 'undo', times: 1 });
    expect([helices(), isUnsaved()]).toEqual([2, true]);
    await reopen();
    expect([helices(), isUnsaved()]).toEqual([2, true]);
  });

  test('a file that is no design leaves the design, says so, and is not saved over without asking', async () => {
    await open('a.sc');
    await put('a.sc', '{"helices": [');
    await until(() => expect(target.textContent).toContain('a.sc has changed, but'));
    expect([helices(), loaded.error]).toEqual([2, null]);
    addHelix();
    const saving = saveFile();
    await button('Cancel').click();
    await saving;
    expect(await read('a.sc')).toBe('{"helices": [');
    // and once it is one again, asks, because of the edit
    await put('a.sc', text(6));
    await button('Load the changed file').click();
    await until(() => expect(helices()).toBe(6));
    await until(() => expect(target.textContent).not.toContain('a.sc has changed, but'));
  });

  test('opening the broken file says so, and once it is a design again, it is shown', async () => {
    await open('a.sc');
    await put('a.sc', 'broken');
    await until(() => expect(opened.isBroken).toBe(true));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await open('a.sc');
    expect(loaded.error).toContain('Could not load a.sc');
    await put('a.sc', text(5));
    await until(() => expect([helices(), loaded.error]).toEqual([5, null]));
  });

  test('a file that is no design for a while is loaded without a question once it is one again', async () => {
    await open('a.sc');
    await put('a.sc', '{"helices": [');
    await until(() => expect(opened.problem).toBeDefined());
    await put('a.sc', text(6));
    await until(() => expect([helices(), isUnsaved(), opened.problem]).toEqual([6, false, undefined]));
  });

  test.for([['no design', 'Traceback'], ['empty', '']] as const)('while the file is broken (%s), the design counts as unsaved', async ([, broken]) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    settings.saveDesign = 'never';
    await open('a.sc');
    await put('a.sc', broken);
    await vi.waitFor(() => expect([isUnsaved(), hasEdits()]).toEqual([true, true]), { timeout: 9000 });
    expect(opened.problem).toContain("can't read it now");
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    await put('b.sc', text(1));
    await open('b.sc');
    expect([confirm.mock.calls.length, helices(), dialogs.open]).toEqual([1, 2, undefined]);
    await put('a.sc', text(6));
    await until(() => expect([helices(), isUnsaved(), dialogs.open]).toEqual([6, false, undefined]));
  });

  test('canceling a save while it waits for a rope is not followed by the same question', async () => {
    await open('a.sc');
    addHelix();
    rope.corners = [[0, 0]];
    await put('a.sc', text(5));
    await new Promise((resolve) => { setTimeout(resolve, 700); });
    // two of them, with one question
    const saving = saveFile();
    void saveFile();
    await button('Cancel').click();
    await saving;
    rope.corners = [];
    await new Promise((resolve) => { setTimeout(resolve, 900); });
    expect(dialogs.open).toBeUndefined();
  });

  test('it waits for the end of a dialog', async () => {
    await open('a.sc');
    dialogs.open = { question: { title: 'x', fields: {} }, answer: () => { dialogs.open = undefined; } };
    await put('a.sc', text(5));
    await new Promise((resolve) => { setTimeout(resolve, 900); });
    expect(helices()).toBe(2);
    dialogs.open.answer(undefined);
    await until(() => expect(helices()).toBe(5));
  });

  test('a deleted file is forgotten', async () => {
    await open('a.sc');
    await folder.removeEntry('a.sc');
    await until(() => expect([opened.file, isUnsaved(), hasEdits(), helices()]).toEqual([null, true, true, 2]));
    await until(() => expect(target.textContent).toContain('a.sc was deleted, moved or renamed'));
  });
});

describe('opening the page again', () => {
  test('nothing changed: the design keeps its file', async () => {
    await open('a.sc');
    await reopen();
    expect([helices(), loaded.filename, isUnsaved(), opened.file?.handle.name, dialogs.open]).toEqual([2, 'a.sc', false, 'a.sc', undefined]);
    addHelix();
    await saveFile();
    expect(await helicesIn('a.sc')).toBe(3);
  });

  test('only the design has edits: they are kept, and so is the file', async () => {
    await open('a.sc');
    addHelix();
    await reopen();
    await lookAtFile();
    expect([helices(), isUnsaved(), opened.file?.handle.name, dialogs.open]).toEqual([3, true, 'a.sc', undefined]);
  });

  test('only the file has changed: it is loaded', async () => {
    await open('a.sc');
    await reopen(() => put('a.sc', text(5)));
    expect([helices(), isUnsaved(), app.state.undoRedo.undo.length, dialogs.open]).toEqual([5, false, 0, undefined]);
    // and is there the next time too
    await reopen();
    expect([helices(), isUnsaved()]).toEqual([5, false]);
  });

  test('both have changed: it asks', async () => {
    await open('a.sc');
    addHelix();
    await reopen(() => put('a.sc', text(5)));
    expect([helices(), isUnsaved()]).toEqual([3, true]);
    await button('Load the changed file').click();
    await until(() => expect([helices(), isUnsaved()]).toEqual([5, false]));
  });

  test('the file is gone: it says so, and keeps the design', async () => {
    await open('a.sc');
    await reopen(() => folder.removeEntry('a.sc'));
    await until(() => expect(document.querySelector('dialog')!.textContent).toContain('a.sc could not be found'));
    await button('OK').click();
    expect([helices(), isUnsaved(), hasEdits(), opened.file]).toEqual([2, true, true, null]);
  });

  test('the file is gone, and the browser keeps no designs: it says so', async () => {
    settings.saveDesign = 'never';
    await open('a.sc');
    await reopen(() => folder.removeEntry('a.sc'));
    expect([helices(), loaded.error]).toEqual([undefined, expect.stringContaining('a.sc could not be found')]);
  });

  test('another tab saved the same design to another file: this one keeps its own', async () => {
    await open('a.sc');
    await until(() => expect(localStorage.getItem('scadnano2:file')).toBe(`${opened.id!}`));
    localStorage.setItem('scadnano2:filename', 'b.sc');
    localStorage.setItem('scadnano2:file', '1');
    // which the browser tells only the other tabs
    window.dispatchEvent(new StorageEvent('storage', { key: 'scadnano2:file' }));
    await reopen();
    expect([loaded.filename, opened.file?.handle.name]).toEqual(['a.sc', 'a.sc']);
  });

  test('an example opened by a link leaves the address once it is saved', async () => {
    const { href } = location;
    history.replaceState(null, '', '?example=empty');
    loadText(text(1), 'empty.sc');
    savePicker.mockResolvedValueOnce(await handleOf('d.sc'));
    await saveFile();
    await until(() => expect(location.search).not.toContain('example'));
    history.replaceState(null, '', href);
  });

  test('the file is broken now: the design from before is shown', async () => {
    await open('a.sc');
    await reopen(() => put('a.sc', 'nothing'));
    expect([helices(), loaded.error]).toEqual([2, null]);
    await until(() => expect(opened.problem).toContain("can't read it now"));
  });

  test('without permission, a button asks for it, and what changed is loaded', async () => {
    await open('a.sc');
    const reading = vi.spyOn(FileSystemFileHandle.prototype, 'getFile');
    await reopen(async () => {
      await put('a.sc', text(5));
      reading.mockRejectedValue(new DOMException('not allowed', 'NotAllowedError'));
    });
    expect(helices()).toBe(2);
    await until(() => expect(opened.isLocked).toBe(true));
    vi.spyOn(FileSystemFileHandle.prototype, 'requestPermission').mockImplementation(() => { reading.mockRestore(); return Promise.resolve('granted'); });
    await button('Reconnect to a.sc').click();
    await until(() => expect([helices(), opened.isLocked]).toEqual([5, false]));
  });

  test('a design too large for the browser comes back from its file', async () => {
    await open('a.sc');
    const { add } = IDBObjectStore.prototype;
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['add']>) {
      if (this.name === 'designs') throw new DOMException('exceeded the quota', 'QuotaExceededError');
      return add.apply(this, args);
    });
    addHelix();
    await saveFile();
    await until(() => expect([opened.id !== undefined, storage.problem]).toEqual([true, undefined]));
    await reopen();
    await lookAtFile();
    expect([helices(), isUnsaved(), opened.file?.handle.name, dialogs.open]).toEqual([3, false, 'a.sc', undefined]);
  });

  test('if the browser keeps no designs, an unchanged file is loaded after reconnecting', async () => {
    settings.saveDesign = 'never';
    await open('a.sc');
    const reading = vi.spyOn(FileSystemFileHandle.prototype, 'getFile');
    await reopen(() => { reading.mockRejectedValue(new DOMException('not allowed', 'NotAllowedError')); });
    await until(() => expect(opened.isLocked).toBe(true));
    vi.spyOn(FileSystemFileHandle.prototype, 'requestPermission').mockImplementation(() => { reading.mockRestore(); return Promise.resolve('granted'); });
    await button('Reconnect to a.sc').click();
    await until(() => expect([helices(), isUnsaved(), opened.isLocked]).toEqual([2, false, false]));
  });

  test('if the browser keeps no designs, a tab still comes back with its own file', async () => {
    settings.saveDesign = 'never';
    await put('b.sc', text(4));
    await open('b.sc');
    await until(() => expect(opened.id).toBeDefined());
    const other = `${opened.id!}`;
    await open('a.sc');
    await until(() => expect(localStorage.getItem('scadnano2:file')).toBe(`${opened.id!}`));
    localStorage.setItem('scadnano2:file', other); // as another tab does
    await reopen();
    expect([helices(), loaded.filename]).toEqual([2, 'a.sc']);
  });

  test('if the browser keeps no designs, the file is loaded', async () => {
    settings.saveDesign = 'never';
    await open('a.sc');
    await until(() => expect(localStorage.getItem('scadnano2:file')).not.toBeNull());
    await reopen();
    expect(localStorage.getItem('scadnano2:design')).toBeNull();
    expect([helices(), loaded.filename, opened.file?.handle.name]).toEqual([2, 'a.sc', 'a.sc']);
  });
});

describe('the option', () => {
  const option = () => fileMenu().find(({ label }) => label === 'Save to the opened file')!;
  const isWarning = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

  test('off: saving downloads, which clears the *, and the file is left alone', async () => {
    await open('a.sc');
    void option().run!();
    expect([option().checked, opened.file, isUnsaved()]).toEqual([false, null, false]);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    addHelix();
    await saveFile();
    expect([click.mock.calls.length, isUnsaved(), await helicesIn('a.sc')]).toEqual([1, false, 2]);
  });

  test('turned off during a save, it leaves the file alone afterwards', async () => {
    await open('a.sc');
    addHelix();
    const { go, isReached } = hold('createWritable'), saving = saveFile();
    await isReached();
    void option().run!();
    go();
    await saving;
    expect([opened.file, isUnsaved(), await helicesIn('a.sc')]).toEqual([null, false, 3]);
  });

  test('edits made while an example is on its way are asked about', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await open('a.sc');
    vi.stubGlobal('fetch', () => { addHelix(); return Promise.resolve(new Response(text(7))); });
    await fileMenu()[0]!.items![0]!.run!();
    expect([confirm.mock.calls.length, helices()]).toEqual([1, 3]);
  });

  test('a browser without the API: it stays off, and says why', () => {
    vi.stubGlobal('showOpenFilePicker', undefined);
    expect(option().checked).toBe(false);
    void option().run!();
    expect(vi.mocked(alert).mock.lastCall![0]).toContain('Chrome');
    expect(option().checked).toBe(false);
  });

  test('replacing a design asks if there are edits, but not for an example without any', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    loadText(text(1), 'example.sc');
    expect(isWarning()).toBe(false);
    await open('a.sc');
    expect([confirm.mock.calls.length, helices()]).toEqual([0, 2]);
    addHelix();
    await put('b.sc', text(1));
    await open('b.sc');
    expect([confirm.mock.calls.length, helices(), opened.file?.handle.name]).toEqual([1, 3, 'a.sc']);
  });
});

test('digests differ', () => {
  const all = Array.from({ length: 20000 }, (_, i) => digest(`{"max_offset": ${i}}`));
  expect(new Set(all).size).toBe(all.length);
});
