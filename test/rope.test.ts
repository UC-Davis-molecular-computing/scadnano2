// Rope select: what mainPointer's press, hover, click and keysReleased, and handleKey, do to the rope and to the real
// store. No canvas: the tests call them as the canvas would. Texts are measured with made-up letter sizes, since real
// ones need the browser.

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { dragging } from '../src/app/drags.svelte.ts';
import { handleKey } from '../src/app/keys.ts';
import { mainPointer } from '../src/app/mouse.ts';
import { cancelRope, rope } from '../src/app/rope.svelte.ts';
import { loadText } from '../src/app/files.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import { baseCenter, placeHelices, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { Design } from '../src/state/design.ts';
import type { EditMode } from '../src/state/editModes.ts';
import { partKey, type Part, type SelectMode } from '../src/state/parts.ts';
import type { Drag } from '../src/view/canvas.svelte.ts';
import { domainTexts, END_SIZE, sliceBarRect, type MainScene } from '../src/view/drawMain.ts';
import { partsInRope } from '../src/view/pick.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { textBox } from '../src/view/text.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

/** Every letter is half as wide as the font size. */
vi.mock('../src/view/fonts.ts', async (importOriginal) => {
  const fonts = await importOriginal<typeof import('../src/view/fonts.ts')>();
  const metrics = {
    advances: Array.from({ length: 95 }, () => 0.5),
    baselines: { alphabetic: 0, hanging: 0.7, ideographic: -0.2, 'text-before-edge': 0.9, central: 0.35, middle: 0.25 },
  };
  return { ...fonts, atlas: () => ({ width: 1, height: 1, pixels: new Uint8Array(4), metrics: { sans: metrics, sansBold: metrics, mono: metrics, helvetica: metrics } }) };
});

// ---- Designs. Every helix goes from 0 to 30.

/**
 * Helix 0: A forward from 0 to 6, B forward from 10 to 16, C forward from 20 to 26. Helix 1: D reverse from 20 to 0.
 * Helix 2: E forward from 0 to 8, crossing over to helix 3, back to 0.
 */
