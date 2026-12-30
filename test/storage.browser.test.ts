// Saving the design, the modes and the settings in the browser, with Chrome's own localStorage.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fileMenu } from '../src/app/barMenus.ts';
import { loaded, loadText } from '../src/app/files.svelte.ts';
import { restore, start, startSaving, storage } from '../src/app/storage.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

const FILE = JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }, { max_offset: 40, grid_position: [0, 1] }], strands: [] });
const KEY = 'scadnano2:design';

let stop: (() => void) | undefined;
const blank = () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  Object.assign(loaded, { filename: null, error: null });
};
/** What closing the page and opening it again does. */
const reopen = (withDesign = true) => {
  window.dispatchEvent(new Event('pagehide'));
  stop?.();
  blank();
  restore(withDesign);
  stop = startSaving();
};
const addHelix = (v: number) => app.dispatch({ type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v } });
const savedHelices = () => (JSON.parse(localStorage.getItem(KEY) ?? '{"helices":[]}') as { helices: unknown[] }).helices.length;

beforeEach(() => {
  localStorage.clear();
  blank();
  stop = startSaving();
  loadText(FILE, 'two.sc');
});
afterEach(() => {
  stop?.();
  localStorage.clear();
  storage.problem = undefined;
  blank();
  vi.restoreAllMocks();
});

/** From now on, designs don't fit into the storage. */
const fill = () => {
  const { setItem } = Storage.prototype;
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key === KEY) throw new DOMException('exceeded the quota', 'QuotaExceededError');
    setItem.call(this, key, value);
  });
};

test('the design comes back with its name and without a history', () => {
  addHelix(2);
  const text = writeDesign(app.state.design!);
  reopen();
  expect(writeDesign(app.state.design!)).toBe(text);
  expect(loaded.filename).toBe('two.sc');
  expect(app.state.undoRedo.undo).toEqual([]);
});

test('an edit is saved soon after it, without leaving the page, and several quick ones once', async () => {
  await expect.poll(savedHelices).toBe(2);
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  addHelix(2);
  addHelix(3);
  expect(savedHelices()).toBe(2);
  await expect.poll(savedHelices).toBe(4);
  expect(setItem.mock.calls.filter(([key]) => key === KEY)).toHaveLength(1);
});

test('the modes, the settings and the selected helices come back', async () => {
  app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
  app.dispatch({ type: 'toggleSelectMode', mode: 'crossover' });
  app.dispatch({ type: 'selectHelices', helices: [1], how: 'only' });
  Object.assign(settings, { showDna: true, strandNameFontSize: 30, basePairDisplay: 'lines', sliceBarOffset: 7, sideWidthPercent: 25 });
  await expect.poll(() => localStorage.getItem('scadnano2:interface')).toContain('"sideWidthPercent":25');
  reopen();
  expect([...app.state.editModes]).toEqual(['pencil']);
  expect(new Set(app.state.selectModes)).toEqual(new Set(['crossover', 'scaffold', 'staple']));
  expect([...app.state.selectedHelices]).toEqual([1]);
  expect(settings).toMatchObject({ showDna: true, strandNameFontSize: 30, basePairDisplay: 'lines', sliceBarOffset: 7, sideWidthPercent: 25 });
});

test('settings of another kind than now, from another version, are left out', () => {
  localStorage.setItem('scadnano2:interface', JSON.stringify({
    settings: { showDna: 'yes', basePairDisplay: 'stars', saveDesign: 'sometimes', old: 1, showSliceBar: true }, editModes: ['select', 'gone'], selectModes: ['strand'],
  }));
  stop?.();
  stop = undefined;
  blank();
  restore(true);
  expect({ ...settings }).toEqual({ ...DEFAULT_VIEW_SETTINGS, showSliceBar: true });
  expect([...app.state.editModes]).toEqual(['select']);
});

test('without the design, as for a link to an example, the settings still come back', async () => {
  settings.showDna = true;
  await expect.poll(() => localStorage.getItem('scadnano2:interface')).toContain('"showDna":true');
  reopen(false);
  expect(app.state.design).toBeNull();
  expect(settings.showDna).toBe(true);
});

test('“before exiting” saves when the page is left, and not after an edit', async () => {
  settings.saveDesign = 'onExit';
  window.dispatchEvent(new Event('pagehide'));
  const before = savedHelices();
  addHelix(2);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(savedHelices()).toBe(before);
  window.dispatchEvent(new Event('pagehide'));
  expect(savedHelices()).toBe(3);
});

test('“do not save” removes the saved design, and leaving saves nothing', async () => {
  await expect.poll(savedHelices).toBe(2);
  settings.saveDesign = 'never';
  await expect.poll(() => localStorage.getItem(KEY)).toBeNull();
  addHelix(2);
  reopen();
  expect(app.state.design).toBeNull();
  expect(settings.saveDesign).toBe('never');
});

test('“periodically” saves every so many seconds, whatever is edited between', async () => {
  settings.saveDesignPeriod = 1;
  settings.saveDesign = 'periodic';
  await expect.poll(savedHelices).toBe(2);
  addHelix(2);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(savedHelices()).toBe(2);
  await expect.poll(savedHelices, { timeout: 2000 }).toBe(3);
});

test('when edits no longer fit, the version before them stays, and it says so, also when it comes back', async () => {
  await expect.poll(savedHelices).toBe(2);
  const spy = fill();
  addHelix(2);
  await expect.poll(() => storage.problem).toMatch(/latest edits are not saved.*exceeded the quota/);
  reopen();
  expect(app.state.design!.helices.size).toBe(2);
  expect(storage.problem).toContain('older version');
  spy.mockRestore();
  addHelix(3);
  await expect.poll(savedHelices).toBe(3);
  expect(storage.problem).toBeUndefined();
  reopen();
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
  for (const change of [() => localStorage.setItem(KEY, other), () => localStorage.removeItem(KEY)]) {
    change();
    // the browser sends it only to the other tabs
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    reopen();
    expect(app.state.design!.helices.size).toBe(2);
    expect(savedHelices()).toBe(2);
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
    expect(savedHelices()).toBe(2);
    expect(location.search).toContain('example=empty');
    addHelix(2);
    expect(location.search).not.toContain('example');
    reopen();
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
