// The View menu's items for fitting and zooming, and for hiding the helices, in the whole app in Chrome.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { viewMenu } from '../src/app/barMenus.ts';
import { contextMenu } from '../src/app/contextMenu.svelte.ts';
import { dialogs } from '../src/app/dialog.svelte.ts';
import { loaded, loadText } from '../src/app/files.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

const FILE = JSON.stringify({ grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }], strands: [] });

let target: HTMLDivElement, canvas: HTMLCanvasElement;
const frames = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve)); };
const item = (label: string) => viewMenu().flatMap((i) => [i, ...i.items ?? []]).find((i) => i.label === label);

beforeEach(async () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
  loadText(FILE, 'one.sc');
  render(App, { target });
  await frames();
  canvas = document.querySelector<HTMLCanvasElement>('.main canvas')!;
});
afterEach(async () => {
  await userEvent.cleanup();
  target.remove();
});

/** The left and right edge of helix 0 with its circle, by where the pointer is an arrow. */
function helix(): [number, number] | undefined {
  const { left, top, width, height } = canvas.getBoundingClientRect(), found: number[] = [];
  for (let x = 1; x < width; x += 2) {
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: left + x, clientY: top + height / 2, bubbles: true }));
    if (getComputedStyle(canvas).cursor === 'default') found.push(x);
  }
  return found.length > 0 ? [found[0]!, found.at(-1)!] : undefined;
}
const wheel = async (deltaY: number) => {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: left + width / 2, clientY: top + height / 2, cancelable: true }));
  await frames();
};
const size = () => { const [a, b] = helix()!; return b - a; };

test('the wheel zooms by the zoom speed', async () => {
  const before = size();
  settings.zoomSpeed = 0;
  await wheel(300);
  expect(size()).toBe(before);
  settings.zoomSpeed = 0.3;
  await wheel(100);
  expect(size() / before).toBeCloseTo(1 / 1.235, 1);
  settings.zoomSpeed = 1;
  await wheel(100);
  expect(size() / before).toBeCloseTo(1 / 1.235 / 2 ** 0.805, 1);
});

test('loading a design fits it, or leaves the view as it is, and the menu fits it any time', async () => {
  const fitted = size();
  await wheel(300);
  const zoomed = size();
  expect(zoomed).toBeLessThan(fitted * 0.7);
  item('Auto-fit on loading new design')!.run!();
  loadText(FILE, 'two.sc');
  await frames();
  expect(size()).toBe(zoomed);
  item('Auto-fit current design')!.run!();
  await frames();
  expect(size()).toBe(fitted);
  await wheel(300);
  item('Auto-fit on loading new design')!.run!();
  loadText(FILE, 'three.sc');
  await frames();
  expect(size()).toBe(fitted);
});

test('a file that fails to load covers the views, and they are the same after it', async () => {
  settings.autofit = false;
  await wheel(300);
  const before = size();
  loadText('no design', 'bad.sc');
  await frames();
  const { left, top, width, height } = canvas.getBoundingClientRect();
  expect(document.elementFromPoint(left + width / 2, top + height / 2)!.closest('.message')!.textContent).toContain('Could not load bad.sc');
  loadText(FILE, 'good.sc');
  await frames();
  expect(document.querySelector('.message')).toBeNull();
  expect(document.querySelector('.main canvas')).toBe(canvas);
  expect(size()).toBe(before);
});

test('after a file fails to load, nothing edits the design behind the message, and a button leads back to it', async () => {
  app.dispatch({ type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v: 1 } });
  const { design } = app.state;
  loadText('no design', 'bad.sc');
  await frames();
  const dispatch = vi.spyOn(app, 'dispatch');
  await userEvent.keyboard('{Control>}z{/Control}{Control>}a{/Control}{Delete}');
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', 'x');
  expect(document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))).toBe(true);
  expect(dispatch).not.toHaveBeenCalled();
  dispatch.mockRestore();
  expect(app.state.design).toBe(design);
  await expect.element(page.getByRole('menuitem', { name: 'Edit' })).toBeDisabled();

  await userEvent.click(page.getByRole('button', { name: 'Back to the design' }));
  expect(loaded.error).toBeNull();
  expect(document.querySelector('.message')).toBeNull();
  await expect.element(page.getByRole('menuitem', { name: 'Edit' })).toBeEnabled();
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(app.state.design!.helices.size).toBe(1);
});

