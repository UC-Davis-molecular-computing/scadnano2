// The View menu's items for fitting and zooming, and for hiding the helices, in the whole app in Chrome.

import { afterEach, beforeEach, expect, test } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { viewMenu } from '../src/app/barMenus.ts';
import { contextMenu } from '../src/app/contextMenu.svelte.ts';
import { loadText } from '../src/app/files.svelte.ts';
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

test('typing a zoom speed keeps what is typed', async () => {
  await userEvent.click(page.getByRole('menuitem', { name: 'View' }));
  const box = page.getByRole('spinbutton', { name: 'Zoom speed' });
  await userEvent.click(box);
  await userEvent.keyboard('{End}{Backspace}');
  await frames();
  await userEvent.keyboard('5');
  expect(settings.zoomSpeed).toBe(0.5);
  await expect.element(box).toHaveValue(0.5);
  await userEvent.keyboard('{Escape}');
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
