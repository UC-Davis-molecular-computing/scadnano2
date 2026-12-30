// What LayerCanvas does for the rope select mode: the crosshair cursor, telling the handler when Shift, Ctrl and Cmd are
// released, and presses that do not click. Driven by real pointer and key input in Chrome.

import { afterEach, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { LayerCanvas, type Drag, type Keys } from '../src/view/canvas.svelte.ts';
import { SIDE_LAYERS } from '../src/view/style.ts';

type Call = 'press' | 'click' | 'move' | 'drop' | 'cancel' | 'keysReleased';

const made: { canvas: LayerCanvas<keyof typeof SIDE_LAYERS>; div: HTMLDivElement }[] = [];

const withKeys = (keys: Keys) => keys.shiftKey || keys.ctrlKey || keys.metaKey;

/**
 * A 400 by 300 canvas with a handler that records its calls. As in the rope select mode, the cursor is a crosshair with
 * Shift, Ctrl or Cmd held, and a press then returns a drag, whose `clicks` is left out if not given.
 */
function setup(clicks?: boolean) {
  const div = document.createElement('div');
  Object.assign(div.style, { position: 'fixed', left: '50px', top: '40px', width: '400px', height: '300px', zIndex: '1000' });
  document.body.append(div);
  const canvas = new LayerCanvas(div, SIDE_LAYERS);
  const calls: Call[] = [];
  const drag: Drag = {
    move: () => { calls.push('move'); },
    drop: () => { calls.push('drop'); },
    cancel: () => { calls.push('cancel'); },
    ...(clicks !== undefined && { clicks }),
  };
  canvas.pointer = {
    crosshair: withKeys,
    press: (e) => { calls.push('press'); return withKeys(e) ? drag : undefined; },
    click: () => { calls.push('click'); },
    keysReleased: () => { calls.push('keysReleased'); },
  };
  made.push({ canvas, div });
  return { canvas, element: div.querySelector('canvas')!, calls };
}

afterEach(async () => {
  await userEvent.cleanup();
  for (const { canvas, div } of made.splice(0)) { canvas.destroy(); div.remove(); }
});

/** Pointer actions at offsets from the canvas's top left. */
const press = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[MouseLeft>]' });
const moveTo = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y } });
const release = (target: Element, x: number, y: number) => userEvent.pointer({ target, coords: { x, y }, keys: '[/MouseLeft]' });

const releases = (calls: readonly Call[]) => calls.filter((c) => c === 'keysReleased').length;

test.each(['Shift', 'Control', 'Meta'])('the cursor is a crosshair while %s is held, if the handler says so', async (key) => {
  const { element } = setup();
  await userEvent.hover(element);
  expect(element.style.cursor).toBe('grab');
  await userEvent.keyboard(`{${key}>}`);
  expect(element.style.cursor).toBe('crosshair');
  await userEvent.keyboard(`{/${key}}`);
  expect(element.style.cursor).toBe('grab');
});

test('the cursor stays a crosshair during a press with a key held, while moving, and after the release', async () => {
  const { element } = setup(false);
  await userEvent.keyboard('{Shift>}');
  await press(element, 100, 100);
  expect(element.style.cursor).toBe('crosshair');
  await moveTo(element, 150, 120);
  expect(element.style.cursor).toBe('crosshair');
  await release(element, 150, 120);
  expect(element.style.cursor).toBe('crosshair');
  await userEvent.keyboard('{/Shift}');
  expect(element.style.cursor).toBe('grab');
});

test('during a press without keys that pans, the cursor is the grabbing hand', async () => {
  const { element } = setup();
  await press(element, 100, 100);
  expect(element.style.cursor).toBe('grabbing');
  await release(element, 100, 100);
  expect(element.style.cursor).toBe('grab');
});

test('keysReleased is called when Shift is released, not when it is pressed', async () => {
  const { calls } = setup();
  await userEvent.keyboard('{Shift>}');
  expect(calls).toEqual([]);
  await userEvent.keyboard('{/Shift}');
  expect(calls).toEqual(['keysReleased']);
});

test.each([
  ['Shift', 'Control', 'Meta'], ['Control', 'Meta', 'Shift'], ['Meta', 'Shift', 'Control'],
])('with Shift, Ctrl and Cmd held, keysReleased is called only when the last is released: %s, %s, then %s', async (first, second, last) => {
  const { calls } = setup();
  await userEvent.keyboard('{Shift>}{Control>}{Meta>}');
  await userEvent.keyboard(`{/${first}}`);
  expect(calls).toEqual([]);
  await userEvent.keyboard(`{/${second}}`);
  expect(calls).toEqual([]);
  await userEvent.keyboard(`{/${last}}`);
  expect(calls).toEqual(['keysReleased']);
});

test('pressing a key with no Shift, Ctrl or Cmd held does not call keysReleased', async () => {
  const { calls } = setup();
  await userEvent.keyboard('{x>}');
  expect(calls).toEqual([]);
});

test('releasing another key while Shift is held does not call keysReleased', async () => {
  const { calls } = setup();
  await userEvent.keyboard('{Shift>}');
  await userEvent.keyboard('{Alt>}{/Alt}');
  await userEvent.keyboard('x');
  expect(calls).toEqual([]);
  await userEvent.keyboard('{/Shift}');
  expect(releases(calls)).toBe(1);
});