test('what is open when a file fails to load is closed, and the Edit menu does not open from another menu', async () => {
  const bar = (name: string) => page.getByRole('menuitem', { name, exact: true });
  const menus = () => document.querySelectorAll('.menu').length;
  await bar('Edit').click();
  await expect.poll(menus).toBe(1);
  loadText('no design', 'bad.sc');
  await expect.poll(menus).toBe(0);
  // the first click opens another menu
  await bar('File').click();
  await expect.poll(menus).toBe(1);
  await userEvent.hover(document.querySelectorAll('.menu-title')[1]!);
  await frames();
  await expect.element(page.getByText('Undo', { exact: false }).first()).not.toBeInTheDocument();
  await userEvent.keyboard('{Escape}');

  loaded.error = null;
  await frames();
  let run = false;
  contextMenu.open = { x: 50, y: 50, items: [{ label: 'an edit', run: () => { run = true; } }] };
  await expect.element(page.getByText('an edit')).toBeVisible();
  loadText('no design', 'bad.sc');
  await expect.element(page.getByText('an edit')).not.toBeInTheDocument();
  expect([contextMenu.open, dialogs.open, run]).toEqual([undefined, undefined, false]);
});

test('typing a zoom speed keeps what is typed', async () => {
  await userEvent.click(page.getByRole('menuitem', { name: 'View' }));
  await userEvent.hover(page.getByRole('menuitem', { name: 'Zoom ▸', exact: true }));
  const box = page.getByRole('spinbutton', { name: 'Zoom speed' });
  await userEvent.click(box);
  await userEvent.keyboard('{End}{Backspace}');
  await frames();
  await userEvent.keyboard('5');
  expect(settings.zoomSpeed).toBe(0.5);
  await expect.element(box).toHaveValue(0.5);
  await userEvent.keyboard('{Escape}');
});

test('the zoom limits bound the views, and the menu puts them back', async () => {
  const set = (label: string, value: number) => { item(label)!.number!.set(value); };
  const restore = () => item('Restore the zoom limits')!;
  expect(restore().disabled).toBe(true);
  set('Maximum zoom', 0.5);
  await frames();
  const outer = size();
  // the view is at the limit, so the wheel can't zoom in further
  await wheel(-300);
  expect(size()).toBe(outer);
  set('Maximum zoom', 0.25);
  await frames();
  expect(size() / outer).toBeCloseTo(0.5, 1);
  expect(restore().disabled).toBe(false);
  restore().run!();
  await frames();
  expect([settings.minZoom, settings.maxZoom]).toEqual([DEFAULT_VIEW_SETTINGS.minZoom, DEFAULT_VIEW_SETTINGS.maxZoom]);
  expect(restore().disabled).toBe(true);
  // the view stays where the limit left it, and a minimum above it zooms it back in
  expect(size() / outer).toBeCloseTo(0.5, 1);
  set('Minimum zoom', 0.5);
  await frames();
  expect(size()).toBe(outer);
});

test('hidden helices take no hover, right click or pencil', async () => {
  settings.showHelices = false;
  await frames();
  expect(helix()).toBeUndefined();
  const { left, top, width, height } = canvas.getBoundingClientRect(), y = top + height / 2 - 5;
  const at = (x: number) => ({ clientX: left + x, clientY: y, bubbles: true, cancelable: true, pointerId: 1, isPrimary: true });
  canvas.dispatchEvent(new MouseEvent('contextmenu', { ...at(width / 2), button: 2 }));
  expect(contextMenu.open).toBeUndefined();
  app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
  await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: width / 2, y: height / 2 - 5 }, targetPosition: { x: width / 2 + 100, y: height / 2 - 5 } });
  expect(app.state.design!.strands).toHaveLength(0);
  settings.showHelices = true;
  await frames();
  await userEvent.dragAndDrop(canvas, canvas, { sourcePosition: { x: width / 2 + 100, y: height / 2 - 5 }, targetPosition: { x: width / 2, y: height / 2 - 5 } });
  expect(app.state.design!.strands).toHaveLength(1);
});

test('hiding the helices also hides the item for their circles', () => {
  item('Show main view helices')!.run!();
  expect(settings.showHelices).toBe(false);
  expect(item('Show main view helix circles/idx')).toBeUndefined();
});

/** The number of pixels of the main view that are about this color. */
function count(near: readonly [number, number, number]): number {
  const copy = document.createElement('canvas'), context = copy.getContext('2d')!;
  Object.assign(copy, { width: canvas.width, height: canvas.height });
  context.drawImage(canvas, 0, 0);
  const { data } = context.getImageData(0, 0, copy.width, copy.height);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (near.every((v, k) => Math.abs(data[i + k]! - v) < 12)) n++;
  return n;
}

