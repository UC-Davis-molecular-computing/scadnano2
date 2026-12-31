// Saving the design to a file, and what shows that it is not saved, in the whole app in Chrome. The download is caught, so
// that no file is written.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { exportCadnano, isUnsaved, loadText } from '../src/app/files.svelte.ts';
import { restore, startSaving, storage } from '../src/app/storage.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

const FILE = JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }], strands: [] });

let target: HTMLDivElement, downloads: { name: string; text: Promise<string> }[];
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const addHelix = (v: number) => app.dispatch({ type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v } });
/** Whether the browser would ask before the page is left. */
const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

beforeEach(async () => {
  localStorage.clear();
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  downloads = [];
  const blobs = new Map<string, Blob>(), { createObjectURL } = URL;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const url = createObjectURL(blob);
    blobs.set(url, blob as Blob);
    return url;
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, text: blobs.get(this.href)!.text() });
  });
  target = document.body.appendChild(document.createElement('div'));
  loadText(FILE, 'one.sc');
  render(App, { target });
  await frame();
});
afterEach(async () => {
  await userEvent.cleanup();
  target.remove();
  vi.restoreAllMocks();
  localStorage.clear();
});

test('Ctrl+S saves the design under its name, and the title and the warning say whether it is saved', async () => {
  expect(document.title).toBe('one.sc');
  expect(warns()).toBe(false);
  addHelix(1);
  await frame();
  expect(document.title).toBe('*one.sc');
  expect(warns()).toBe(true);
  await userEvent.keyboard('{Control>}s{/Control}');
  expect(downloads.map(({ name }) => name)).toEqual(['one.sc']);
  expect(readDesign(await downloads[0]!.text).helices.size).toBe(2);
  await frame();
  expect(document.title).toBe('one.sc');
  expect(warns()).toBe(false);
});

test('undoing back to what is saved counts as saved, and undoing past it does not', () => {
  addHelix(1);
  app.dispatch({ type: 'undo', times: 1 });
  expect(isUnsaved()).toBe(false);
  app.dispatch({ type: 'redo', times: 1 });
  expect(isUnsaved()).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
  expect(isUnsaved()).toBe(false);
  app.dispatch({ type: 'undo', times: 1 });
  expect(isUnsaved()).toBe(true);
  expect(warns()).toBe(true);
});

test('it warns about edits from before the page was opened if the browser no longer keeps them', async () => {
  localStorage.setItem('scadnano2:design', FILE);
  localStorage.setItem('scadnano2:unsaved', 'yes');
  restore(true);
  expect(warns()).toBe(false);
  settings.saveDesign = 'never';
  expect(warns()).toBe(true);
});

test('an older version, because the last edits did not fit in the browser, is not shown as saved', async () => {
  localStorage.setItem('scadnano2:design', FILE);
  localStorage.setItem('scadnano2:filename', 'one.sc');
  localStorage.setItem('scadnano2:outdated', 'yes');
  restore(true);
  await frame();
  expect(document.title).toBe('*one.sc');
});

test('resetting everything asks only once', () => {
  addHelix(1);
  storage.isReset = true;
  expect(warns()).toBe(false);
  storage.isReset = false;
});

test('Ctrl+S works on a Cyrillic keyboard, and not while the key repeats', () => {
  const press = (repeat: boolean) => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ы', code: 'KeyS', ctrlKey: true, repeat, cancelable: true }));
  expect(press(false)).toBe(false);
  expect(press(true)).toBe(false);
  expect(downloads).toHaveLength(1);
});

test('the warning can be turned off', () => {
  addHelix(1);
  settings.warnOnExitIfUnsaved = false;
  expect(warns()).toBe(false);
});

test('a design that the browser kept is still not saved, but leaves without a warning until it is edited', async () => {
  const reopen = async () => {
    window.dispatchEvent(new Event('pagehide'));
    app.state = INITIAL_STATE;
    restore(true);
    await frame();
  };
  const stop = startSaving();
  try {
    addHelix(1);
    await reopen();
    expect(document.title).toBe('*one.sc');
    expect(warns()).toBe(false);
    addHelix(2);
    expect(warns()).toBe(true);
    // saving it to a file is remembered too, though the design itself is already kept
    await expect.poll(() => JSON.parse(localStorage.getItem('scadnano2:design')!).helices.length).toBe(3);
    expect(localStorage.getItem('scadnano2:unsaved')).toBe('yes');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    await reopen();
    expect(app.state.design!.helices.size).toBe(3);
    expect(document.title).toBe('one.sc');
  } finally {
    stop();
  }
});

test('loading a design can clear the selection of helices', () => {
  app.dispatch({ type: 'selectHelices', helices: [0], how: 'only' });
  loadText(FILE, 'two.sc');
  expect(app.state.selectedHelices.size).toBe(1);
  settings.clearHelixSelectionWhenLoading = true;
  loadText(FILE, 'three.sc');
  expect(app.state.selectedHelices.size).toBe(0);
});

test('a cadnano file is recognized, and saved as a .sc file', async () => {
  const row = <T>(value: T) => Array.from({ length: 32 }, () => value), none = [-1, -1, -1, -1];
  const helix = { num: 3, row: 1, col: 0, scaf: row(none), stap: row(none), loop: row(0), skip: row(0), stap_colors: [] };
  loadText(JSON.stringify({ name: 'bundle', vstrands: [helix] }), 'my.bundle.json');
  await frame();
  expect([...app.state.design!.helices.keys()]).toEqual([3]);
  expect(document.title).toBe('my.bundle.sc');
  // the one shown stays if the next can't be read
  loadText('{"format": "3.0", "name": "x", "parts": [{"vh_list": []}]}', 'new.json');
  await frame();
  expect(document.querySelector('.message')!.textContent).toContain('format of cadnano 2.5');
  loadText('{"vstrands": 3}', 'bad.json');
  await frame();
  expect(document.querySelector('.message')!.textContent).toContain('Could not load bad.json');
  expect([...app.state.design!.helices.keys()]).toEqual([3]);
});

test('exporting to cadnano downloads a .json file, and does not count as saving', async () => {
  addHelix(1);
  exportCadnano(true);
  expect(downloads.map(({ name }) => name)).toEqual(['one.json']);
  expect(JSON.parse(await downloads[0]!.text)).toMatchObject({ name: 'one.json', vstrands: [{ num: 0 }, { num: 1 }] });
  expect(isUnsaved()).toBe(true);
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  loadText(FILE.replace('square', 'hex'), 'hex.sc');
  exportCadnano(false);
  expect(alert.mock.lastCall![0]).toContain('square or honeycomb grid');
  expect(downloads).toHaveLength(1);
});