test('keysReleased is called when the window loses the focus, even with a key still held', async () => {
  const { element, calls } = setup();
  await userEvent.hover(element);
  await userEvent.keyboard('{Shift>}');
  // Playwright can't take the focus from the page, so the blur is dispatched.
  window.dispatchEvent(new FocusEvent('blur'));
  expect(calls).toEqual(['keysReleased']);
  expect(element.style.cursor).toBe('grab');
});

test.each(['pointermove', 'pointerdown'])('if the release of a key is missed, keysReleased is called at the next %s without keys, once', (type) => {
  const { element, calls } = setup(false);
  const send = (t: string, shiftKey: boolean) =>
    element.dispatchEvent(new PointerEvent(t, { clientX: 100, clientY: 100, pointerId: 9, button: 0, shiftKey, bubbles: true }));
  send('pointermove', true);
  expect(releases(calls)).toBe(0);
  send(type, false);
  expect(calls[0]).toBe('keysReleased');
  send('pointermove', false);
  expect(releases(calls)).toBe(1);
});

test('on a Mac, where Ctrl+click also asks for a menu, it opens none where it draws a rope', () => {
  const { canvas, element } = setup(false);
  let menus = 0;
  canvas.pointer = { ...canvas.pointer, menu: () => { menus++; return true; } };
  const press = (ctrlKey: boolean) => element.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, button: 0, ctrlKey, bubbles: true }));
  const ask = (ctrlKey: boolean) => element.dispatchEvent(new MouseEvent('contextmenu', { ctrlKey, bubbles: true, cancelable: true }));
  press(true);
  expect(ask(true)).toBe(false);
  expect(menus).toBe(0);
  element.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, button: 0, ctrlKey: true, bubbles: true }));
  // a right click with Ctrl held, on Windows
  expect(ask(true)).toBe(false);
  expect(menus).toBe(1);
});

test('the wheel zooms with Shift held too, where Chrome turns it sideways', () => {
  const { canvas, element } = setup();
  const slops: number[] = [];
  canvas.pointer = { hover: (_, slop) => { slops.push(slop); } };
  element.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, clientY: 100, bubbles: true }));
  element.dispatchEvent(new WheelEvent('wheel', { deltaX: -100, shiftKey: true, clientX: 100, clientY: 100, bubbles: true, cancelable: true }));
  expect(slops.at(-1)! * 1.235).toBeCloseTo(slops[0]!, 5);
  const before = slops.at(-1);
  element.dispatchEvent(new WheelEvent('wheel', { deltaX: -100, clientX: 100, clientY: 100, bubbles: true, cancelable: true }));
  expect(slops.at(-1)).toBe(before);
});

test('leaving the window during a press cancels it before keysReleased, and the release then does nothing', async () => {
  const { element, calls } = setup(false);
  await userEvent.keyboard('{Shift>}');
  await press(element, 100, 100);
  window.dispatchEvent(new FocusEvent('blur'));
  expect(calls).toEqual(['press', 'cancel', 'keysReleased']);
  await release(element, 100, 100);
  expect(calls).toEqual(['press', 'cancel', 'keysReleased']);
});

test('after destroy, releasing a key or leaving the window does not call keysReleased', () => {
  const { canvas, calls } = setup();
  const holdShift = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
  holdShift();
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
  expect(releases(calls)).toBe(1);
  holdShift();
  canvas.destroy();
  made.splice(made.findIndex((m) => m.canvas === canvas), 1)[0]!.div.remove();
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
  window.dispatchEvent(new FocusEvent('blur'));
  expect(releases(calls)).toBe(1);
});

test('a press whose drag has clicks: false does not click when released without moving', async () => {
  const { element, calls } = setup(false);
  await userEvent.keyboard('{Shift>}');
  await press(element, 100, 100);
  await release(element, 100, 100);
  expect(calls).toEqual(['press', 'cancel']);
});

test('a drag with clicks: false still moves and drops', async () => {
  const { element, calls } = setup(false);
  await userEvent.keyboard('{Shift>}');
  await press(element, 100, 100);
  await moveTo(element, 150, 120);
  await release(element, 150, 120);
  // Playwright can move the pointer again before releasing
  expect([...new Set(calls)]).toEqual(['press', 'move', 'drop']);
});

test.each([undefined, true])('a press whose drag has clicks: %s clicks when released without moving', async (clicks) => {
  const { element, calls } = setup(clicks);
  await userEvent.keyboard('{Shift>}');
  await press(element, 100, 100);
  await release(element, 100, 100);
  expect(calls).toEqual(['press', 'cancel', 'click']);
});

test('if the key is released before the button, a press with clicks: false does not become a click', async () => {
  const { element, calls } = setup(false);
  await userEvent.keyboard('{Shift>}');
  await press(element, 100, 100);
  await userEvent.keyboard('{/Shift}');
  expect(calls).toEqual(['press', 'keysReleased']);
  await release(element, 100, 100);
  expect(calls).toEqual(['press', 'keysReleased', 'cancel']);
  // the next press, without keys, clicks as usual
  await press(element, 100, 100);
  await release(element, 100, 100);
  expect(calls.slice(3)).toEqual(['press', 'click']);
});
