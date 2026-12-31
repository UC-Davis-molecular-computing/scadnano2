// The pointer gestures of LayerCanvas (click, pan, selection box, wheel zoom, cursor) and its WebGL drawing, in Chrome.

import { afterEach, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { Point } from '../src/geometry/layout.ts';
import { LayerCanvas, type Box, type PointerHandler } from '../src/view/canvas.svelte.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { SIDE_LAYERS } from '../src/view/style.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { showOnCanvas } from './canvasEffect.svelte.ts';

type Keys = Parameters<NonNullable<PointerHandler['boxes']>>[0];

interface Recorded {
  clicks: { at: Point; slop: number; clientX: number; clientY: number }[];
  boxes: { box: Box; keys: Keys }[];
  boxesCalls: number;
}

const made: { canvas: LayerCanvas<keyof typeof SIDE_LAYERS>; div: HTMLDivElement }[] = [];

/** A 400 by 300 canvas at (50, 40) on the screen, with a handler that records what it is called with. */
function setup(boxes: (keys: Keys) => boolean = () => false) {
  const div = document.createElement('div');
  Object.assign(div.style, { position: 'fixed', left: '50px', top: '40px', width: '400px', height: '300px', zIndex: '1000' });
  document.body.append(div);
  const canvas = new LayerCanvas(div, SIDE_LAYERS);
  const recorded: Recorded = { clicks: [], boxes: [], boxesCalls: 0 };
  canvas.pointer = {
    click: (e, at, slop) => { recorded.clicks.push({ at, slop, clientX: e.clientX, clientY: e.clientY }); },
    boxes: keys => { recorded.boxesCalls++; return boxes(keys); },
    box: (box, keys) => { recorded.boxes.push({ box, keys }); },
  };
  made.push({ canvas, div });
  const element = div.querySelector('canvas')!;
  const boxElement = div.querySelector<HTMLElement>('.selection-box')!;
  return { div, canvas, element, boxElement, recorded };
}

afterEach(async () => {
  await userEvent.cleanup();
  for (const { canvas, div } of made.splice(0)) { canvas.destroy(); div.remove(); }
  settings.minZoom = DEFAULT_VIEW_SETTINGS.minZoom;
  settings.maxZoom = DEFAULT_VIEW_SETTINGS.maxZoom;
});

/** Pointer actions at offsets from the canvas's top left. */
const press = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[MouseLeft>]' });
const moveTo = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y } });
const release = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[/MouseLeft]' });
const clickAt = async (target: Element, x: number, y: number) => { await press(target, x, y); await release(target, x, y); };

test('a press and release that hardly moves clicks at the page point under the pointer, with a slop of 2 pixels', async () => {
  const { canvas, element, recorded } = setup();
  canvas.setView({ x: 10, y: 20, zoom: 2 });
  await press(element, 30, 40);
  await release(element, 32, 41);
  expect(recorded.clicks).toHaveLength(1);
  const { at, slop } = recorded.clicks[0]!;
  // The view follows the pointer even for a small move, so the point is still the one pressed: (30, 40) / 2 + (10, 20).
  expect(at[0]).toBeCloseTo(25, 5);
  expect(at[1]).toBeCloseTo(40, 5);
  expect(slop).toBe(1);
});

test('dragging 4 pixels or more without keys pans by the drag divided by the zoom, and does not click', async () => {
  const { canvas, element, recorded } = setup();
  canvas.setView({ x: 0, y: 0, zoom: 2 });
  await press(element, 100, 100);
  await moveTo(element, 120, 110);
  expect(element.style.cursor).toBe('grabbing');
  await release(element, 140, 130);
  expect(recorded.clicks).toHaveLength(0);
  expect(recorded.boxes).toHaveLength(0);
  // the view moved by (-20, -15), which a click then shows
  await clickAt(element, 30, 40);
  expect(recorded.clicks[0]!.at[0]).toBeCloseTo(-20 + 15, 0);
  expect(recorded.clicks[0]!.at[1]).toBeCloseTo(-15 + 20, 0);
});

test('a drag with box keys held shows the selection box and reports the page box with the keys held at the press', async () => {
  const { canvas, element, boxElement, recorded } = setup(keys => keys.shiftKey);
  canvas.setView({ x: 100, y: 50, zoom: 4 });
  await userEvent.keyboard('{Shift>}');
  await press(element, 20, 30);
  await moveTo(element, 120, 90);
  expect(boxElement.style.display).toBe('block');
  expect(parseFloat(boxElement.style.left)).toBeCloseTo(20, 0);
  expect(parseFloat(boxElement.style.top)).toBeCloseTo(30, 0);
  expect(parseFloat(boxElement.style.width)).toBeCloseTo(100, 0);
  expect(parseFloat(boxElement.style.height)).toBeCloseTo(60, 0);
  // a key pressed during the drag is not among the keys reported, which are those held at the press
  await userEvent.keyboard('{Control>}');
  await release(element, 120, 90);
  await userEvent.keyboard('{/Control}{/Shift}');
  expect(boxElement.style.display).toBe('none');
  expect(recorded.clicks).toHaveLength(0);
  expect(recorded.boxes).toHaveLength(1);
  const { box, keys } = recorded.boxes[0]!;
  expect(box.left).toBeCloseTo(100 + 20 / 4, 0);
  expect(box.top).toBeCloseTo(50 + 30 / 4, 0);
  expect(box.right).toBeCloseTo(100 + 120 / 4, 0);
  expect(box.bottom).toBeCloseTo(50 + 90 / 4, 0);
  expect(keys.shiftKey).toBe(true);
  expect(keys.ctrlKey).toBe(false);
});

