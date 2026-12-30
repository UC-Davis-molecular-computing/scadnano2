// Hovering with LayerCanvas: a PointerHandler's hover, driven by real pointer input in Chrome.

import { afterEach, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { Point } from '../src/geometry/layout.ts';
import { LayerCanvas, type Drag } from '../src/view/canvas.svelte.ts';
import { SIDE_LAYERS } from '../src/view/style.ts';

/** What the handler and its drags are called with, in order. */
type Call =
  | { name: 'hover'; at: Point | undefined; slop: number }
  | { name: 'press' }
  | { name: 'click'; at: Point }
  | { name: 'move'; at: Point }
  | { name: 'drop' }
  | { name: 'cancel' };

const made: { canvas: LayerCanvas<keyof typeof SIDE_LAYERS> | undefined; div: HTMLDivElement }[] = [];

/**
 * A 400 by 300 canvas at (50, 40) on the screen, showing the page from (0, 0) at a zoom of 1, with a handler that records
 * its calls. Its press returns a drag that records its calls too, unless `drags` is false.
 */
function setup({ drags = true }: { drags?: boolean } = {}) {
  const div = document.createElement('div');
  Object.assign(div.style, { position: 'fixed', left: '50px', top: '40px', width: '400px', height: '300px', zIndex: '1000' });
  document.body.append(div);
  const canvas = new LayerCanvas(div, SIDE_LAYERS);
  canvas.setView({ x: 0, y: 0, zoom: 1 });
  const calls: Call[] = [];
  const drag: Drag = {
    move: (at) => { calls.push({ name: 'move', at }); },
    drop: () => { calls.push({ name: 'drop' }); },
    cancel: () => { calls.push({ name: 'cancel' }); },
  };
  canvas.pointer = {
    press: () => { calls.push({ name: 'press' }); return drags ? drag : undefined; },
    click: (_e, at) => { calls.push({ name: 'click', at }); },
    hover: (at, slop) => { calls.push({ name: 'hover', at, slop }); },
  };
  // a strip to the left of the canvas, for the pointer to leave to
  const outside = document.createElement('div');
  Object.assign(outside.style, { position: 'fixed', left: '0px', top: '40px', width: '40px', height: '300px', zIndex: '1000' });
  document.body.append(outside);
  made.push({ canvas, div }, { canvas: undefined, div: outside });
  const element = div.querySelector('canvas')!;
  return { canvas, element, outside, calls };
}

afterEach(async () => {
  await userEvent.cleanup();
  for (const { canvas, div } of made.splice(0)) { canvas?.destroy(); div.remove(); }
});

/** Pointer actions at offsets from the top left of `target`. */
// Playwright moves the pointer to the press first, which hovers there.
const press = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[MouseLeft>]' });
const moveTo = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y } });
const release = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[/MouseLeft]' });

const names = (calls: readonly Call[]) => calls.map((c) => c.name);
const hoversOf = (calls: readonly Call[]) => calls.filter((c): c is Extract<Call, { name: 'hover' }> => c.name === 'hover');

function expectPoint(a: Point | undefined, b: Point) {
  expect(a).toBeDefined();
  expect(a![0]).toBeCloseTo(b[0], 3);
  expect(a![1]).toBeCloseTo(b[1], 3);
}

test('hover is called with the page point and slop at each move with no button pressed', async () => {
  const { canvas, element, calls } = setup();
  canvas.setView({ x: 10, y: 20, zoom: 2 });
  await moveTo(element, 100, 60);
  await moveTo(element, 140, 80);
  expect(names(calls).every((n) => n === 'hover')).toBe(true);
  const hovers = hoversOf(calls);
  expect(hovers.length).toBeGreaterThanOrEqual(2);
  expectPoint(hovers.at(-2)!.at, [10 + 100 / 2, 20 + 60 / 2]);
  expectPoint(hovers.at(-1)!.at, [10 + 140 / 2, 20 + 80 / 2]);
  // 2 CSS pixels, on the page
  expect(hovers.at(-1)!.slop).toBeCloseTo(1, 6);
});

test('hover is not called while a button is pressed, and is called at the release point after the click', async () => {
  const { element, calls } = setup();
  await moveTo(element, 100, 100);
  await press(element, 100, 100);
  calls.length = 0;
  await moveTo(element, 102, 101);
  await release(element, 102, 101);
  expect(names(calls)).toEqual(['cancel', 'click', 'hover']);
  expectPoint((calls[2] as { at: Point }).at, [102, 101]);
});

test('hover is not called during a drag, and is called at the release point after the drop', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  calls.length = 0;
  await moveTo(element, 150, 120);
  await moveTo(element, 170, 130);
  expect(hoversOf(calls)).toEqual([]);
  await release(element, 170, 130);
  expect(names(calls).filter((n) => n !== 'move')).toEqual(['drop', 'hover']);
  expectPoint(hoversOf(calls)[0]!.at, [170, 130]);
});

test('hover is not called while panning, and is called after the release at the page point now under it', async () => {
  const { element, calls } = setup({ drags: false });
  await press(element, 100, 100);
  calls.length = 0;
  await moveTo(element, 120, 110);
  await moveTo(element, 140, 130);
  expect(hoversOf(calls)).toEqual([]);
  await release(element, 140, 130);
  // the view moved by (-40, -30), so (140, 130) on the canvas shows (100, 100) on the page
  expect(names(calls)).toEqual(['hover']);
  expectPoint(hoversOf(calls)[0]!.at, [100, 100]);
});

