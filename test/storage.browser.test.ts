// Saving the design, the modes and the settings in the browser, with Chrome's own storage: the design in its database,
// and the rest in localStorage.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fileMenu } from '../src/app/barMenus.ts';
import { loaded, loadText } from '../src/app/files.svelte.ts';
import { findDesign, removeDesigns, storeDesign } from '../src/app/indexedDb.ts';
import { restore, start, startSaving, storage } from '../src/app/storage.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

const FILE = JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }, { max_offset: 40, grid_position: [0, 1] }], strands: [] });
/** Not the design itself: the number of its record in the database. */
const KEY = 'scadnano2:design';

let stop: (() => void) | undefined;
const blank = () => {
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

/** What closing the page and opening it again does. */
const reopen = async (withDesign = true) => {
  window.dispatchEvent(new Event('pagehide'));
  await settled();
  stop?.();
  blank();
  await restore(withDesign);
  stop = startSaving();
};
const addHelix = (v: number) => app.dispatch({ type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v } });
const savedText = async (): Promise<string | null> => {
  const mark = localStorage.getItem(KEY);
  return mark === null ? null : await findDesign(Number(mark)) ?? null;
};
const savedHelices = async () => (JSON.parse(await savedText() ?? '{"helices":[]}') as { helices: unknown[] }).helices.length;

beforeEach(async () => {
  localStorage.clear();
  await removeDesigns();
  blank();
  stop = startSaving();
  loadText(FILE, 'two.sc');
});
afterEach(async () => {
  stop?.();
  await settled();
  localStorage.clear();
  await removeDesigns();
  storage.problem = undefined;
  blank();
  vi.restoreAllMocks();
});

/** From now on, designs don't fit into the storage. */
const fill = () => {
  const { add } = IDBObjectStore.prototype;
  return vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['add']>) {
    if (this.name === 'designs') throw new DOMException('exceeded the quota', 'QuotaExceededError');
    return add.apply(this, args);
  });
};

/** The stores that each call to `add` went to, until it is stopped. */
const watchAdds = (): string[] => {
  const names: string[] = [], { add } = IDBObjectStore.prototype;
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['add']>) {
    names.push(this.name);
    return add.apply(this, args);
  });
  return names;
};

test('the design comes back with its name and without a history', async () => {
  addHelix(2);
  const text = writeDesign(app.state.design!);
  await reopen();
  expect(writeDesign(app.state.design!)).toBe(text);
  expect(loaded.filename).toBe('two.sc');
  expect(app.state.undoRedo.undo).toEqual([]);
});

test('an edit is saved soon after it, without leaving the page, and several quick ones once', async () => {
  await expect.poll(savedHelices).toBe(2);
  const adds = watchAdds();
  addHelix(2);
  addHelix(3);
  expect(await savedHelices()).toBe(2);
  await expect.poll(savedHelices).toBe(4);
  expect(adds.filter((name) => name === 'designs')).toHaveLength(1);
});

test('a save that the database stops says so, and is not reported as a bug', async () => {
  const rejected: string[] = [];
  const note = (event: PromiseRejectionEvent) => { rejected.push(`${event.reason}`); event.preventDefault(); };
  window.addEventListener('unhandledrejection', note);
  const { add } = IDBObjectStore.prototype;
  const stopping = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['add']>) {
    const request = add.apply(this, args);
    // as a database that is out of room does: the request fails and the transaction is undone
    this.transaction.abort();
    return request;
  });
  try {
    addHelix(2);
    await expect.poll(() => storage.problem).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(rejected).toEqual([]);
  } finally {
    stopping.mockRestore();
    window.removeEventListener('unhandledrejection', note);
  }
});

