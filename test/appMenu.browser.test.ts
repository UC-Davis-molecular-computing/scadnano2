// The right-click menu and its dialogs in the whole app in Chrome, with real pointer input and keys.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { contextMenu } from '../src/app/contextMenu.svelte.ts';
import { dialogs } from '../src/app/dialog.svelte.ts';
import { loaded, loadText } from '../src/app/files.svelte.ts';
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
const rightClick = (options: { modifiers?: 'Shift'[] } = {}) => userEvent.click(canvas, { button: 'right', position: onStrand(), ...options });
const item = (name: string) => page.getByRole('menuitem', { name, exact: true });
const name = () => app.state.design!.strands[0]!.name;

/** Right-clicks the strand and opens the dialog for its name. */
async function openNameDialog() {
  await rightClick();
  await item('edit name ▸').hover();
  await item('set strand name…').click();
  await expect.element(page.getByRole('dialog', { name: 'set name' })).toBeVisible();
}

test('a right click opens the menu where the pointer is, and a dialog sets the name with the keyboard only', async () => {
  await openNameDialog();
  expect(contextMenu.open).toBeUndefined();
  // the box has the focus already
  await userEvent.keyboard('my strand{Enter}');
  await expect.poll(name).toBe('my strand');
  expect(document.querySelector('dialog')).toBeNull();
  expect(app.state.undoRedo.undo).toHaveLength(1);
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(name()).toBeUndefined();
});

test('the menu is where the pointer is, inside the window', async () => {
  await rightClick();
  const menu = document.querySelector('[role=menu]')!, { x, y } = onStrand(), rect = canvas.getBoundingClientRect();
  await frames();
  const box = menu.getBoundingClientRect();
  expect(Math.abs(box.left - (rect.left + x))).toBeLessThan(3);
  expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(box.top).toBeLessThanOrEqual(rect.top + y + 3);
});

test('Escape and Cancel close a dialog and change nothing', async () => {
  await openNameDialog();
  await userEvent.keyboard('x{Escape}');
  await expect.poll(() => document.querySelector('dialog')).toBeNull();
  await openNameDialog();
  await userEvent.keyboard('x');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => document.querySelector('dialog')).toBeNull();
  expect(name()).toBeUndefined();
});

test('a mistake is explained, and the dialog stays open to correct it', async () => {
  await rightClick();
  await item('add extension…').click();
  const number = page.getByRole('spinbutton', { name: 'number of bases' });
  await number.fill('');
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByRole('alert')).toHaveTextContent('“number of bases” must be a whole number of at least 1.');
  await number.fill('3');
  expect(document.querySelector('[role=alert]')).toBeNull();
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => app.state.design!.strands[0]!.substrands.at(-1)).toMatchObject({ type: 'extension', numBases: 3 });
});

test('fields are turned off by others: DNA of a scaffold', async () => {
  await rightClick();
  await item('edit DNA ▸').hover();
  await item('assign DNA…').click();
  const rotation = page.getByRole('spinbutton', { name: 'rotation' });
  await expect.element(rotation).toBeDisabled();
  await page.getByRole('combobox').selectOptions('M13 (p7249, standard variant)');
  await expect.element(rotation).toHaveValue(5587);
  await expect.element(page.getByRole('textbox')).toBeDisabled();
  await page.getByRole('button', { name: 'OK' }).click();
  await expect.poll(() => app.state.design!.strands[0]!.substrands[0]!.dnaSequence).toMatch(/^[ACGT]{40}$/);
});

test('shortcuts do nothing while a menu or dialog is open', async () => {
  app.dispatch({ type: 'select', parts: [{ kind: 'strand', helix: 0, forward: true, offset: 0 }], how: 'only' });
  await rightClick();
  await userEvent.keyboard('{Delete}n');
  expect(app.state.design!.strands).toHaveLength(1);
  await userEvent.keyboard('{Escape}');
  // Escape closed the menu, and did not clear the selection
  await expect.poll(() => contextMenu.open).toBeUndefined();
  expect(app.state.selection.size).toBe(1);
  await rightClick();
  await item('add extension…').click();
  await page.getByRole('button', { name: 'Cancel' }).hover();
  document.querySelector<HTMLElement>('dialog button[type=button]')!.focus();
  await userEvent.keyboard('{Delete}n');
  expect(app.state.design!.strands).toHaveLength(1);
  expect(app.state.editModes.has('select')).toBe(true);
});

