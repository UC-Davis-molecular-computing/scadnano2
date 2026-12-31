// Dragging something with LayerCanvas: a PointerHandler whose press returns a Drag, driven by real pointer input in Chrome.

import { afterEach, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { Point } from '../src/geometry/layout.ts';
import { LayerCanvas, type Drag, type PointerHandler } from '../src/view/canvas.svelte.ts';
import { SIDE_LAYERS } from '../src/view/style.ts';

type Keys = Parameters<NonNullable<PointerHandler['boxes']>>[0];

/** What the handler and its drags are called with, in order. */
type Call =
  | { name: 'press'; at: Point; slop: number; pointerId: number }
  | { name: 'click'; at: Point }
  | { name: 'move'; at: Point }
  | { name: 'drop' }
  | { name: 'cancel' };

const made: { canvas: LayerCanvas<keyof typeof SIDE_LAYERS>; div: HTMLDivElement }[] = [];

/**
 * A 400 by 300 canvas at (50, 40) on the screen, showing the page from (0, 0) at a zoom of 1, with a handler that records
 * its calls. Its press returns a drag that records its calls too, unless `drags` is false.
 */
function setup({ drags = true, boxes = () => false }: { drags?: boolean; boxes?: (keys: Keys) => boolean } = {}) {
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
    press: (e, at, slop) => { calls.push({ name: 'press', at, slop, pointerId: e.pointerId }); return drags ? drag : undefined; },
    click: (_e, at) => { calls.push({ name: 'click', at }); },
    boxes,
    box: () => { throw new Error('no box is expected'); },
  };
  made.push({ canvas, div });
  const element = div.querySelector('canvas')!;
  return { canvas, element, calls };
}

afterEach(async () => {
  await userEvent.cleanup();
  for (const { canvas, div } of made.splice(0)) { canvas.destroy(); div.remove(); }
});

/** Pointer actions at offsets from the canvas's top left. */
const press = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[MouseLeft>]' });
const moveTo = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y } });
const release = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[/MouseLeft]' });

const names = (calls: readonly Call[]) => calls.map((c) => c.name);
/** The names of the calls other than move, which a release can add. */
const withoutMoves = (calls: readonly Call[]) => names(calls).filter((n) => n !== 'move');
const movesOf = (calls: readonly Call[]) => calls.flatMap((c) => c.name === 'move' ? [c.at] : []);

function expectPoint(a: Point | undefined, b: Point) {
  expect(a).toBeDefined();
  expect(a![0]).toBeCloseTo(b[0], 3);
  expect(a![1]).toBeCloseTo(b[1], 3);
}

/** The page point that a click shows now at (x, y) on the canvas, which tells where the view is. */
async function pageAt(element: Element, calls: Call[], x: number, y: number): Promise<Point> {
  await press(element, x, y);
  await release(element, x, y);
  const click = calls.findLast((c) => c.name === 'click');
  expect(click).toBeDefined();
  return (click as { at: Point }).at;
}

test('press is called with the page point and slop of the press, and a drag it returns stops panning', async () => {
  const { canvas, element, calls } = setup();
  canvas.setView({ x: 10, y: 20, zoom: 2 });
  await press(element, 100, 60);
  expect(names(calls)).toEqual(['press']);
  const pressed = calls[0] as Extract<Call, { name: 'press' }>;
  expectPoint(pressed.at, [10 + 100 / 2, 20 + 60 / 2]);
  expect(pressed.slop).toBeCloseTo(1, 6);
  await moveTo(element, 160, 100);
  // the cursor is the arrow, not a hand, and the view stays where it was
  expect(element.style.cursor).toBe('default');
  await release(element, 160, 100);
  expectPoint(movesOf(calls).at(-1), [10 + 160 / 2, 20 + 100 / 2]);
  calls.length = 0;
  canvas.pointer = { ...canvas.pointer, press: () => undefined };
  expectPoint(await pageAt(element, calls, 100, 60), [10 + 100 / 2, 20 + 60 / 2]);
});