test('releasing the box key during a box drag hides the box, and the release then neither boxes nor clicks', async () => {
  const { element, boxElement, recorded } = setup(keys => keys.shiftKey);
  await userEvent.keyboard('{Shift>}');
  await press(element, 20, 30);
  await moveTo(element, 120, 90);
  expect(boxElement.style.display).toBe('block');
  await userEvent.keyboard('{/Shift}');
  expect(boxElement.style.display).toBe('none');
  await release(element, 120, 90);
  expect(recorded.boxes).toHaveLength(0);
  expect(recorded.clicks).toHaveLength(0);
});

test('leaving the window during a box drag hides the box, and the release then neither boxes nor clicks', async () => {
  const { element, boxElement, recorded } = setup(keys => keys.shiftKey);
  await userEvent.keyboard('{Shift>}');
  await press(element, 20, 30);
  await moveTo(element, 120, 90);
  expect(boxElement.style.display).toBe('block');
  // Playwright can't take the focus from the page, so the blur is dispatched.
  window.dispatchEvent(new FocusEvent('blur'));
  expect(boxElement.style.display).toBe('none');
  await release(element, 120, 90);
  await userEvent.keyboard('{/Shift}');
  expect(recorded.boxes).toHaveLength(0);
  expect(recorded.clicks).toHaveLength(0);
});

test('the wheel zooms about the pointer', async () => {
  const { canvas, element, recorded } = setup();
  canvas.setView({ x: 10, y: 20, zoom: 1 });
  let wheelAt: [number, number] | undefined;
  element.addEventListener('wheel', e => {
    const rect = element.getBoundingClientRect();
    wheelAt = [e.clientX - rect.left, e.clientY - rect.top];
  });
  await userEvent.wheel(element, { delta: { y: -100 } });
  expect(wheelAt).toBeDefined();
  const [wx, wy] = wheelAt!;
  // one notch zooms in 1.235 times, so the slop of a click shrinks by as much
  await clickAt(element, wx, wy);
  const { at, slop } = recorded.clicks[0]!;
  expect(slop).toBeCloseTo(2 / 1.235, 5);
  // and the page point under the pointer stayed where it was
  expect(at[0]).toBeCloseTo(10 + wx, 0);
  expect(at[1]).toBeCloseTo(20 + wy, 0);
});

test('the zoom limits of the settings bound the wheel, and new limits move the view', async () => {
  const { canvas, element, recorded } = setup();
  settings.minZoom = 0.5;
  settings.maxZoom = 4;
  canvas.setView({ x: 0, y: 0, zoom: 1 });
  // a click's slop is 2 pixels divided by the zoom, which is how the test sees the zoom
  const zoom = async () => { await clickAt(element, 100, 100); return 2 / recorded.clicks.at(-1)!.slop; };
  for (let i = 0; i < 12; i++) await userEvent.wheel(element, { delta: { y: -100 } });
  expect(await zoom()).toBeCloseTo(4, 5);
  for (let i = 0; i < 24; i++) await userEvent.wheel(element, { delta: { y: 100 } });
  expect(await zoom()).toBeCloseTo(0.5, 5);
  // a view outside new limits goes back to the nearer one, keeping the middle of the canvas in place
  canvas.setView({ x: 0, y: 0, zoom: 1 });
  settings.minZoom = 2;
  canvas.clampZoom();
  expect(await zoom()).toBeCloseTo(2, 5);
  // the middle of the canvas, (200, 150), showed the page point (200, 150) and still does
  expect(recorded.clicks.at(-1)!.at[0]).toBeCloseTo(150, 5);
  expect(recorded.clicks.at(-1)!.at[1]).toBeCloseTo(125, 5);
  // and a view within them is left alone
  canvas.setView({ x: 0, y: 0, zoom: 3 });
  canvas.clampZoom();
  expect(await zoom()).toBeCloseTo(3, 5);
});