const plain: Design = createDesign({
  helices: createHelices(4, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [
    drawStrand(0, 0).to(6).build(),
    drawStrand(0, 10).to(16).build(),
    drawStrand(0, 20).to(26).build(),
    drawStrand(1, 20).to(0).build(),
    drawStrand(2, 0).to(8).cross(3).to(0).build(),
  ],
});
const strandAt = (helix: number, offset: number, forward = true): Part => ({ kind: 'strand', helix, forward, offset });
const [A, B, C, D, E] = [strandAt(0, 0), strandAt(0, 10), strandAt(0, 20), strandAt(1, 19, false), strandAt(2, 0)];

/** On helix 0, a scaffold from 0 to 6 and a staple from 10 to 16. */
const origami: Design = createDesign({
  helices: createHelices(1, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [drawStrand(0, 0).to(6).scaffold().build(), drawStrand(0, 10).to(16).build()],
});

/**
 * Helices 1 and 2 are in a group that is moved and tilted, with a strand forward on helix 1 from 2 to 10, with a deletion
 * at 4 and an insertion at 6, crossing over to helix 2, back to 2.
 */
const tilted: Design = createDesign({
  groups: new Map([
    ['default_group', createGroup({ grid: 'square', helicesViewOrder: [0] })],
    ['Tilted', createGroup({ grid: 'square', helicesViewOrder: [1, 2], position: { x: 0, y: 12, z: 9 }, pitch: 35 })],
  ]),
  helices: [
    { idx: 0, group: 'default_group', maxOffset: 30, gridPosition: { h: 0, v: 0 } },
    { idx: 1, group: 'Tilted', maxOffset: 30, gridPosition: { h: 0, v: 0 } },
    { idx: 2, group: 'Tilted', maxOffset: 30, gridPosition: { h: 0, v: 1 } },
  ],
  strands: [drawStrand(1, 2).to(10).deletions(4).insertions({ offset: 6, length: 2 }).cross(2).to(2).build()],
});

// ---- The pointer and the store

const current = (): MainScene => ({ design: app.state.design!, places: placeHelices(app.state.design!), settings });
const main = mainPointer(() => app.state.design ? current() : undefined, () => 'default_group');

interface Keys { readonly ctrl?: boolean; readonly meta?: boolean; readonly shift?: boolean }
const SHIFT: Keys = { shift: true }, CTRL: Keys = { ctrl: true }, META: Keys = { meta: true };
const event = ({ ctrl = false, meta = false, shift = false }: Keys = {}) =>
  ({ ctrlKey: ctrl, metaKey: meta, shiftKey: shift, altKey: false, button: 0 }) as unknown as PointerEvent;

/** A point `dx` to the right of the middle of a base and `dy` below it, in the coordinates of its group. */
const at = (helix: number, offset: number, forward = true, dx = 0, dy = 0): Point => {
  const place = current().places.get(helix)!, [x, y] = baseCenter(place.y, place.sizes.base, offset, forward);
  return place.placement.apply(x + dx, y + dy);
};
const circle = (helix: number): Point => {
  const place = current().places.get(helix)!, { base, helixDistance } = place.sizes;
  return place.placement.apply(-(2 * base + helixDistance / 2), place.y + base);
};
/** The corners of a rectangle from base `from` to base `to` of the forward row of a helix, with a margin. */
const around = (helix: number, from: number, to: number, margin = 12, toHelix = helix): Point[] => [
  at(helix, from, true, -margin, -margin), at(helix, to, true, margin, -margin),
  at(toHelix, to, toHelix === helix, margin, margin), at(toHelix, from, toHelix === helix, -margin, margin),
];

/** Presses the button, and releases it without moving, as the canvas does. It has nothing to click if the drag says so. */
function press(point: Point, keys: Keys, slop = 0): Drag {
  const drag = main.press!(event(keys), point, slop);
  expect(drag).toBeDefined();
  expect(drag!.clicks).toBe(false);
  drag!.cancel();
  return drag!;
}
const release = (): void => main.keysReleased!();
/** Draws a rope, none of whose corners is refused. */
function draw(corners: readonly Point[], keys: Keys = SHIFT): void {
  for (const corner of corners) press(corner, keys);
  expect(rope.corners.slice(-corners.length)).toEqual(corners);
  release();
}

const keys = (parts: Iterable<Part>): string[] => [...parts].map(partKey).sort();
const expectSelected = (...parts: Part[]): void => expect(keys(app.state.selection.values())).toEqual(keys(parts));
const kinds = (): string[] => [...app.state.selection.values()].map((part) => part.kind).sort();
const select = (...parts: Part[]): void => app.dispatch({ type: 'select', parts, how: 'only' });
function expectNoRope(): void {
  expect(rope.corners).toEqual([]);
  expect(rope.pointer).toBeUndefined();
  expect(rope.presses).toEqual([]);
  expect(rope.keys).toBeUndefined();
}

function start(design: Design, selectModes?: readonly SelectMode[], editModes: readonly EditMode[] = ['ropeSelect']): void {
  app.state = { ...INITIAL_STATE, editModes: new Set(editModes), ...(selectModes && { selectModes: new Set(selectModes) }) };
  app.dispatch({ type: 'loadDesign', design });
}

beforeEach(() => {
  Object.assign(settings, DEFAULT_VIEW_SETTINGS, { showDna: false, showModifications: false });
  dragging.preview = undefined;
  cancelRope();
  start(plain);
});

// Node has no DOM, so handleKey's `target instanceof Element` needs an Element.
let fakedElement = false;
beforeAll(() => {
  if (typeof globalThis.Element !== 'undefined') return;
  (globalThis as { Element?: unknown }).Element = class {};
  fakedElement = true;
});
afterAll(() => {
  if (fakedElement) delete (globalThis as { Element?: unknown }).Element;
});
const key = (name: string, shiftKey = false): boolean => handleKey({
  key: name, code: /^[a-z]$/i.test(name) ? `Key${name.toUpperCase()}` : name,
  ctrlKey: false, metaKey: false, shiftKey, altKey: false, repeat: false, target: null,
} as unknown as KeyboardEvent, 'default_group');

// ---- Drawing and selecting

describe('selecting with a rope', () => {
  test('Shift adds what is inside to the selection', () => {
    select(A, D);
    draw(around(0, 0, 16));
    expectSelected(A, B, D);
  });

  test.each([['Ctrl', CTRL], ['Cmd', META]])('%s toggles what is inside', (_, held) => {
    select(A, D);
    draw(around(0, 0, 16), held);
    expectSelected(B, D);
  });

  test('a rope around nothing leaves the selection as it is', () => {
    select(A);
    draw(around(0, 27, 29), CTRL);
    expectSelected(A);
  });

  test('a triangle is enough, and it does not select what is only in the rectangle around it', () => {
    // its long side, from above the right end of C to below the left end of A, goes through C
    draw([at(0, 0, true, -40, -12), at(0, 26, true, 40, -12), at(0, 0, true, -40, 40)]);
    expectSelected(A, B);
  });

  test('a concave rope does not select what is in its notch', () => {
    const [topLeft, topRight, bottomRight, bottomLeft] = around(0, 0, 26, 25) as [Point, Point, Point, Point];
    const notch = [at(0, 8, true, 0, -25), at(0, 8, true, 0, 12), at(0, 18, true, 0, 12), at(0, 18, true, 0, -25)];
    // in this order the rope never crosses itself on the way
    draw([bottomRight, bottomLeft, topLeft, ...notch, topRight]);
    expectSelected(A, C);
    // without the notch, B is inside too
    app.dispatch({ type: 'clearSelection' });
    draw([topLeft, topRight, bottomRight, bottomLeft]);
    expectSelected(A, B, C);
  });

  test('a notch that cuts through the middle of a domain keeps it out, though both its ends are inside', () => {
    const [topLeft, topRight, bottomRight, bottomLeft] = around(0, 0, 6, 25) as [Point, Point, Point, Point];
    draw([bottomRight, bottomLeft, topLeft, at(0, 2, true, 0, -25), at(0, 3, true, 0, 10), at(0, 4, true, 0, -25), topRight]);
    expectSelected();
  });

  test('the corners are the presses; where the pointer moves between them does not matter', () => {
    const corners = around(0, 0, 6);
    for (const corner of corners) {
      press(corner, SHIFT);
      main.hover!(at(3, 25), 0);
    }
    expect(rope.corners).toEqual(corners);
    release();
    expectSelected(A);
  });

  test('the rope is over once the keys are released: the next one starts anew', () => {
    draw(around(0, 0, 6));
    expectNoRope();
    release();
    expectSelected(A);
    draw(around(0, 10, 16), CTRL);
    expectSelected(A, B);
  });

  test('selecting is not an edit that can be undone', () => {
    draw(around(0, 0, 6));
    expect(app.state.undoRedo.undo).toEqual([]);
  });
});

describe('keys of the first press', () => {
  const drawWith = (first: Keys, others: Keys) => {
    around(0, 0, 16).forEach((corner, i) => press(corner, i === 0 ? first : others));
    release();
  };

  test('Shift first, then Ctrl: adds', () => {
    select(A);
    drawWith(SHIFT, CTRL);
    expectSelected(A, B);
  });

  test('Ctrl first, then Shift: toggles', () => {
    select(A);
    drawWith(CTRL, SHIFT);
    expectSelected(B);
  });

  test('Shift and Ctrl together toggle', () => {
    select(A);
    drawWith({ shift: true, ctrl: true }, SHIFT);
    expectSelected(B);
  });

  test('they also decide what presses that turn out to be clicks do', () => {
    select(A, B);
    press(at(0, 2), CTRL);
    press(at(0, 12), SHIFT);
    release();
    expectSelected();
  });
});

describe('presses', () => {
  test('a press selects nothing, and moving after it moves nothing but the next corner', () => {
    select(B);
    const before = app.state;
    const drag = main.press!(event(SHIFT), at(0, 2), 0)!;
    expect(rope.corners).toEqual([at(0, 2)]);
    drag.move(at(0, 5));
    expect(rope.pointer).toEqual(at(0, 5));
    expect(dragging.preview).toBeUndefined();
    drag.drop();
    expect(rope.corners).toEqual([at(0, 2)]);
    expect(app.state).toBe(before);
  });

  test('the pointer is where the next corner would be, and stays there when it leaves the view', () => {
    main.hover!(at(0, 1), 0);
    expect(rope.pointer).toBeUndefined();
    press(at(0, 2), SHIFT);
    expect(rope.pointer).toEqual(at(0, 2));
    main.hover!(at(1, 4), 0);
    expect(rope.pointer).toEqual(at(1, 4));
    main.hover!(undefined, 0);
    expect(rope.pointer).toEqual(at(1, 4));
  });

  test('a corner that would make the rope cross itself is refused, and the rope goes on without it', () => {
    const [a, b, c, d] = around(0, 0, 6) as [Point, Point, Point, Point];
    for (const corner of [a, b, c]) press(corner, SHIFT);
    // above the first edge, so the way there and back crosses it
    const above = at(0, 3, true, 0, -40);
    press(above, SHIFT);
    expect(rope.corners).toEqual([a, b, c]);
    expect(rope.pointer).toEqual(above);
    // the last corner again
    press(c, SHIFT);
    expect(rope.corners).toEqual([a, b, c]);
    press(d, SHIFT);
    expect(rope.corners).toEqual([a, b, c, d]);
    release();
    expectSelected(A);
  });

  test('presses that add no corner count as clicks too, if there is no polygon', () => {
    // three presses on one line, on A, B and C, which can't be corners of a polygon
    for (const offset of [2, 12, 22]) press(at(0, offset), SHIFT);
    expect(rope.corners).toEqual([at(0, 2), at(0, 12)]);
    release();
    expectSelected(A, B, C);
  });

  test('two presses with Ctrl on one point toggle twice', () => {
    for (let k = 0; k < 2; k++) press(at(0, 2), CTRL);
    release();
    expectSelected();
  });

  test('a second press within 4 pixels of the last corner adds none, so a shaky double click is still clicks', () => {
    const slop = 2;
    press(at(0, 2), SHIFT, slop);
    press(at(0, 2, true, 3, 2), SHIFT, slop);
    expect(rope.corners).toHaveLength(1);
    press(at(1, 5, false), SHIFT, slop);
    expect(rope.corners).toHaveLength(2);
    release();
    expectSelected(A, D);
  });

  test('the cursor is a crosshair with a key held, and no box is drawn', () => {
    for (const held of [SHIFT, CTRL, META]) {
      expect(main.crosshair!(event(held))).toBe(true);
      expect(main.boxes!(event(held))).toBe(false);
    }
    expect(main.crosshair!(event())).toBe(false);
  });

  test('a press on the slice bar adds a corner, and without keys drags the bar', () => {
    settings.showSliceBar = true;
    settings.sliceBarOffset = 3;
    const bar = sliceBarRect(current(), 'default_group')!;
    const middle = bar.place.placement.apply(bar.left + bar.width / 2, bar.top + bar.height / 2);
    press(middle, SHIFT);
    expect(rope.corners).toEqual([middle]);
    release();
    const drag = main.press!(event(), middle, 0);
    expect(drag).toBeDefined();
    drag!.move(at(0, 12));
    drag!.drop();
    expect(settings.sliceBarOffset).toBe(12);
    expectNoRope();
  });
});

describe('one or two presses are clicks', () => {
  test('one press with Shift adds the strand under it', () => {
    select(B);
    press(at(0, 2), SHIFT);
    expectSelected(B);
    release();
    expectSelected(A, B);
    expectNoRope();
  });

  test.each([['Ctrl', CTRL], ['Cmd', META]])('one press with %s toggles the strand under it, once', (_, held) => {
    press(at(0, 2), held);
    release();
    expectSelected(A);
    press(at(0, 2), held);
    release();
    expectSelected();
  });

  test('two presses click twice', () => {
    press(at(0, 2), SHIFT);
    press(at(1, 5, false), SHIFT);
    release();
    expectSelected(A, D);
    // on the same strand, Ctrl toggles it twice
    press(at(0, 2), CTRL);
    press(at(0, 4), CTRL);
    release();
    expectSelected(A, D);
  });

  test('presses over nothing change nothing', () => {
    select(A);
    press(at(0, 28), CTRL);
    press(at(1, 28), CTRL);
    release();
    expectSelected(A);
  });

  test('on a helix circle they select the helix: Shift adds it, Ctrl toggles it', () => {
    press(circle(1), SHIFT);
    expect([...app.state.selectedHelices]).toEqual([]);
    release();
    expect([...app.state.selectedHelices]).toEqual([1]);
    press(circle(1), CTRL);
    press(circle(2), CTRL);
    release();
    expect([...app.state.selectedHelices]).toEqual([2]);
  });

  test('they hit what is within the distance allowed when they were pressed', () => {
    const beside = at(0, 2, true, 0, 6);
    press(beside, SHIFT, 0);
    release();
    expectSelected();
    press(beside, SHIFT, 5);
    release();
    expectSelected(A);
  });
});

describe('dropping the rope', () => {
  const corners = () => around(0, 0, 6);

  test('Escape drops it and clears the selection, and releasing the keys then selects nothing', () => {
    select(B);
    for (const corner of corners()) press(corner, SHIFT);
    // Shift is still held
    expect(key('Escape', true)).toBe(true);
    expectNoRope();
    release();
    expectSelected();
  });

  test('after Escape, with the key still held, a press starts a new rope', () => {
    for (const corner of around(0, 10, 16)) press(corner, CTRL);
    key('Escape');
    draw(corners());
    expectSelected(A);
  });

  test.each([['off with r', 'r'], ['over to select with s', 's'], ['over to the pencil with p', 'p']])('turning the mode %s drops it', (_, letter) => {
    for (const corner of corners()) press(corner, SHIFT);
    expect(key(letter)).toBe(true);
    expect(app.state.editModes.has('ropeSelect')).toBe(false);
    expectNoRope();
    release();
    expectSelected();
  });

  test('turning the mode off and on again does not bring back a press', () => {
    press(at(0, 2), SHIFT);
    key('r');
    key('r');
    expect(app.state.editModes.has('ropeSelect')).toBe(true);
    release();
    expectSelected();
  });

  test('other changes to the state keep it', () => {
    const [first, ...others] = corners();
    press(first!, SHIFT);
    select(B);
    app.dispatch({ type: 'toggleSelectMode', mode: 'domain' });
    app.dispatch({ type: 'toggleSelectMode', mode: 'strand' });
    expect(rope.corners).toEqual([first]);
    draw(others);
    expect(keys(app.state.selection.values())).toContain(partKey(A));
  });

  test('loading a file drops it', () => {
    for (const corner of corners()) press(corner, SHIFT);
    loadText(JSON.stringify({ grid: 'square', helices: [{ grid_position: [0, 0], max_offset: 10 }], strands: [] }), 'other.sc');
    expect(app.state.design!.helices.size).toBe(1);
    expectNoRope();
  });

  test('without keys, presses drag and clicks select, as in the select mode', () => {
    const drag = main.press!(event(), at(0, 2), 0)!;
    expect(drag.clicks).not.toBe(false);
    expectNoRope();
    drag.move(at(0, 3));
    expect(dragging.preview).toBeDefined();
    drag.cancel();
    main.click!(event(), at(0, 12), 0);
    expectSelected(B);
  });
});

test.each<EditMode>(['select', 'nick', 'pencil', 'moveGroup'])('in the %s mode, presses with keys held draw no rope', (mode) => {
  start(plain, undefined, [mode]);
  for (const held of [SHIFT, CTRL, META]) {
    expect(main.boxes!(event(held))).toBe(mode === 'select');
    // there it is for moving the group
    expect(main.crosshair!(event(held))).toBe(mode === 'moveGroup');
    for (const corner of around(0, 0, 6)) expect(main.press!(event(held), corner, 0)?.clicks).not.toBe(false);
    main.hover!(at(0, 3), 0);
    expectNoRope();
    release();
    expectSelected();
  }
});

test('in the select mode, clicks with Shift and Ctrl still select', () => {
  start(plain, undefined, ['select']);
  main.click!(event(SHIFT), at(0, 2), 0);
  main.click!(event(SHIFT), at(0, 12), 0);
  expectSelected(A, B);
  main.click!(event(CTRL), at(0, 2), 0);
  expectSelected(B);
});

// ---- What is found

describe('what a rope selects', () => {
  test('a strand only if all of it is inside', () => {
    draw(around(2, 0, 8));
    expectSelected();
    draw(around(2, 0, 8, 20, 3));
    expectSelected(E);
  });

  test('only the parts that the select modes allow', () => {
    start(plain, ['domain']);
    draw(around(2, 0, 8));
    expectSelected({ ...E, kind: 'domain' });
    start(plain, ['strandEnd5p', 'domainEnd3p']);
    draw(around(2, 0, 8, 20, 3));
    expectSelected({ ...E, kind: 'strandEnd5p' }, { ...E, kind: 'domainEnd3p', offset: 7 });
    start(plain, ['crossover']);
    draw(around(2, 6, 8, 20, 3));
    expectSelected({ ...E, kind: 'crossover', offset: 7 });
  });

  // called directly, as the store also leaves out parts that the select modes don't allow
  test.each<[SelectMode[], Part[]]>([
    [['strand'], [E]],
    [['domain'], [{ ...E, kind: 'domain' }, { ...E, kind: 'domain', helix: 3, forward: false, offset: 7 }]],
    [['strandEnd5p'], [{ ...E, kind: 'strandEnd5p' }]],
    [['strand', 'crossover'], [E, { ...E, kind: 'crossover', offset: 7 }]],
    [[], []],
  ])('partsInRope returns only parts in the modes %j', (modes, expected) => {
    for (const intersect of [false, true]) {
      expect(keys(partsInRope(current(), plain.strands, around(2, 0, 8, 20, 3), new Set(modes), intersect))).toEqual(keys(expected));
    }
  });

  test('a strand with its name: not if the rope cuts through the name', () => {
    const named = { ...plain, strands: [drawStrand(0, 0).to(6).name('name').build()] };
    start(named);
    // over the strand, and through the letters above it
    const low = around(0, 0, 6, 12);
    draw(low);
    expectSelected(A);
    app.dispatch({ type: 'clearSelection' });
    settings.showStrandNames = true;
    const t = domainTexts(current(), named.strands[0]!)[0]!, box = textBox(t.str, ...t.at, t.style, { angle: t.angle, dy: t.dy });
    expect(box.y - box.halfHeight).toBeLessThan(low[0]![1]);
    expect(box.y + box.halfHeight).toBeGreaterThan(low[0]![1]);
    draw(low);
    expectSelected();
    draw(around(0, 0, 6, 40));
    expectSelected(A);
  });

  test('a name is not part of a domain', () => {
    start({ ...plain, strands: [drawStrand(0, 0).to(6).name('name').build()] }, ['domain']);
    settings.showStrandNames = true;
    draw(around(0, 0, 6, 12));
    expect(kinds()).toEqual(['domain']);
  });
});

describe('in an origami', () => {
  const scaffold = strandAt(0, 0), staple = strandAt(0, 10);
  test.each<[string, SelectMode[], Part[]]>([
    ['scaffold and staple', ['scaffold', 'staple'], [scaffold, staple]],
    ['only scaffold', ['scaffold'], [scaffold]],
    ['only staple', ['staple'], [staple]],
    ['neither', [], []],
  ])('%s: only those strands, and their parts, are selected', (_, modes, expected) => {
    start(origami, ['strand', ...modes]);
    draw(around(0, 0, 16));
    expectSelected(...expected);
    start(origami, ['domain', ...modes]);
    draw(around(0, 0, 16));
    expectSelected(...expected.map((part) => ({ ...part, kind: 'domain' as const })));
  });
});

describe('a helix group that is moved and tilted (scadnano#1221)', () => {
  test.each<[string, SelectMode[], Part['kind'][]]>([
    ['the strand', ['strand'], ['strand']],
    ['domains', ['domain'], ['domain', 'domain']],
    ['ends', ['strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p'], ['domainEnd3p', 'domainEnd5p', 'strandEnd3p', 'strandEnd5p']],
    ['the crossover', ['crossover'], ['crossover']],
    ['the insertion and the deletion', ['insertion', 'deletion'], ['deletion', 'insertion']],
  ])('%s: found where they are drawn, and not where they would be without the move', (_, modes, expected) => {
    start(tilted, modes);
    const corners = around(1, 2, 9, 30, 2), { placement } = current().places.get(1)!;
    draw(corners.map(([x, y]) => placement.unapply(x, y)));
    expect(kinds()).toEqual([]);
    draw(corners);
    expect(kinds()).toEqual(expected);
  });

  test('a rope along the tilted helix takes only what is on it', () => {
    start(tilted, ['domain']);
    draw(around(1, 2, 9, 8));
    expectSelected({ kind: 'domain', helix: 1, forward: true, offset: 2 });
  });

  test('one press is a click where the part is drawn', () => {
    start(tilted, ['domain']);
    press(at(2, 5, false), SHIFT);
    release();
    expectSelected({ kind: 'domain', helix: 2, forward: false, offset: 9 });
  });
});

describe('selectionBoxIntersection', () => {
  /** Around the right end of A and the left end of B. */
  const across = () => around(0, 4, 12, 0).map(([x, y], i): Point => [x, y + (i < 2 ? -12 : 12)]);

  test('off, a rope selects only what is entirely inside; on, also what is partly inside', () => {
    draw(across());
    expectSelected();
    settings.selectionBoxIntersection = true;
    draw(across());
    expectSelected(A, B);
    draw(around(0, 4, 26), CTRL);
    expectSelected(C);
  });

  test('on, a rope selects a domain that it is entirely within, or that goes through it', () => {
    settings.selectionBoxIntersection = true;
    // smaller than the width of the line
    draw([at(0, 3, true, -1, -1), at(0, 3, true, 1, -1), at(0, 3, true, 0, 1)]);
    expectSelected(A);
    draw([at(1, 5, false, -3, -9), at(1, 5, false, 3, -9), at(1, 5, false, 3, 9), at(1, 5, false, -3, 9)]);
    expectSelected(A, D);
  });

  test('on, what is in the notch of a concave rope is still not selected', () => {
    settings.selectionBoxIntersection = true;
    const [topLeft, topRight, bottomRight, bottomLeft] = around(0, 0, 26, 25) as [Point, Point, Point, Point];
    draw([bottomRight, bottomLeft, topLeft, at(0, 8, true, 0, -25), at(0, 8, true, 0, 12), at(0, 18, true, 0, 12), at(0, 18, true, 0, -25), topRight]);
    expectSelected(A, C);
  });

  test("on, a rope over only a strand's name selects the strand, but not its domain", () => {
    const named = { ...plain, strands: [drawStrand(0, 0).to(6).name('name').build()] };
    settings.selectionBoxIntersection = true;
    settings.showStrandNames = true;
    for (const [mode, expected] of [['strand', ['strand']], ['domain', []]] as const) {
      start(named, [mode]);
      const t = domainTexts(current(), named.strands[0]!)[0]!, { x, y } = textBox(t.str, ...t.at, t.style, { angle: t.angle, dy: t.dy });
      draw([[x - 2, y - 2], [x + 2, y - 2], [x, y + 2]]);
      expect(kinds()).toEqual(expected);
    }
  });

  test('it does the same for a selection box, in the select mode', () => {
    start(plain, undefined, ['select']);
    const [topLeft, , bottomRight] = across() as [Point, Point, Point];
    const box = { left: topLeft[0], top: topLeft[1], right: bottomRight[0], bottom: bottomRight[1] };
    main.box!(box, event(SHIFT));
    expectSelected();
    settings.selectionBoxIntersection = true;
    main.box!(box, event(SHIFT));
    expectSelected(A, B);
    main.box!({ ...box, right: at(0, 8)[0] }, event(CTRL));
    expectSelected(B);
  });

  /** A triangle from the left of A, whose tip is inside the left side of the square at A's 5' end. */
  const tipInEnd = (): Point[] => {
    const inside = -END_SIZE / 2 + 2;
    return [at(0, 0, true, inside, 0), at(0, 0, true, -40, 10), at(0, 0, true, -40, -10)];
  };

  test("on, a rope whose first corner is inside the square of a 5' end selects the end", () => {
    settings.selectionBoxIntersection = true;
    start(plain, ['strandEnd5p']);
    draw(tipInEnd());
    expectSelected({ ...A, kind: 'strandEnd5p' });
  });

  // Found in review: the last edge of a shape, here the left side of the square, was not tested.
  test("on, a rope with another corner inside the square of a 5' end selects the end too", () => {
    settings.selectionBoxIntersection = true;
    start(plain, ['strandEnd5p']);
    const [tip, ...others] = tipInEnd();
    draw([...others, tip!]);
    expectSelected({ ...A, kind: 'strandEnd5p' });
  });

  // The same, with the setting off: the notch goes into the square through its left side.
  test("off, a rope with a notch into the square of a 5' end does not select the end", () => {
    start(plain, ['strandEnd5p']);
    const [tip, below, above] = tipInEnd() as [Point, Point, Point];
    const [topLeft, topRight, bottomRight, bottomLeft] = around(0, 0, 3, 40) as [Point, Point, Point, Point];
    draw([topLeft, topRight, bottomRight, bottomLeft, below, tip, above]);
    expect(kinds()).toEqual([]);
  });

  // Found in review: clicks also hit an insertion in the squares around its base and its number, where nothing is drawn.
  test('on, a rope beside the loop of an insertion, touching nothing drawn for it, does not select it', () => {
    settings.selectionBoxIntersection = true;
    start({ ...plain, strands: [drawStrand(0, 0).to(6).insertions({ offset: 3, length: 1 }).build()] }, ['insertion']);
    draw([at(0, 3, true, 3, 3), at(0, 3, true, 4.5, 3), at(0, 3, true, 4.5, 4.5)]);
    expect(kinds()).toEqual([]);
  });
});