const domainJson = (helix: number, forward: boolean, start: number, end: number) => ({ helix, forward, start, end });
/** Helix 1 is under helix 0. A red strand on both, with an insertion and a deletion. */
const TWO = JSON.stringify({
  grid: 'square', helices: [0, 1].map((v) => ({ max_offset: 40, grid_position: [0, v] })),
  strands: [{
    color: '#ff0000', name: 'S', label: 'L',
    domains: [{ ...domainJson(0, true, 4, 20), insertions: [[6, 2]], deletions: [8], name: 'D' }, domainJson(1, false, 4, 20)],
  }],
});

/** The box around all points where the pointer is an arrow: the outer edges of the helices, whatever is drawn on them. */
function outline(): number[] {
  const { left, top, width, height } = canvas.getBoundingClientRect(), xs: number[] = [], ys: number[] = [];
  for (let x = 1; x < width; x += 16) {
    for (let y = 1; y < height; y += 16) {
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: left + x, clientY: top + y, bubbles: true }));
      if (getComputedStyle(canvas).cursor === 'default') { xs.push(x); ys.push(y); }
    }
  }
  return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
}

test('the stroke width changes at once, without another fit', async () => {
  loadText(TWO, 'two.sc');
  await frames();
  const fitted = outline();
  await wheel(200);
  const place = outline();
  expect(place).not.toEqual(fitted);
  // hovering makes a strand glow, which would be counted too
  canvas.dispatchEvent(new PointerEvent('pointerleave'));
  await frames();
  const before = count([255, 0, 0]);
  settings.strokeWidth = 10;
  await frames();
  const wide = count([255, 0, 0]);
  expect(wide / before).toBeGreaterThan(1.5);
  settings.strokeWidth = 5;
  await frames();
  expect(count([255, 0, 0])).toBe(before);
  settings.strokeWidth = 10;
  await frames();
  expect(outline()).toEqual(place);
});

test('the crossover opacity changes at once', async () => {
  loadText(TWO, 'two.sc');
  settings.crossoverOpacity = 0;
  await frames();
  const without = count([255, 0, 0]);
  settings.crossoverOpacity = 1;
  await frames();
  expect(count([255, 0, 0])).toBeGreaterThan(without);
});

/** The rows of helices are looked for from the top to the bottom, at 40% of the width. */
async function footers(): Promise<string[]> {
  const { left, top, width, height } = canvas.getBoundingClientRect(), found: string[] = [];
  for (let y = 1; y < height; y += 3) {
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: left + width * 0.4, clientY: top + y, bubbles: true }));
    await tick();
    const text = document.querySelector('footer')!.textContent;
    if (text !== found.at(-1)) found.push(text);
  }
  return found;
}

test('the footer tells about the base under the pointer, only with the setting', async () => {
  loadText(TWO, 'two.sc');
  await frames();
  expect(await footers()).toEqual(['two.sc']);
  settings.showDetailsInFooter = true;
  const found = (await footers()).filter((text) => text !== 'two.sc'), offset = Number(/offset: (\d+)/.exec(found[0]!)![1]);
  // the insertion of 2 at offset 6, and the deletion at 8
  const index = offset - 4 + (offset > 6 ? 2 : 0) - (offset > 8 ? 1 : 0);
  expect(offset).toBeGreaterThan(8);
  expect(found[0]).toBe(`helix: 0, offset: ${offset}, strand DNA index: ${index}, domain length: 17, strand length: 33, domain name: D, strand name: S, strand label: L`);
  // the empty rows, and the other domain, from its right end
  expect(found.slice(1)).toEqual([
    `helix: 0, offset: ${offset}`, `helix: 1, offset: ${offset}`,
    `helix: 1, offset: ${offset}, strand DNA index: ${17 + 19 - offset}, domain length: 16, strand length: 33, strand name: S, strand label: L`,
  ]);
});

test('inverting the y-axis puts the first helix at the bottom, in sight, and turns the axis arrows', async () => {
  loadText(TWO, 'two.sc');
  settings.showDetailsInFooter = true;
  await frames();
  const helices = async () => [...new Set((await footers()).flatMap((text) => /helix: (\d)/.exec(text)?.[1] ?? []))];
  expect(await helices()).toEqual(['0', '1']);
  const title = () => document.querySelector('.main svg title')!.textContent;
  expect(title()).toBe('⊙ - Out of the screen');
  item('Invert y-axis')!.run!();
  await frames();
  expect(await helices()).toEqual(['1', '0']);
  expect(title()).toBe('⦻ - Into the screen');
});
