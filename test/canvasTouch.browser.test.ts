// Fingers on LayerCanvas: pinching, panning, double taps and long presses. Playwright has no way to use two fingers, so that the pointer
// events are made here, as Chrome and Safari make them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Point } from '../src/geometry/layout.ts';
import { LayerCanvas } from '../src/view/canvas.svelte.ts';
import { SIDE_LAYERS } from '../src/view/style.ts';

let div: HTMLDivElement, canvas: LayerCanvas<keyof typeof SIDE_LAYERS>, calls: string[], drags: boolean, view: () => { x: number; y: number; zoom: number };

/** The canvas is 400 by 300 at (50, 40) on the screen, and shows the page from (0, 0) at a zoom of 1. */
beforeEach(() => {
  div = document.body.appendChild(document.createElement('div'));
  Object.assign(div.style, { position: 'fixed', left: '50px', top: '40px', width: '400px', height: '300px', zIndex: '1000' });
  canvas = new LayerCanvas(div, SIDE_LAYERS);
  canvas.setView({ x: 0, y: 0, zoom: 1 });
  calls = [];
  drags = false;
  const call = (name: string) => () => { calls.push(name); };
  canvas.pointer = { press: () => drags ? { move: call('move'), drop: call('drop'), cancel: call('cancel') } : undefined, click: call('click') };
  view = () => (canvas as unknown as { view: { x: number; y: number; zoom: number } }).view;
});
afterEach(() => { canvas.destroy(); div.remove(); });

/** `id` is the finger, 1 being the first. Coordinates are offsets from the canvas's top left. */
const touch = (type: 'down' | 'move' | 'up' | 'cancel', id: number, [x, y]: Point) => div.querySelector('canvas')!.dispatchEvent(new PointerEvent(`pointer${type}`, {
  pointerId: 100 + id, pointerType: 'touch', isPrimary: id === 1, clientX: 50 + x, clientY: 40 + y, bubbles: true, button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1,
}));
/** Which point of the page is at an offset on the canvas. */
const pageAt = ([x, y]: Point): Point => [view().x + x / view().zoom, view().y + y / view().zoom];
const expectPoint = (a: Point, b: Point) => { expect(a[0]).toBeCloseTo(b[0], 6); expect(a[1]).toBeCloseTo(b[1], 6); };

test('pinching zooms by how far the fingers move apart, and keeps what is between them there', () => {
  touch('down', 1, [100, 100]);
  touch('down', 2, [200, 100]);
  touch('move', 1, [50, 120]);
  touch('move', 2, [250, 120]);
  expect(view().zoom).toBeCloseTo(2, 6);
  expectPoint(pageAt([150, 120]), [150, 100]);
  touch('move', 2, [100, 120]);
  expect(view().zoom).toBeCloseTo(0.5, 6);
  expectPoint(pageAt([75, 120]), [150, 100]);
  touch('up', 1, [50, 120]);
  touch('up', 2, [100, 120]);
  expect(calls).toEqual([]);
});

test('the zoom keeps to its limits, also with both fingers at one point', () => {
  touch('down', 1, [100, 100]);
  touch('down', 2, [100, 100]);
  touch('move', 2, [390, 100]);
  expect(view().zoom).toBe(20);
  touch('move', 2, [100, 100]);
  expect(view().zoom).toBeCloseTo(1, 6);
});

test('the finger that is left pans on without a jump, and the next touch works as usual', () => {
  touch('down', 1, [100, 100]);
  touch('down', 2, [200, 100]);
  touch('move', 2, [300, 100]);
  touch('up', 1, [100, 100]);
  const before = pageAt([300, 100]);
  touch('move', 2, [320, 150]);
  expectPoint(pageAt([320, 150]), before);
  touch('up', 2, [320, 150]);
  expect(calls).toEqual([]);
  touch('down', 1, [10, 10]);
  touch('up', 1, [10, 10]);
  expect(calls).toEqual(['click']);
});

test('a second finger cancels what the first one drags', () => {
  drags = true;
  touch('down', 1, [100, 100]);
  touch('move', 1, [130, 100]);
  touch('down', 2, [200, 100]);
  touch('move', 1, [100, 100]);
  touch('up', 2, [200, 100]);
  touch('up', 1, [100, 100]);
  expect(calls).toEqual(['move', 'cancel']);
});