test('after a wheel zoom, hover is called with the page point now under the pointer and the smaller slop', async () => {
  const { element, calls } = setup();
  await moveTo(element, 120, 110);
  calls.length = 0;
  // A wheel event elsewhere than the pointer, so that the page point under the pointer changes. One notch zooms in 1.235
  // times about (300, 200).
  const rect = element.getBoundingClientRect(), zoom = 1.235;
  element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: rect.left + 300, clientY: rect.top + 200, bubbles: true, cancelable: true }));
  expect(names(calls)).toEqual(['hover']);
  const [hover] = hoversOf(calls);
  expectPoint(hover!.at, [300 - 300 / zoom + 120 / zoom, 200 - 200 / zoom + 110 / zoom]);
  expect(hover!.slop).toBeCloseTo(2 / zoom, 5);
});

test('after the view is moved without the pointer, as when a design is loaded and fitted, hover is called at the point now under it (found in review)', async () => {
  const { canvas, element, calls } = setup();
  await moveTo(element, 120, 110);
  calls.length = 0;
  canvas.setView({ x: 30, y: 20, zoom: 2 });
  expect(names(calls)).toEqual(['hover']);
  const [hover] = hoversOf(calls);
  expectPoint(hover!.at, [30 + 120 / 2, 20 + 110 / 2]);
  expect(hover!.slop).toBeCloseTo(1, 5);
});

test('after the pointer left, moving the view calls nothing', async () => {
  const { canvas, element, outside, calls } = setup();
  await moveTo(element, 120, 110);
  await moveTo(outside, 5, 5);
  calls.length = 0;
  canvas.setView({ x: 30, y: 20, zoom: 2 });
  expect(calls).toEqual([]);
});

test('after a click, a wheel zoom hovers at the release point, now somewhere else on the page', async () => {
  const { element, calls } = setup({ drags: false });
  await press(element, 120, 110);
  await release(element, 120, 110);
  expect(names(calls).slice(-2)).toEqual(['click', 'hover']);
  calls.length = 0;
  const rect = element.getBoundingClientRect(), zoom = 1.235;
  element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: rect.left + 300, clientY: rect.top + 200, bubbles: true, cancelable: true }));
  expect(names(calls)).toEqual(['hover']);
  expectPoint(hoversOf(calls)[0]!.at, [300 - 300 / zoom + 120 / zoom, 200 - 200 / zoom + 110 / zoom]);
});

test('a wheel zoom during a drag does not call hover', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 120, 110);
  calls.length = 0;
  // userEvent.wheel moves the pointer to the middle of the canvas first, which moves the drag
  await userEvent.wheel(element, { delta: { y: -100 } });
  expect(hoversOf(calls)).toEqual([]);
  await release(element, 200, 150);
});

test('hover is called with undefined when the pointer leaves the canvas, and not again on a wheel zoom', async () => {
  const { element, outside, calls } = setup();
  await moveTo(element, 100, 100);
  await moveTo(outside, 20, 100);
  const hovers = hoversOf(calls);
  expect(hovers.at(-1)!.at).toBeUndefined();
  expectPoint(hovers.at(-2)!.at, [100, 100]);
  calls.length = 0;
  // without a point under the pointer, a zoom has nothing to hover
  const rect = element.getBoundingClientRect();
  element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: rect.left + 300, clientY: rect.top + 200, bubbles: true, cancelable: true }));
  expect(calls).toEqual([]);
  // and coming back hovers again
  await moveTo(element, 50, 50);
  expect(hoversOf(calls).at(-1)!.at).toBeDefined();
});

test('leaving the canvas during a drag does not call hover', async () => {
  const { element, outside, calls } = setup();
  await press(element, 100, 100);
  calls.length = 0;
  await moveTo(element, 150, 120);
  await moveTo(outside, 20, 120);
  // The canvas holds the pointer, so Chrome sends no pointerleave then; one dispatched, as without the capture, does
  // nothing either.
  element.dispatchEvent(new PointerEvent('pointerleave', { pointerId: 1 }));
  expect(hoversOf(calls)).toEqual([]);
  expect(names(calls).at(-1)).toBe('move');
  // the canvas holds the pointer, so the release outside drops the drag
  await release(outside, 20, 120);
  expect(names(calls).filter((n) => n !== 'move')[0]).toBe('drop');
});

test('the canvas takes the cursor and tooltip that hover returns, and a key for a crosshair goes before', async () => {
  const { canvas, element, outside } = setup({ drags: false });
  canvas.pointer = {
    ...canvas.pointer, crosshair: (keys) => keys.shiftKey,
    hover: (at) => at && at[0] < 200 ? { cursor: 'default', title: 'a strand' } : undefined,
  };
  await moveTo(element, 100, 100);
  expect([element.style.cursor, element.title]).toEqual(['default', 'a strand']);
  await userEvent.keyboard('{Shift>}');
  expect(element.style.cursor).toBe('crosshair');
  // also when the view moves under the pointer
  canvas.zoomAt(100, 100, 1.1);
  expect(element.style.cursor).toBe('crosshair');
  await userEvent.keyboard('{/Shift}');
  expect(element.style.cursor).toBe('default');
  await moveTo(element, 300, 100);
  expect([element.style.cursor, element.title]).toEqual(['grab', '']);
  // panning from a strand shows the closed hand, and the arrow again after it
  await press(element, 100, 100);
  expect(element.style.cursor).toBe('grabbing');
  await release(element, 100, 100);
  expect(element.style.cursor).toBe('default');
  await moveTo(outside, 10, 10);
  expect(element.title).toBe('');
});
