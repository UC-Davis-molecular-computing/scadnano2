// What hovering shows in the whole app in Chrome, and the menus of the menu bar, with real pointer input and keys.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { editMenu, fileMenu, viewMenu } from '../src/app/barMenus.ts';
import { contextMenu, type MenuItem } from '../src/app/contextMenu.svelte.ts';
import { dialogs } from '../src/app/dialog.svelte.ts';
import { loaded, loadText } from '../src/app/files.svelte.ts';
import { hovering } from '../src/app/hover.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

/** One helix, filled by one strand, so that the strand crosses the middle of the main view. */
const FILE = JSON.stringify({
  grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }],
  strands: [{ color: '#0066cc', domains: [{ helix: 0, forward: true, start: 0, end: 40 }] }],
});

let target: HTMLDivElement;
let canvas: HTMLCanvasElement;
const frames = async (n = 2) => { for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve)); };

beforeEach(async () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS, { showHelixCircles: false, displayMajorTickOffsets: false });
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
  loadText(FILE, 'one.sc');
  render(App, { target });
  await frames(4);
  canvas = document.querySelector<HTMLCanvasElement>('.main canvas')!;
});
afterEach(async () => {
  await userEvent.keyboard('{Escape}');
  dialogs.open?.answer(undefined);
  contextMenu.open = undefined;
  await userEvent.cleanup();
  loaded.error = null;
  target.remove();
});

/** Where the strand is: the forward row, a little above the middle of the helix, which is in the middle of the canvas. */
function onStrand() {
  const { width, height } = canvas.getBoundingClientRect();
  const base = width / 41; // about: the helix nearly fills the width
  return { x: Math.round(width / 2), y: Math.round(height / 2 - base / 2) };
}
const hoverStrand = () => userEvent.hover(canvas, { position: onStrand() });
const EMPTY = { x: 5, y: 5 };
const shown = () => ({ part: hovering.part?.kind, cursor: canvas.style.cursor, title: canvas.title.split('\n')[0] });

test('over a strand there is an arrow, a tooltip and the glow of what a click would select, and over nothing the hand', async () => {
  await hoverStrand();
  expect(shown()).toEqual({ part: 'strand', cursor: 'default', title: 'forward domain:' });
  expect(canvas.title).toContain("5' end=(helix=0, offset=0)\n    3' end=(helix=0, offset=39)");
  await userEvent.hover(canvas, { position: EMPTY });
  expect(shown()).toEqual({ part: undefined, cursor: 'grab', title: '' });
});

test('nothing glows in other edit modes, or once the design or the select modes change', async () => {
  await hoverStrand();
  app.dispatch({ type: 'toggleSelectMode', mode: 'domain' });
  expect(hovering.part).toBeUndefined();
  await userEvent.hover(canvas, { position: EMPTY });
  await hoverStrand();
  expect(shown().part).toBe('domain');
  await userEvent.keyboard('{Delete}');
  await userEvent.keyboard('n');
  await userEvent.hover(canvas, { position: EMPTY });
  await hoverStrand();
  // the arrow and the tooltip stay
  expect(shown()).toEqual({ part: undefined, cursor: 'default', title: 'forward domain:' });
});

test('the slice bar has the move cursor', async () => {
  settings.showSliceBar = true;
  settings.sliceBarOffset = 20;
  const { x, y } = onStrand(), base = canvas.getBoundingClientRect().width / 41;
  await userEvent.hover(canvas, { position: { x: Math.round(x + base / 2), y } });
  expect(canvas.style.cursor).toBe('move');
  // a click there would not select the strand under it
  expect(hovering.part).toBeUndefined();
});

test('the cursor and tooltip follow changes under a pointer that rests', async () => {
  await hoverStrand();
  await userEvent.keyboard('{Control>}a{/Control}{Delete}');
  await expect.poll(() => canvas.title).toBe('');
  // still on the helix
  expect(canvas.style.cursor).toBe('default');
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(shown).toEqual({ part: 'strand', cursor: 'default', title: 'forward domain:' });
});

test('with the pencil in the side view, there is an arrow and the grid position only in the circle that a click would add', async () => {
  const side = document.querySelector<HTMLCanvasElement>('.side canvas')!, { width, height } = side.getBoundingClientRect();
  await userEvent.keyboard('p');
  // the circle of helix 0 fills the width; the next grid position is below it
  await userEvent.hover(side, { position: { x: width / 2, y: height / 2 + 1.1 * width } });
  expect([side.style.cursor, side.title]).toEqual(['default', '0, 1']);
  await userEvent.hover(side, { position: { x: 1, y: height / 2 + 0.7 * width } });
  expect([side.style.cursor, side.title]).toEqual(['grab', '']);
});

