// The embedded oxView in the whole app in Chrome, with a page of our own in place of oxView.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { contextMenu } from '../src/app/contextMenu.svelte.ts';
import { fitViews, loadText } from '../src/app/files.svelte.ts';
import { focusInOxview, oxview } from '../src/app/oxview.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

/** One helix, filled by one strand, so that the strand crosses the middle of the main view. */
const file = (length = 40) => JSON.stringify({
  grid: 'square', helices: [{ max_offset: length, grid_position: [0, 0] }],
  strands: [
    { color: '#0066cc', domains: [{ helix: 0, forward: false, start: 0, end: 10, deletions: [2] }], sequence: 'T'.repeat(9) },
    { color: '#0066cc', domains: [{ helix: 0, forward: true, start: 0, end: length, deletions: [2] }], sequence: 'A'.repeat(length - 1) },
  ],
});

interface FakeOxview {
  readonly shown: readonly number[][];
  readonly systems: readonly unknown[];
  readonly log: string[];
  readonly camera: { readonly position: { readonly x: number }; readonly up: { readonly y: number } };
}
const { url } = oxview;
let target: HTMLDivElement;
const frames = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve)); };
const frame = () => document.querySelector('iframe')!;
/** What the page in the frame has at its top level. */
const inside = <K extends keyof FakeOxview>(name: K) => (frame().contentWindow as unknown as { eval(code: string): FakeOxview[K] }).eval(name);
const shown = () => { try { return inside('shown').map((lengths) => [...lengths]); } catch { return undefined; } };
const add = (start: number) => app.dispatch({ type: 'addStrand', helix: 0, forward: false, start, end: start + 5 });

beforeEach(async () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS, { showDna: false, showHelixCircles: false, displayMajorTickOffsets: false });
  oxview.url = new URL('/test/fakeOxview.html', location.href).href;
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
  loadText(file(), 'one.sc');
  render(App, { target });
  await frames();
});
afterEach(async () => {
  contextMenu.open = undefined;
  await userEvent.cleanup();
  target.remove();
  oxview.url = url;
  vi.restoreAllMocks();
});

test('is not loaded until the View menu shows it, which warns about unknown DNA', async () => {
  const alerts = vi.spyOn(window, 'alert').mockImplementation(() => {});
  const toggle = async () => {
    await page.getByRole('menuitem', { name: 'View', exact: true }).click();
    await page.getByRole('menuitemcheckbox', { name: /Show oxView/ }).click();
    // the menu stays open like for the other checkboxes
    await userEvent.keyboard('{Escape}');
    await expect.poll(() => document.querySelector('.menu')).toBeNull();
  };
  expect(frame()).toBeNull();
  await toggle();
  await expect.poll(shown).toEqual([[9, 39]]);
  expect(alerts).not.toHaveBeenCalled();
  await toggle();
  await expect.poll(frame).toBeNull();
  expect(oxview.frame).toBeUndefined();

  add(20);
  await toggle();
  expect(alerts.mock.calls).toEqual([[expect.stringContaining('Unassigned DNA if oxView open')]]);
  await toggle();
  settings.warnAboutUnknownDnaInOxview = false;
  await toggle();
  expect(alerts).toHaveBeenCalledTimes(1);
});

test('says so while there is no internet connection, and then loads', async () => {
  const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  settings.showOxview = true;
  await expect.element(page.getByText(/only be shown with an internet connection/)).toBeVisible();
  expect(frame()).toBeNull();
  onLine.mockReturnValue(true);
  window.dispatchEvent(new Event('online'));
  await expect.poll(shown).toEqual([[9, 39]]);
  // it stays when the connection is gone
  onLine.mockReturnValue(false);
  window.dispatchEvent(new Event('offline'));
  await frames();
  expect(shown()).toEqual([[9, 39]]);
});

test('shows the design again after edits, once for several quickly after each other', async () => {
  settings.showOxview = true;
  await expect.poll(shown).toEqual([[9, 39]]);
  add(20);
  add(30);
  await expect.poll(shown).toEqual([[9, 39], [9, 39, 5, 5]]);
  app.dispatch({ type: 'undo', times: 1 });
  await expect.poll(shown).toEqual([[9, 39], [9, 39, 5, 5], [9, 39, 5]]);
  // in place of the old one
  expect(inside('systems')).toHaveLength(1);
});