test('a design larger than localStorage is saved all the same', async () => {
  // localStorage holds about five million letters for a site, the database gigabytes
  const big = JSON.stringify({ ...JSON.parse(FILE),
    strands: [{ color: '#f74308', label: 'x'.repeat(6_000_000), domains: [{ helix: 0, forward: true, start: 0, end: 8 }] }] });
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  loadText(big, 'big.sc');
  await expect.poll(async () => (await savedText())?.length ?? 0, { timeout: 10000 }).toBeGreaterThan(6_000_000);
  // nothing large went into localStorage: there, the design is only the number of its record
  expect(localStorage.getItem(KEY)).toMatch(/^[0-9]+$/);
  expect(setItem.mock.calls.map(([key, value]) => `${key} ${value.length}`).filter((call) => Number(call.split(' ')[1]) > 10_000)).toEqual([]);
  expect(storage.problem).toBeUndefined();
  await reopen();
  expect(app.state.design!.strands[0]!.label).toHaveLength(6_000_000);
}, 20000);

test('a design that an older version saved in localStorage itself comes back', async () => {
  stop?.();
  stop = undefined;
  blank();
  localStorage.setItem(KEY, FILE);
  localStorage.setItem('scadnano2:filename', 'old.sc');
  await restore(true);
  expect([app.state.design!.helices.size, loaded.filename]).toEqual([2, 'old.sc']);
  stop = startSaving();
  addHelix(2);
  // and the next save puts it in the database
  await expect.poll(savedHelices).toBe(3);
  expect(localStorage.getItem(KEY)).toMatch(/^[0-9]+$/);
});

test('only the designs of the last few saves stay in the database', async () => {
  await expect.poll(savedHelices).toBe(2);
  for (const v of [2, 3, 4, 5]) {
    addHelix(v);
    await expect.poll(savedHelices).toBe(v + 1);
  }
  const id = Number(localStorage.getItem(KEY));
  expect(await findDesign(id)).toContain('"helices"');
  expect(await findDesign(id - 3)).toBeUndefined();
});

test('the modes, the settings and the selected helices come back', async () => {
  app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
  app.dispatch({ type: 'toggleSelectMode', mode: 'crossover' });
  app.dispatch({ type: 'selectHelices', helices: [1], how: 'only' });
  Object.assign(settings, { showDna: true, strandNameFontSize: 30, basePairDisplay: 'lines', sliceBarOffset: 7, sideWidthPercent: 25 });
  await expect.poll(() => localStorage.getItem('scadnano2:interface')).toContain('"sideWidthPercent":25');
  await reopen();
  expect([...app.state.editModes]).toEqual(['pencil']);
  expect(new Set(app.state.selectModes)).toEqual(new Set(['crossover', 'scaffold', 'staple']));
  expect([...app.state.selectedHelices]).toEqual([1]);
  expect(settings).toMatchObject({ showDna: true, strandNameFontSize: 30, basePairDisplay: 'lines', sliceBarOffset: 7, sideWidthPercent: 25 });
});

test('settings of another kind than now, from another version, are left out', async () => {
  localStorage.setItem('scadnano2:interface', JSON.stringify({
    settings: { showDna: 'yes', basePairDisplay: 'stars', saveDesign: 'sometimes', old: 1, showSliceBar: true }, editModes: ['select', 'gone'], selectModes: ['strand'],
  }));
  stop?.();
  stop = undefined;
  blank();
  await restore(true);
  expect({ ...settings }).toEqual({ ...DEFAULT_VIEW_SETTINGS, showSliceBar: true });
  expect([...app.state.editModes]).toEqual(['select']);
});

test('without the design, as for a link to an example, the settings still come back', async () => {
  settings.showDna = true;
  await expect.poll(() => localStorage.getItem('scadnano2:interface')).toContain('"showDna":true');
  await reopen(false);
  expect(app.state.design).toBeNull();
  expect(settings.showDna).toBe(true);
});

test('“before exiting” saves when the page is left, and not after an edit', async () => {
  settings.saveDesign = 'onExit';
  window.dispatchEvent(new Event('pagehide'));
  await settled();
  const before = await savedHelices();
  addHelix(2);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await savedHelices()).toBe(before);
  window.dispatchEvent(new Event('pagehide'));
  await settled();
  expect(await savedHelices()).toBe(3);
});