test('a helix in the side view has an arrow and its position and roll as tooltip', async () => {
  const side = document.querySelector<HTMLCanvasElement>('.side canvas')!;
  await userEvent.hover(side);
  expect(side.style.cursor).toBe('default');
  expect(side.title).toBe('helix 0\nposition:  0, 0\nroll:      0.0');
  settings.showSliceBar = true;
  await userEvent.hover(side, { position: { x: 1, y: 1 } });
  expect([side.style.cursor, side.title]).toEqual(['grab', '']);
  await userEvent.hover(side);
  expect(side.title).toContain('backbone angles at current slice bar offset = 0:\n  forward: 0.0\n  reverse: 150.0');
});

test('every item of the menus has a tooltip, except examples, the history and submenus', () => {
  Object.assign(settings, { showStrandNames: true, showStrandLabels: true, showDomainNames: true, displayMajorTickWidths: true, basePairDisplay: 'lines', showDna: true });
  const without = (items: readonly MenuItem[]): string[] => items.flatMap((item) => item.items
    ? (item.title ? [] : without(item.items)) : item.title ? [] : [item.label]);
  expect(without([...fileMenu(), ...editMenu(), ...viewMenu()])).toEqual([]);
});

// on a Mac, also in Safari on an iPad, the text of a box is selected with Cmd+A
const selectAll = /Mac|iPhone|iPad/.test(navigator.platform) ? '{Meta>}a{/Meta}' : '{Control>}a{/Control}';
const barMenu = (name: string) => userEvent.click(page.getByRole('menuitem', { name, exact: true }));
const submenu = (name: string) => userEvent.hover(page.getByRole('menuitem', { name: `${name} ▸`, exact: true }));

test('a font size shows once its text does, and can be typed without the menu taking the keys', async () => {
  await barMenu('View');
  await submenu('Strand/domain names/labels');
  const size = page.getByRole('spinbutton', { name: 'strand name font size' });
  await expect.element(page.getByRole('menuitemcheckbox', { name: 'Show strand names' })).toBeVisible();
  expect(size.query()).toBeNull();
  await userEvent.click(page.getByRole('menuitemcheckbox', { name: 'Show strand names' }));
  await expect.element(size).toHaveValue(16);
  await expect.element(size).toHaveAccessibleName('strand name font size');
  await userEvent.click(size);
  await userEvent.keyboard(`${selectAll}24`);
  expect(settings.strandNameFontSize).toBe(24);
  await userEvent.keyboard('{ArrowUp}');
  expect(settings.strandNameFontSize).toBe(25);
  // an empty box or 0 keeps the last size
  await userEvent.keyboard(`${selectAll}0`);
  expect(settings.strandNameFontSize).toBe(25);
  await expect.element(size).toBeVisible();
  await userEvent.click(page.getByRole('menuitemcheckbox', { name: 'Show strand labels' }));
  await expect.element(size).toHaveValue(25);
  await userEvent.keyboard('{Escape}');
  await expect.element(size).not.toBeInTheDocument();
});

test('Ctrl+O in a font size box does not reach the browser, which would open the file in place of the app', async () => {
  settings.showStrandNames = true;
  await barMenu('View');
  await submenu('Strand/domain names/labels');
  await expect.element(page.getByRole('spinbutton', { name: /font size/ })).toBeVisible();
  const event = new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, bubbles: true, cancelable: true });
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  page.getByRole('spinbutton', { name: /font size/ }).element().dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  click.mockRestore();
});

test('the Undo submenu undoes several changes at once, and Redo is disabled until then', async () => {
  const before = app.state.design;
  app.dispatch({ type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v: 1 } });
  app.dispatch({ type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v: 2 } });
  await barMenu('Edit');
  await expect.element(page.getByRole('menuitem', { name: 'Redo Ctrl+Shift+Z ▸' })).toHaveAttribute('aria-disabled', 'true');
  await submenu('Undo Ctrl+Z');
  await userEvent.click(page.getByRole('menuitem', { name: /^Undo “.*”$/ }));
  expect(app.state.design).toBe(before);
  expect(app.state.undoRedo.redo).toHaveLength(2);
});