test('a third finger changes nothing, and fingers that the browser takes away end the pinch', () => {
  touch('down', 1, [100, 100]);
  touch('down', 2, [200, 100]);
  touch('down', 3, [300, 200]);
  touch('move', 3, [350, 250]);
  expect(view()).toEqual({ x: 0, y: 0, zoom: 1 });
  for (const id of [1, 2, 3]) touch('cancel', id, [100, 100]);
  touch('down', 1, [100, 100]);
  touch('move', 1, [150, 100]);
  expect(view()).toEqual({ x: -50, y: 0, zoom: 1 });
});

test('a double tap zooms in around the finger, but two taps apart do not', () => {
  const tap = (at: Point) => { touch('down', 1, at); touch('up', 1, at); };
  tap([100, 100]);
  tap([200, 100]);
  expect(view().zoom).toBe(1);
  tap([203, 100]);
  expect(view().zoom).toBeCloseTo(1.3, 6);
  expectPoint(pageAt([203, 100]), [203, 100]);
  // the third tap begins anew
  tap([203, 100]);
  expect(view().zoom).toBeCloseTo(1.3, 6);
});

describe('a long press', () => {
  let menus: Point[], hasMenu: boolean;
  const rest = (ms = 1000) => { vi.advanceTimersByTime(ms); };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    menus = [];
    hasMenu = true;
    canvas.pointer.menu = (_, at) => { menus.push(at); return hasMenu; };
  });
  afterEach(() => { vi.useRealTimers(); });

  test.each([false, true])('opens a menu, and lifting the finger does nothing then (on something to drag: %s)', (isOnStrand) => {
    drags = isOnStrand;
    touch('down', 1, [100, 100]);
    rest(400);
    expect(menus).toEqual([]);
    rest();
    expect(menus).toEqual([[100, 100]]);
    const end = new Event('touchend', { bubbles: true, cancelable: true });
    touch('move', 1, [160, 100]);
    touch('up', 1, [160, 100]);
    div.querySelector('canvas')!.dispatchEvent(end);
    expect([calls, end.defaultPrevented, view()]).toEqual([isOnStrand ? ['cancel'] : [], true, { x: 0, y: 0, zoom: 1 }]);
    // the next tap clicks
    drags = false;
    touch('down', 1, [100, 100]);
    touch('up', 1, [100, 100]);
    const next = new Event('touchend', { bubbles: true, cancelable: true });
    div.querySelector('canvas')!.dispatchEvent(next);
    rest();
    expect([calls.at(-1), next.defaultPrevented, menus.length]).toEqual(['click', false, 1]);
  });

  test('is for where the finger was put down, although it does not keep quite still', () => {
    drags = true;
    touch('down', 1, [100, 100]);
    touch('move', 1, [105, 103]);
    rest();
    expect([menus, calls]).toEqual([[[100, 100]], ['move', 'cancel']]);
  });

  test('is none if the finger moves, is lifted or gets another one', () => {
    touch('down', 1, [100, 100]);
    touch('move', 1, [120, 100]);
    touch('move', 1, [100, 100]);
    rest();
    touch('up', 1, [100, 100]);
    touch('down', 1, [100, 100]);
    touch('up', 1, [100, 100]);
    rest();
    touch('down', 1, [100, 100]);
    touch('down', 2, [200, 100]);
    rest();
    expect(menus).toEqual([]);
  });

  test('where there is no menu, the finger can still pan', () => {
    hasMenu = false;
    touch('down', 1, [100, 100]);
    rest();
    touch('move', 1, [150, 100]);
    expect([menus.length, view().x]).toEqual([1, -50]);
  });

  test('opens one menu if the browser sends the event too', () => {
    touch('down', 1, [100, 100]);
    rest(500);
    div.querySelector('canvas')!.dispatchEvent(new MouseEvent('contextmenu', { clientX: 150, clientY: 140, bubbles: true, cancelable: true }));
    rest();
    expect(menus).toEqual([[100, 100]]);
  });
});