test('“do not save” removes the saved design, and leaving saves nothing', async () => {
  await expect.poll(savedHelices).toBe(2);
  settings.saveDesign = 'never';
  await expect.poll(() => localStorage.getItem(KEY)).toBeNull();
  addHelix(2);
  await reopen();
  expect(app.state.design).toBeNull();
  expect(settings.saveDesign).toBe('never');
});

test('“periodically” saves every so many seconds, whatever is edited between', async () => {
  settings.saveDesignPeriod = 1;
  settings.saveDesign = 'periodic';
  await expect.poll(savedHelices).toBe(2);
  addHelix(2);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await savedHelices()).toBe(2);
  await expect.poll(savedHelices, { timeout: 2000 }).toBe(3);
});

test('when edits no longer fit, the version before them stays, and it says so, also when it comes back', async () => {
  await expect.poll(savedHelices).toBe(2);
  const spy = fill();
  addHelix(2);
  await expect.poll(() => storage.problem).toMatch(/latest edits are not saved.*exceeded the quota/);
  await reopen();
  expect(app.state.design!.helices.size).toBe(2);
  expect(storage.problem).toContain('older version');
  spy.mockRestore();
  addHelix(3);
  await expect.poll(savedHelices).toBe(3);
  expect(storage.problem).toBeUndefined();
  await reopen();
  expect(storage.problem).toBeUndefined();
});

test('another design that does not fit leaves no older one behind, and says so until it fits', async () => {
  await expect.poll(savedHelices).toBe(2);
  const spy = fill();
  loadText(FILE, 'other.sc');
  addHelix(2);
  await expect.poll(() => storage.problem).toMatch(/design is not saved.*exceeded the quota/);
  expect(localStorage.getItem(KEY)).toBeNull();
  spy.mockRestore();
  addHelix(3);
  await expect.poll(savedHelices).toBe(4);
  expect(storage.problem).toBeUndefined();
});

test('reloading a tab brings back its own design, also after another tab saved one or removed it', async () => {
  await expect.poll(savedHelices).toBe(2);
  const other = JSON.stringify({ ...JSON.parse(FILE), helices: [{ max_offset: 40, grid_position: [0, 0] }] });
  for (const change of [async () => localStorage.setItem(KEY, String(await storeDesign(other))), () => localStorage.removeItem(KEY)]) {
    await change();
    // the browser sends it only to the other tabs
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    await reopen();
    expect(app.state.design!.helices.size).toBe(2);
    expect(await savedHelices()).toBe(2);
  }
});

test('an example opened by a link replaces the saved design, and leaves the address, only when it is edited', async () => {
  await expect.poll(savedHelices).toBe(2);
  const url = location.href;
  const withExample = new URL(url);
  withExample.searchParams.set('example', 'empty');
  stop?.();
  stop = undefined;
  blank();
  try {
    history.replaceState(null, '', withExample);
    vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ...JSON.parse(FILE), helices: [{ max_offset: 40, grid_position: [0, 0] }] })));
    stop = await start('empty');
    expect(app.state.design!.helices.size).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 500));
    window.dispatchEvent(new Event('pagehide'));
    await settled();
    expect(await savedHelices()).toBe(2);
    expect(location.search).toContain('example=empty');
    addHelix(2);
    expect(location.search).not.toContain('example');
    await reopen();
    expect(app.state.design!.helices.size).toBe(2);
    expect(loaded.filename).toBe('empty.sc');
  } finally {
    history.replaceState(null, '', url);
  }
});

test('the File menu says when the design is saved, and shows the period only if it matters', () => {
  const options = () => fileMenu().find((item) => item.label.startsWith('Local storage'))!.items!;
  expect(options().filter((item) => item.checked).map((item) => item.label)).toEqual(['Save design in localStorage on every edit']);
  expect(options().some((item) => item.number)).toBe(false);
  void options().find((item) => item.label.endsWith('periodically'))!.run!();
  expect(settings.saveDesign).toBe('periodic');
  expect(options().some((item) => item.number)).toBe(true);
});