test("Shift+right click leaves the browser's menu, and dragging with the right button pans without a menu", async () => {
  const seen = vi.fn((e: MouseEvent) => e.defaultPrevented);
  window.addEventListener('contextmenu', seen);
  await rightClick({ modifiers: ['Shift'] });
  expect(seen).toHaveLastReturnedWith(false);
  expect(contextMenu.open).toBeUndefined();
  const { x, y } = onStrand(), rect = canvas.getBoundingClientRect();
  const send = (type: string, dx: number) => canvas.dispatchEvent(new (type === 'contextmenu' ? MouseEvent : PointerEvent)(type, {
    pointerId: 1, button: 2, buttons: 2, clientX: rect.left + x + dx, clientY: rect.top + y, bubbles: true, cancelable: true,
  } as PointerEventInit));
  send('pointerdown', 0);
  send('pointermove', 60);
  send('pointerup', 60);
  // it goes to what is under the pointer, which can be the side view or anything else; false if prevented
  const menuAt = (element: Element) => element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  expect(menuAt(document.querySelector('.menu-bar')!)).toBe(false);
  expect(contextMenu.open).toBeUndefined();
  // only that one
  expect(menuAt(document.querySelector('.menu-bar')!)).toBe(true);
  window.removeEventListener('contextmenu', seen);
});

test('loading another file closes the menu and the dialog', async () => {
  await openNameDialog();
  loadText(FILE, 'two.sc');
  await expect.poll(() => document.querySelector('dialog')).toBeNull();
  await rightClick();
  expect(contextMenu.open).toBeDefined();
  loadText(FILE, 'three.sc');
  await expect.poll(() => document.querySelector('[role=menu]')).toBeNull();
});

test('Ctrl+O never reaches the browser, which would replace the app, and opens no file chooser meanwhile', async () => {
  settings.saveToOpenedFile = false; // the other chooser can't be replaced here
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  const press = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, cancelable: true }));
  await openNameDialog();
  expect(press()).toBe(false);
  expect(click).not.toHaveBeenCalled();
  await userEvent.keyboard('{Escape}');
  expect(press()).toBe(false);
  expect(click).toHaveBeenCalledOnce();
  click.mockRestore();
});

test('Tab closes the menu', async () => {
  await rightClick();
  // the menu takes the focus a moment after it opens, and a key pressed before that goes to the page
  await expect.poll(() => !!document.activeElement?.closest('[role=menu]')).toBe(true);
  await userEvent.keyboard('{Tab}');
  await expect.poll(() => document.querySelector('[role=menu]')).toBeNull();
  expect(contextMenu.open).toBeUndefined();
});

test('in a low window, the whole menu is still inside', async () => {
  const { innerWidth: width, innerHeight: height } = window;
  await page.viewport(1000, 420);
  await frames(4);
  // shows the strand in the middle again
  loadText(FILE, 'again.sc');
  await frames(4);
  await rightClick();
  await frames(4);
  const box = document.querySelector('[role=menu]')!.getBoundingClientRect();
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(420);
  await page.viewport(width, height);
});

test('text can be dropped into a field, but a file or anything beside a field goes to the app', async () => {
  await openNameDialog();
  const drop = (element: Element, type: 'text' | 'file') => {
    const dataTransfer = new DataTransfer();
    if (type === 'text') dataTransfer.setData('text/plain', 'ACGT');
    else dataTransfer.items.add(new File([''], 'a.txt'));
    return ['dragover', 'drop'].map((name) => element.dispatchEvent(new DragEvent(name, { dataTransfer, bubbles: true, cancelable: true })));
  };
  vi.stubGlobal('alert', vi.fn());
  const field = document.querySelector('dialog input')!;
  expect(drop(field, 'text')).toEqual([true, true]);
  expect(drop(field, 'file')).toEqual([false, false]);
  expect(drop(canvas, 'text')).toEqual([false, false]);
  vi.unstubAllGlobals();
});

test('where a menu opens at the press, as on a Mac, the view does not go on panning after it', async () => {
  const send = (type: string, x: number, shiftKey: boolean) => canvas.dispatchEvent(new (type === 'contextmenu' ? MouseEvent : PointerEvent)(type, {
    pointerId: 1, button: 2, clientX: x, clientY: 300, shiftKey, bubbles: true, cancelable: true,
  } as PointerEventInit));
  send('pointerdown', 300, true);
  expect(canvas.style.cursor).toBe('grabbing');
  expect(send('contextmenu', 300, true)).toBe(true);
  expect(canvas.style.cursor).toBe('grab');
});

test('Autostaple in the Edit menu adds staples, or says why it cannot', async () => {
  const alerts = vi.spyOn(window, 'alert').mockImplementation(() => {});
  const autostaple = async () => {
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await item('Autostaple (experimental)').click();
  };
  await autostaple();
  await expect.poll(() => alerts.mock.calls).toEqual([[expect.stringContaining('no scaffold')]]);
  expect(app.state.undoRedo.undo).toHaveLength(0);

  app.dispatch({ type: 'setScaffold', strands: [{ helix: 0, offset: 0, forward: true }], isScaffold: true });
  await autostaple();
  await expect.poll(() => app.state.design!.strands.map(({ isScaffold }) => isScaffold)).toEqual([true, false]);
  expect(app.state.undoRedo.undo.at(-1)!.description).toBe('autostaple');
  expect(alerts).toHaveBeenCalledTimes(1);
  alerts.mockRestore();
});
