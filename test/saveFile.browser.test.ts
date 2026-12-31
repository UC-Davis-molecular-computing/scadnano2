// Saving the design as a download, and what shows that it is not saved, in the whole app in Chrome. The download is caught, so
// that no file is written.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { exportOxdna } from '../src/app/exportOxdna.ts';
import { copyImage, exportSvg } from '../src/app/exportSvg.ts';
import { askExportDna } from '../src/app/exportDna.ts';
import { exportCadnano, isUnsaved, loadText } from '../src/app/files.svelte.ts';
import { findDesign } from '../src/app/indexedDb.ts';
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
/** Waits for the saving in the browser to settle, the saves that the effects set off as well. */
const settled = async () => {
  for (let round = 0; round < 3; round++) {
    await new Promise((resolve) => setTimeout(resolve));
    await storage.writing;
  }
};

/** Whether the browser would ask before the page is left. */
const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

beforeEach(async () => {
  localStorage.clear();
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS, { saveToOpenedFile: false });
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
    await settled();
    // as on a page that is opened again: nothing watches the design while there is none
    stop();
    app.state = INITIAL_STATE;
    await restore(true);
    stop = startSaving();
    await frame();
  };
  const savedHelices = async () => {
    const text = await findDesign(Number(localStorage.getItem('scadnano2:design')));
    return (JSON.parse(text!) as { helices: unknown[] }).helices.length;
  };
  let stop = startSaving();
  try {
    addHelix(1);
    await reopen();
    expect(document.title).toBe('*one.sc');
    expect(warns()).toBe(false);
    addHelix(2);
    expect(warns()).toBe(true);
    // saving it to a file is remembered too, though the design itself is already kept
    await expect.poll(savedHelices).toBe(3);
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

test('the dialog for DNA sequences exports the chosen strands in the chosen format', async () => {
  const strand = (offset: number, more: object) => ({ sequence: 'ACGT', domains: [{ helix: 0, forward: true, start: offset, end: offset + 4 }], ...more });
  loadText(JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }],
    strands: [strand(20, { name: 'late' }), strand(0, { name: 'early' }), strand(30, { is_scaffold: true })] }), 'dna.sc');
  const box = (label: string) => page.getByLabelText(label, { exact: true });
  // the text of these labels has the options too
  const list = (label: string) => page.getByText(label, { exact: true }).element().closest('label')!.querySelector('select')!;
  const ok = () => page.getByRole('button', { name: 'OK' }).click();
  void askExportDna();
  await expect.element(box('column-major well order (uncheck for row-major order)')).toBeDisabled();
  expect(list('strand part to sort by').disabled).toBe(true);
  await box('sort strands').click();
  await box('delimiter between IDT fields').fill(';');
  await ok();
  await expect.poll(() => downloads.length).toBe(1);
  expect([downloads[0]!.name, await downloads[0]!.text]).toEqual(['sequences.txt', 'early;ACGT;25nm;STD\nlate;ACGT;25nm;STD']);

  // it remembers what was chosen, and no strand is selected
  void askExportDna();
  await expect.element(box('sort strands')).toBeChecked();
  await box('include only selected strands').click();
  await expect.element(box('exclude selected strands')).toBeDisabled();
  await ok();
  await expect.element(page.getByRole('alert')).toHaveTextContent('There are no such strands to export.');
  await box('include only selected strands').click();
  await userEvent.selectOptions(list('export format'), 'IDT 96-well plate(s) (.xlsx)');
  await ok();
  await expect.poll(() => downloads.length).toBe(2);
  expect(downloads[1]!.name).toBe('sequences.xlsx');
  expect((await downloads[1]!.text).startsWith('PK')).toBe(true);
});

test('exporting plates says that the plates and wells assigned to strands are not used', async () => {
  const strand = (offset: number, more: object) => ({ sequence: 'ACGT', domains: [{ helix: 0, forward: true, start: offset, end: offset + 4 }], ...more });
  const vendor_fields = { scale: '25nm', purification: 'STD', plate: 'mine', well: 'C7' };
  loadText(JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }], strands: [strand(0, { vendor_fields }), strand(10, {})] }), 'dna.sc');
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  const list = () => page.getByText('export format', { exact: true }).element().closest('label')!.querySelector('select')!;
  for (const [format, alerts] of [['CSV (.csv)', 0], ['IDT 96-well plate(s) (.xlsx)', 1]] as const) {
    const before = downloads.length;
    void askExportDna();
    await expect.element(page.getByRole('button', { name: 'OK' })).toBeVisible();
    await userEvent.selectOptions(list(), format);
    await page.getByRole('button', { name: 'OK' }).click();
    await expect.poll(() => downloads.length).toBe(before + 1);
    expect(alert).toHaveBeenCalledTimes(alerts);
  }
  expect(alert.mock.lastCall![0]).toContain('assigned to 1 strand are not used');
});