test('move is not called until the pointer is 4 pixels from the press, and then with the page point at each move', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 102, 102); // 2.8 pixels away
  await moveTo(element, 103, 102); // 3.6 pixels away
  expect(names(calls)).toEqual(['press']);
  await moveTo(element, 104, 100); // 4 pixels away
  await moveTo(element, 130, 80);
  // once moved far enough, even a move back near the press moves the drag
  await moveTo(element, 101, 100);
  expect(names(calls)).toEqual(['press', 'move', 'move', 'move']);
  const moves = movesOf(calls);
  expectPoint(moves[0], [104, 100]);
  expectPoint(moves[1], [130, 80]);
  expectPoint(moves[2], [101, 100]);
  await release(element, 101, 100);
});

test('a release after moving calls drop and does not click', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 150, 120);
  await release(element, 150, 120);
  // Playwright moves the pointer to the release's point before releasing, which can move the drag again
  expect(withoutMoves(calls)).toEqual(['press', 'drop']);
  expectPoint(movesOf(calls).at(-1), [150, 120]);
});

test('a release after moving back near the press still drops, and does not click', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 150, 120);
  await release(element, 100, 100);
  expect(withoutMoves(calls)).toEqual(['press', 'drop']);
  expectPoint(movesOf(calls).at(-1), [100, 100]);
});

test('a release without moving 4 pixels calls cancel and then click, at the page point of the release', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 102, 101);
  await release(element, 102, 101);
  expect(names(calls)).toEqual(['press', 'cancel', 'click']);
  expectPoint((calls[2] as { at: Point }).at, [102, 101]);
});

test('Escape during a drag cancels it, and later moves and the release do nothing', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 150, 120);
  await userEvent.keyboard('{Escape}');
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
  // a second Escape, or leaving the window, does not cancel it again
  await userEvent.keyboard('{Escape}');
  window.dispatchEvent(new FocusEvent('blur'));
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
  await moveTo(element, 200, 150);
  await release(element, 200, 150);
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
  // and the next press starts afresh
  await press(element, 50, 50);
  await release(element, 50, 50);
  expect(names(calls)).toEqual(['press', 'move', 'cancel', 'press', 'cancel', 'click']);
});

test('Escape before the pointer has moved 4 pixels cancels, and the release does not click', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await userEvent.keyboard('{Escape}');
  await moveTo(element, 150, 120);
  await release(element, 150, 120);
  expect(names(calls)).toEqual(['press', 'cancel']);
});

test('leaving the window during a drag cancels it, and the release then does nothing', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 150, 120);
  // Playwright can't take the focus from the page, so the blur is dispatched.
  window.dispatchEvent(new FocusEvent('blur'));
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
  await moveTo(element, 160, 130);
  await release(element, 160, 130);
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
});

test('a pointercancel during a drag cancels it, without drop or click', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 150, 120);
  const { pointerId } = calls[0] as Extract<Call, { name: 'press' }>;
  element.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
  // the button is still down for Playwright; its release is now for no drag
  await release(element, 150, 120);
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
});

test('the wheel during a drag zooms, and move is called with the page point now under the pointer', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 120, 110);
  expect(movesOf(calls)).toHaveLength(1);
  // A wheel event elsewhere than the pointer, so that the page point under the pointer changes. One notch zooms in 1.235
  // times about (300, 200).
  const rect = element.getBoundingClientRect(), zoom = 1.235;
  element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: rect.left + 300, clientY: rect.top + 200, bubbles: true, cancelable: true }));
  const x = 300 - 300 / zoom, y = 200 - 200 / zoom;
  expect(names(calls)).toEqual(['press', 'move', 'move']);
  expectPoint(movesOf(calls)[1], [x + 120 / zoom, y + 110 / zoom]);
  // the next move is in the zoomed view
  await moveTo(element, 140, 110);
  expectPoint(movesOf(calls)[2], [x + 140 / zoom, y + 110 / zoom]);
  await release(element, 140, 110);
  expect(names(calls).at(-1)).toBe('drop');
});