test('the wheel does nothing while a drag is in progress', async () => {
  // A box drag, because each move of a pan sets the view from the one at the press, which would undo a zoom anyway.
  const { element, recorded } = setup(keys => keys.shiftKey);
  await userEvent.keyboard('{Shift>}');
  await press(element, 10, 10);
  await userEvent.wheel(element, { delta: { y: -300 } }); // moves the pointer to the middle first
  await release(element, 200, 150);
  await userEvent.keyboard('{/Shift}');
  expect(recorded.boxes).toHaveLength(1);
  await clickAt(element, 30, 40);
  expect(recorded.clicks.at(-1)!.slop).toBe(2);
});

test('the cursor becomes a crosshair while keys that draw boxes are held', async () => {
  const { element } = setup(keys => keys.shiftKey);
  await userEvent.hover(element);
  expect(element.style.cursor).toBe('grab');
  await userEvent.keyboard('{Shift>}');
  expect(element.style.cursor).toBe('crosshair');
  await userEvent.keyboard('{/Shift}');
  expect(element.style.cursor).toBe('grab');
});

test('destroy removes the canvas and the selection box and stops listening to the keys of the window', async () => {
  const { div, canvas, recorded } = setup(keys => keys.shiftKey);
  // before destroy, a key on the window asks the handler whether it draws boxes
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
  expect(recorded.boxesCalls).toBeGreaterThan(0);
  canvas.destroy();
  made.splice(made.findIndex(m => m.canvas === canvas), 1);
  expect(div.querySelector('canvas')).toBeNull();
  expect(div.querySelector('.selection-box')).toBeNull();
  const before = recorded.boxesCalls;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
  expect(recorded.boxesCalls).toBe(before);
  div.remove();
});

test('a drawing puts colored pixels on the WebGL canvas', async () => {
  const { canvas, element } = setup();
  canvas.setView({ x: 0, y: 0, zoom: 1 });
  // a red-rimmed circle of radius 50 in the middle
  const stop = showOnCanvas(canvas, d => { d.items('rims').push(200, 150, 100, 100, 0, 50); });
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const copy = document.createElement('canvas');
  copy.width = element.width; copy.height = element.height;
  const context = copy.getContext('2d')!;
  context.drawImage(element, 0, 0);
  const ratio = element.width / 400;
  const [r, g, b] = context.getImageData(Math.round(200 * ratio), Math.round(150 * ratio), 1, 1).data;
  expect([r, g, b]).toEqual([255, 0, 0]);
  const [cr, cg, cb] = context.getImageData(2, 2, 1, 1).data; // a corner stays white
  expect([cr, cg, cb]).toEqual([255, 255, 255]);
  stop();
});

test('restyling into another order draws the layers in it, also those drawn before', async () => {
  const { canvas, element } = setup();
  canvas.setView({ x: 0, y: 0, zoom: 1 });
  // the same circle in two layers of different colors, so that the pixel in the middle says which is on top
  const stop = showOnCanvas(canvas, d => {
    d.items('newHelixRim').push(200, 150, 100, 100, 0, 50);
    d.items('rims').push(200, 150, 100, 100, 0, 50);
  });
  const middle = async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const copy = document.createElement('canvas');
    copy.width = element.width; copy.height = element.height;
    copy.getContext('2d')!.drawImage(element, 0, 0);
    const ratio = element.width / 400;
    return [...copy.getContext('2d')!.getImageData(Math.round(200 * ratio), Math.round(150 * ratio), 1, 1).data.slice(0, 3)];
  };
  // rims comes after newHelixRim in the layers, so its red is on top
  expect(await middle()).toEqual([255, 0, 0]);
  const { rims, ...rest } = SIDE_LAYERS;
  canvas.restyle({ rims, ...rest });
  expect(await middle()).toEqual([218, 165, 32]); // goldenrod
  canvas.restyle(SIDE_LAYERS);
  expect(await middle()).toEqual([255, 0, 0]);
  stop();
});

test('fitting without anything drawn leaves room to the left of the origin and above it', async () => {
  const { canvas, element, recorded } = setup();
  canvas.setView({ x: 500, y: 500, zoom: 7 });
  canvas.fit();
  await clickAt(element, 100, 100);
  expect(recorded.clicks[0]!.at[0]).toBeCloseTo(0, 5);
  expect(recorded.clicks[0]!.at[1]).toBeCloseTo(0, 5);
  expect(recorded.clicks[0]!.slop).toBe(2);
});

test('fitting uses the present size of the parent, also before the browser has told the canvas about it', async () => {
  const { div, canvas, element, recorded } = setup();
  const stop = showOnCanvas(canvas, (d) => { d.items('rims').push(0, 0, 100, 100, 0, 50); });
  await new Promise(requestAnimationFrame);
  div.style.height = '100px';
  canvas.fit();
  // the middle of the drawing is in the middle of the canvas, 100 pixels high
  await clickAt(element, 200, 50);
  expect(recorded.clicks[0]!.at[0]).toBeCloseTo(0, 1);
  expect(recorded.clicks[0]!.at[1]).toBeCloseTo(0, 1);
  stop();
});