test('fits a new design, and keeps the camera at edits', async () => {
  settings.showOxview = true;
  await expect.poll(shown).toHaveLength(1);
  const { position, up } = inside('camera'), first = position.x;
  expect(up.y).toBe(-1);
  expect(first).toBeGreaterThan(5);
  add(20);
  await expect.poll(shown).toHaveLength(2);
  expect(inside('log').filter((line) => line === 'render')).toHaveLength(1);
  loadText(file(400), 'long.sc');
  await expect.poll(shown).toHaveLength(3);
  expect(position.x).toBeGreaterThan(3 * first);
  fitViews();
  await expect.poll(() => inside('log').filter((line) => line === 'render')).toHaveLength(3);
});

test('shows the design again when oxView is loaded again', async () => {
  settings.showOxview = true;
  await expect.poll(shown).toEqual([[9, 39]]);
  add(20);
  await expect.poll(shown).toHaveLength(2);
  frame().contentWindow!.location.reload();
  await expect.poll(shown).toEqual([[9, 39, 5]]);
});

test('moves to a base from the menu of a strand', async () => {
  const canvas = document.querySelector<HTMLCanvasElement>('.main canvas')!;
  const openMenu = async () => {
    const { width, height } = canvas.getBoundingClientRect();
    await userEvent.click(canvas, { button: 'right', position: { x: Math.round(width / 2), y: Math.round(height / 2 - width / 82) } });
  };
  const item = page.getByRole('menuitem', { name: 'focus in oxView' });
  await openMenu();
  await expect.element(page.getByRole('menuitem', { name: 'add modification…' })).toBeVisible();
  expect(item.elements()).toHaveLength(0);
  await userEvent.keyboard('{Escape}');

  settings.showOxview = true;
  await expect.poll(shown).toHaveLength(1);
  fitViews();
  await expect.poll(shown).toHaveLength(2);
  await openMenu();
  await item.click();
  const found = () => inside('log').filter((line) => line !== 'render');
  await expect.poll(found).toHaveLength(2);
  // in the second strand
  expect(Number(found()[0]!.slice(5))).toBeGreaterThan(20);

  const [first, second] = app.state.design!.strands;
  inside('log').length = 0;
  focusInOxview(app.state.design!, first!, 0);
  await expect.poll(found).toEqual(['find 0', 'select 0']);
  // after the 9 bases of the first strand
  focusInOxview(app.state.design!, second!, 4);
  await expect.poll(() => found().slice(2)).toEqual(['find 13', 'select 13']);
});

test('an empty design is seen from farther away than a small one', async () => {
  settings.showOxview = true;
  await expect.poll(shown).toHaveLength(1);
  loadText(JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }], strands: [] }), 'empty.sc');
  await expect.poll(shown).toHaveLength(2);
  expect(inside('camera').position.x).toBe(100);
});

test('a click in oxView closes an open menu', async () => {
  settings.showOxview = true;
  await expect.poll(shown).toHaveLength(1);
  await page.getByRole('menuitem', { name: 'File', exact: true }).click();
  await expect.poll(() => document.querySelector('.menu')).not.toBeNull();
  await userEvent.click(frame().parentElement!, { force: true });
  await expect.poll(() => document.querySelector('.menu')).toBeNull();
  expect(getComputedStyle(frame()).pointerEvents).toBe('auto');
});

test('clicking in the main view takes the keyboard back', async () => {
  settings.showOxview = true;
  await expect.poll(shown).toHaveLength(1);
  frame().focus();
  expect(document.activeElement).toBe(frame());
  await userEvent.click(document.querySelector('.main canvas')!, { position: { x: 5, y: 5 } });
  expect(document.activeElement).not.toBe(frame());
});

test('dragging the separator changes the width, also over oxView', async () => {
  settings.showOxview = true;
  await expect.poll(shown).toHaveLength(1);
  const separators = document.querySelectorAll('.panes > .separator, .design > .separator');
  expect(separators).toHaveLength(2);
  const { left: panes, width } = document.querySelector('.panes')!.getBoundingClientRect();
  await userEvent.dragAndDrop(separators[1]!, frame(), { targetPosition: { x: 100, y: 100 } });
  const left = frame().getBoundingClientRect().left;
  expect(settings.oxviewWidthPercent).toBeLessThan(35);
  expect(100 * (panes + width - left) / width).toBeCloseTo(settings.oxviewWidthPercent, 0);
  // the other separator keeps to its own part
  expect(settings.sideWidthPercent).toBe(10);
});