test('the wheel during a drag, at the pointer, zooms about it, and the page point under it stays', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 120, 110);
  // userEvent.wheel moves the pointer to the middle of the canvas, (200, 150), first
  await userEvent.wheel(element, { delta: { y: -100 } });
  const moves = movesOf(calls);
  expectPoint(moves.at(-2), [200, 150]);
  expectPoint(moves.at(-1), [200, 150]);
  // 10 pixels to the right of the middle is now 10 / 1.235 to the right on the page
  await moveTo(element, 210, 150);
  expectPoint(movesOf(calls).at(-1), [200 + 10 / 1.235, 150]);
  await release(element, 210, 150);
});

test('the wheel during a drag before the pointer has moved 4 pixels zooms, but does not call move', async () => {
  const { element, calls } = setup();
  await press(element, 200, 150);
  await userEvent.wheel(element, { delta: { y: -100 } });
  expect(names(calls)).toEqual(['press']);
  await release(element, 200, 150);
  expect(names(calls)).toEqual(['press', 'cancel', 'click']);
  // the zoom shrank the slop of the next press
  await press(element, 10, 10);
  const pressed = calls.at(-1) as Extract<Call, { name: 'press' }>;
  expect(pressed.slop).toBeCloseTo(2 / 1.235, 5);
  await release(element, 10, 10);
});

test('the wheel after Escape cancels a drag still zooms, but does not call move', async () => {
  const { element, calls } = setup();
  await press(element, 100, 100);
  await moveTo(element, 150, 120);
  await userEvent.keyboard('{Escape}');
  await userEvent.wheel(element, { delta: { y: -100 } });
  await release(element, 200, 150);
  expect(names(calls)).toEqual(['press', 'move', 'cancel']);
});

test('a press with keys that draw boxes never calls press', async () => {
  const { element, calls } = setup({ boxes: (keys) => keys.shiftKey });
  await userEvent.keyboard('{Shift>}');
  await press(element, 100, 100);
  await moveTo(element, 102, 101);
  await release(element, 102, 101);
  await userEvent.keyboard('{/Shift}');
  // the release clicks, as without a drag
  expect(names(calls)).toEqual(['click']);
});

test('a right-button press never calls press, and dragging with it pans', async () => {
  const { element, calls } = setup();
  await userEvent.pointer({ target: element, coords: { x: 100, y: 100 }, keys: '[MouseRight>]' });
  await moveTo(element, 140, 130);
  await userEvent.pointer({ target: element, coords: { x: 140, y: 130 }, keys: '[/MouseRight]' });
  expect(calls).toEqual([]);
  calls.length = 0;
  setDrags(false);
  // the view moved by (-40, -30), except on Macs and Linux, where the browser's menu opens at the press
  expectPoint(await pageAt(element, calls, 100, 100), navigator.userAgent.includes('Windows') ? [60, 70] : [100, 100]);
});

test('a press for which press returns undefined pans, and does not click', async () => {
  const { element, calls } = setup({ drags: false });
  await press(element, 100, 100);
  await moveTo(element, 120, 110);
  expect(element.style.cursor).toBe('grabbing');
  await release(element, 140, 130);
  expect(names(calls)).toEqual(['press']);
  calls.length = 0;
  // the view moved by (-40, -30)
  expectPoint(await pageAt(element, calls, 100, 100), [60, 70]);
});

/** Makes the press of the last canvas made return no drag. */
function setDrags(drags: boolean) {
  const { canvas } = made.at(-1)!, handler = canvas.pointer, press = handler.press!;
  canvas.pointer = { ...handler, press: (e, at, slop) => { const d = press(e, at, slop); return drags ? d : undefined; } };
}