test('exporting plates can use the plates and wells assigned to the strands', async () => {
  const ASSIGNED = 'use the plates and wells assigned to the strands';
  const strand = (offset: number, more: object) => ({ sequence: 'ACGT', domains: [{ helix: 0, forward: true, start: offset, end: offset + 4 }], ...more });
  const vendor_fields = { scale: '25nm', purification: 'STD', plate: 'mine', well: 'C7' };
  loadText(JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }],
    strands: [strand(0, { name: 'a', vendor_fields }), strand(10, { is_scaffold: true })] }), 'dna.sc');
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  const box = (label: string) => page.getByLabelText(label, { exact: true });
  const list = () => page.getByText('export format', { exact: true }).element().closest('label')!.querySelector('select')!;
  const ok = () => page.getByRole('button', { name: 'OK' }).click();
  void askExportDna();
  await expect.element(page.getByRole('button', { name: 'OK' })).toBeVisible();
  await userEvent.selectOptions(list(), 'CSV (.csv)');
  await expect.element(box(ASSIGNED)).toBeDisabled();
  await userEvent.selectOptions(list(), 'IDT 96-well plate(s) (.xlsx)');
  if (!(box(ASSIGNED).element() as HTMLInputElement).checked) await box(ASSIGNED).click();
  await expect.element(box('column-major well order (uncheck for row-major order)')).toBeDisabled();
  const before = downloads.length;
  await ok();
  await expect.poll(() => downloads.length).toBe(before + 1);
  expect(downloads.at(-1)!.name).toBe('sequences.xlsx');
  expect(alert).not.toHaveBeenCalled();
  // the scaffold has none
  void askExportDna();
  await expect.element(page.getByRole('button', { name: 'OK' })).toBeVisible();
  await box('include scaffold').click();
  await ok();
  await expect.poll(() => page.getByRole('alert').element().textContent).toContain('1 strand has no plate and well assigned: SCAF0[10]0[13].');
});

test('exporting to oxDNA and oxView, of all or only the selected strands', async () => {
  const strand = (offset: number, sequence?: string) => ({ sequence, domains: [{ helix: 0, forward: true, start: offset, end: offset + 4 }] });
  loadText(JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }],
    strands: [strand(0, 'ACGT'), strand(10), strand(20, 'AC?T')] }), 'three.strands.sc');
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  exportOxdna('oxDNA');
  expect(downloads.map(({ name }) => name)).toEqual(['three.strands.dat', 'three.strands.top']);
  expect(await downloads[1]!.text).toMatch(/^12 3\n1 A 1 -1\n/);
  expect(alert.mock.lastCall![0]).toContain('sequences assigned: ST0[10]0[13], ST0[20]0[23]. These');

  settings.exportOnlySelectedStrands = true;
  exportOxdna('oxView');
  expect(alert.mock.lastCall![0]).toContain('No strands are selected');
  expect(downloads).toHaveLength(2);
  alert.mockClear();
  app.dispatch({ type: 'select', parts: [{ kind: 'strand', helix: 0, forward: true, offset: 0 }], how: 'only' });
  exportOxdna('oxView');
  expect(alert).not.toHaveBeenCalled(); // this one has all its DNA
  expect(downloads[2]!.name).toBe('three.strands.oxview');
  expect(JSON.parse(await downloads[2]!.text).systems[0].strands).toHaveLength(1);

  settings.exportOnlySelectedStrands = settings.warnAboutUnknownDnaOnExport = false;
  exportOxdna('oxView');
  expect(alert).not.toHaveBeenCalled();
  settings.warnAboutUnknownDnaOnExport = true;
});

test('exporting the views and the selected strands to SVG', async () => {
  const strand = (offset: number, forward: boolean) => ({ sequence: 'ACGT', domains: [{ helix: 0, forward, start: offset, end: offset + 4 }] });
  loadText(JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }],
    strands: [strand(0, true), strand(0, false), strand(10, true), strand(20, true)] }), 'four.sc');
  Object.assign(settings, { showDna: true, basePairDisplay: 'lines', showBasePairsWithMismatches: true });
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  /** How many elements there are in a layer of the file downloaded last. */
  const inLast = async (selector: string) => {
    const file = new DOMParser().parseFromString(await downloads.at(-1)!.text, 'image/svg+xml');
    expect(file.querySelector('parsererror')).toBeNull();
    return file.querySelectorAll(selector).length;
  };
  exportSvg('side');
  exportSvg('main');
  expect(downloads.map(({ name }) => name)).toEqual(['four_side.svg', 'four_main.svg']);
  expect(await inLast('#domains line')).toBe(4);
  expect(await inLast('#helixIdxs text')).toBe(1);
  expect(await inLast('#dna text')).toBe(4);
  expect(await inLast('#basePairLines line')).toBe(4);

  exportSvg('selected');
  expect(alert.mock.lastCall![0]).toContain('No strands are selected');
  const write = vi.spyOn(navigator.clipboard, 'write').mockResolvedValue();
  copyImage();
  expect(write).not.toHaveBeenCalled();
  expect(downloads).toHaveLength(2);

  app.dispatch({ type: 'select', parts: [0, 10].map((offset) => ({ kind: 'strand', helix: 0, forward: true, offset })), how: 'only' });
  exportSvg('selected');
  expect(downloads.at(-1)!.name).toBe('four_selected.svg');
  expect([await inLast('#domains line'), await inLast('#helixLines *'), await inLast('#basePairLines *')]).toEqual([2, 0, 0]);
  expect(await inLast('[stroke="#ff69b4"]')).toBe(0); // not in the pink of the selection
  expect([await inLast('#ends5p *'), await inLast('#ends3p *')]).toEqual([2, 2]);
  Object.assign(settings, { exportBasePairsIfOtherStrandNotSelected: true, exportSvgEnds5p: false, exportSvgTextSeparately: true });
  exportSvg('selected');
  expect([await inLast('#basePairLines *'), await inLast('#ends5p *'), await inLast('#ends3p *'), await inLast('#dna text')]).toEqual([4, 0, 2, 8]);

  await userEvent.keyboard('{Control>}i{/Control}');
  const png = await write.mock.lastCall![0]![0]!.getType('image/png'), image = await createImageBitmap(png);
  // twice the size of the SVG file, up to the ends that this one has too
  expect(image.width).toBeGreaterThan(2 * 14 * 10);
  expect(alert).toHaveBeenCalledOnce();
});
