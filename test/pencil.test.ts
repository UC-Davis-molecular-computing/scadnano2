// The pencil: what mainPointer and sidePointer do in the pencil edit mode to the real store, the preview and the
// pencil's own state, for drawing strands, drawing crossovers between ends, moving crossovers and loopouts, the faint
// crossovers between helices next to each other, and adding and removing helices in the side view. No canvas: the tests
// call press, move, drop, click and hover as the canvas would.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Action } from '../src/actions.ts';
import { dragging } from '../src/app/drags.svelte.ts';
import { handleKey } from '../src/app/keys.ts';
import { mainPointer, sidePointer } from '../src/app/mouse.ts';
import { cancelPencil, pencil, pencilPreview, verticalCrossoverAt, verticalCrossovers } from '../src/app/pencil.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import type { Cubic } from '../src/geometry/curves.ts';
import { baseCenter, geometryOfGroup, NM_TO_SVG, placeHelices, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { STAPLE_COLORS, type Design, type Domain, type Grid, type HelixGroup, type Strand } from '../src/state/design.ts';
import type { EditMode } from '../src/state/editModes.ts';
import { helixPosition, type DomainEnd } from '../src/state/queries.ts';
import type { Drag } from '../src/view/canvas.svelte.ts';
import { crossoverCurve, extensionEnds, type MainScene } from '../src/view/drawMain.ts';
import { newHelixSpot, sideCircles } from '../src/view/drawSide.ts';
import { addressUnder, curveDistance } from '../src/view/pick.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { rgb } from '../src/view/style.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

// ---- Designs

/**
 * Helix 0: A forward from 0 to 10, and B forward from 14 to 20; its reverse row is empty. Helix 1: C reverse from 20 to 0.
 * Helix 2: D forward from 0 to 8 with an extension at its 3' end. Every helix goes from 0 to 30.
 */
const rows: Design = createDesign({
  helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [
    drawStrand(0, 0).to(10).build(),
    drawStrand(0, 14).to(20).build(),
    drawStrand(1, 20).to(0).build(),
    drawStrand(2, 0).to(8).extension(5).build(),
  ],
});

/**
 * Ends, with no faint crossovers between them. Every helix goes from 0 to 30.
 * - P on helix 0, forward from 2 to 8: 5' end at 2, 3' end at 7.
 * - Q on helix 1, forward from 12 to 18: 5' end at 12, 3' end at 17.
 * - R on helix 2, reverse from 20 to 25: 5' end at 24, 3' end at 20.
 * - S on helix 3, forward from 2 to 8, crossing over to helix 4, reverse from 4 to 8: 3' end at 4 on helix 4.
 * - T on helix 5, forward from 2 to 8, a loopout of 3 bases, then helix 6 reverse from 4 to 8.
 * - U on helix 7, forward from 2 to 8, with an extension of 5 bases at its 3' end.
 */
const ends: Design = createDesign({
  helices: createHelices(8, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [
    drawStrand(0, 2).to(8).build(),
    drawStrand(1, 12).to(18).build(),
    drawStrand(2, 25).to(20).build(),
    drawStrand(3, 2).to(8).cross(4).to(4).build(),
    drawStrand(5, 2).to(8).loopout(6, 3).to(4).build(),
    drawStrand(7, 2).to(8).extension(5).build(),
  ],
});
const [P, Q, , S, T, U] = [0, 1, 2, 3, 4, 5];

/**
 * Ends on helices next to each other. Every helix goes from 0 to 30.
 * - V on helix 0 forward from 5 to 10 (5' end at 5), and W on helix 1 reverse from 5 to 9 (3' end at 5, 5' end at 8).
 * - X on helix 2 forward from 3 to 9 (3' end at 8).
 * - Z on helix 2 forward from 15 to 21 (5' end at 15, 3' end at 20), and Y on helix 3 reverse from 15 to 21 (5' end at 20,
 *   3' end at 15).
 * - Ext on helix 4 reverse from 3 to 9 with an extension at its 5' end, whose first domain has its 5' end at 8, and E2 on
 *   helix 5 forward from 2 to 9, whose 3' end is at 8.
 * - F on helix 4 forward from 20 to 26 with an extension at its 3' end, whose last domain has its 3' end at 25, and E3 on
 *   helix 5 reverse from 22 to 26, whose 5' end is at 25.
 * - G, circular, on helix 0 reverse from 20 to 26 (5' end at 25) and helix 1 forward from 20 to 26 (3' end at 25), and H
 *   on helix 2 reverse from 22 to 26, whose 5' end is at 25, across from G's 3' end.
 * - K, circular, on helix 3 reverse from 24 to 29 (5' end at 28), and L on helix 4 forward from 27 to 29, whose 3' end is
 *   at 28, across from K's 5' end.
 */
const adjacent: Design = createDesign({
  helices: createHelices(6, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [
    drawStrand(0, 5).to(10).build(), // V
    drawStrand(1, 9).to(5).build(), // W
    drawStrand(2, 3).to(9).build(), // X
    drawStrand(2, 15).to(21).build(), // Z
    drawStrand(3, 21).to(15).build(), // Y
    drawStrand(4, 9).extension(3).to(3).build(), // Ext
    drawStrand(5, 2).to(9).build(), // E2
    drawStrand(4, 20).to(26).extension(4).build(), // F
    drawStrand(5, 26).to(22).build(), // E3
    drawStrand(0, 26).to(20).cross(1).to(26).circular().build(), // G
    drawStrand(2, 26).to(22).build(), // H
    drawStrand(3, 29).to(24).circular().build(), // K
    drawStrand(4, 27).to(29).build(), // L
  ].map((strand, i) => ({ ...strand, color: STAPLE_COLORS[i]! })),
});
const [V, Y] = [0, 4];

const end = (helix: number, offset: number, forward: boolean, is5p: boolean): DomainEnd => ({ helix, offset, forward, is5p });

/** A group of helices at grid positions, or at positions with no grid. */
function sideDesign(grid: Grid, cells: readonly (readonly [number, number])[], strands: Strand[] = []): Design {
  const geometry = createDesign({}).geometry, distance = 2 * geometry.helixRadius + geometry.interHelixGap;
  return createDesign({
    groups: new Map([['default_group', createGroup({ grid, helicesViewOrder: cells.map((_, idx) => idx) })]]),
    helices: cells.map(([h, v], idx) => ({
      idx, group: 'default_group', maxOffset: 30,
      ...(grid === 'none' ? { position: { x: h * distance, y: v * distance, z: 0 } } : { gridPosition: { h, v } }),
    })),
    strands,
  });
}

// ---- The pointer and the store

const current = (): MainScene => ({ design: app.state.design!, places: placeHelices(app.state.design!), settings });
const main = mainPointer(() => app.state.design ? current() : undefined, () => 'default_group');
const side = sidePointer(() => 'default_group');

interface Keys { readonly ctrl?: boolean; readonly shift?: boolean }
const event = ({ ctrl = false, shift = false }: Keys = {}) =>
  ({ ctrlKey: ctrl, metaKey: false, shiftKey: shift, button: 0 }) as unknown as PointerEvent;

/** The middle of a base, on the page. */
const at = (helix: number, offset: number, forward: boolean): Point => {
  const place = current().places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
};
/** The point of a curve a fraction `t` along it. */
const along = ([p0, p1, p2, p3]: Cubic, t: number): Point => {
  const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
};
/** The point of a curve halfway along it. */
const middle = (curve: Cubic): Point => along(curve, 0.5);
/** The points of a curve, a tenth apart, that are over a row of a helix with no domain at that base. */
const overEmptyRows = (curve: Cubic): Point[] => Array.from({ length: 9 }, (_, k) => along(curve, (k + 1) / 10)).filter((p) => {
  const address = addressUnder(current().places.values(), p);
  return address && !strands().some((strand) => domainsOf(strand).some((d) =>
    d.helix === address.helix && d.forward === address.forward && d.start <= address.offset && address.offset < d.end));
});

const press = (point: Point, slop = 0): Drag | undefined => main.press!(event({}), point, slop);
const click = (point: Point, keys: Keys = {}): void => main.click!(event(keys), point, 0);
const hover = (point: Point | undefined): unknown => main.hover!(point, 0);
const sideClick = (point: Point, keys: Keys = {}): void => side.click!(event(keys), point, 0);

const strands = (): readonly Strand[] => app.state.design!.strands;
const domainsOf = (strand: Strand): Domain[] => strand.substrands.filter((ss): ss is Domain => ss.type === 'domain');
const shape = (strand: Strand): [number, boolean, number, number][] =>
  domainsOf(strand).map(({ helix, forward, start, end }) => [helix, forward, start, end]);
const undoCount = (): number => app.state.undoRedo.undo.length;

/** The edit actions dispatched from now on; the store still does them. */
function watchDispatch(): Action[] {
  const actions: Action[] = [];
  const dispatch = app.dispatch.bind(app);
  vi.spyOn(app, 'dispatch').mockImplementation((action: Action) => {
    actions.push(action);
    dispatch(action);
  });
  return actions;
}

function start(design: Design, editModes: readonly EditMode[] = ['pencil'], selectedHelices?: readonly number[]): void {
  app.state = { ...INITIAL_STATE, editModes: new Set(editModes), ...(selectedHelices && { selectedHelices: new Set(selectedHelices) }) };
  app.dispatch({ type: 'loadDesign', design });
}

beforeEach(() => {
  Object.assign(settings, DEFAULT_VIEW_SETTINGS, {
    showModifications: false, showStrandNames: false, showStrandLabels: false, showDomainNames: false, showDomainLabels: false,
  });
  dragging.preview = undefined;
  cancelPencil();
  pencil.pointer = undefined;
  pencil.lastPointer = undefined;
  pencil.side = undefined;
  pencil.slop = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---- Keys

/** Node has no DOM, so handleKey's `target instanceof Element` needs an Element. */
let fakedElement = false;
beforeAll(() => {
  if (typeof globalThis.Element !== 'undefined') return;
  (globalThis as { Element?: unknown }).Element = class {};
  fakedElement = true;
});
afterAll(() => {
  if (fakedElement) delete (globalThis as { Element?: unknown }).Element;
});

const keyEvent = (key: string): KeyboardEvent => ({
  key, code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key,
  ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null,
}) as unknown as KeyboardEvent;

// ---- Drawing a strand

describe('drawing a strand', () => {
  beforeEach(() => start(rows));

  const preview = (): [number, boolean, number, number][][] => dragging.preview!.strands!.map(shape);

  test('a press on an empty row starts a strand, whose preview goes from the pressed base to the base under the pointer', () => {
    const color = STAPLE_COLORS[app.state.nextStapleColor]!;
    const d = press(at(0, 5, false));
    expect(d).toBeDefined();
    d!.move(at(0, 9, false));
    expect(preview()).toEqual([[[0, false, 5, 10]]]);
    expect(dragging.preview!.strands![0]!.color).toBe(color);
    expect(dragging.preview!.allowed).toBe(true);
    d!.move(at(0, 2, false));
    expect(preview()).toEqual([[[0, false, 2, 6]]]);
    d!.cancel();
    expect(dragging.preview).toBeUndefined();
    expect(strands()).toHaveLength(4);
  });

  test('the drop adds one strand in one undo step, in the color of the preview, and takes up that color', () => {
    const next = app.state.nextStapleColor, color = STAPLE_COLORS[next]!;
    const d = press(at(0, 5, false))!;
    d.move(at(0, 12, false));
    d.drop();
    expect(dragging.preview).toBeUndefined();
    expect(strands()).toHaveLength(5);
    const added = strands().find((strand) => !rows.strands.includes(strand))!;
    expect(shape(added)).toEqual([[0, false, 5, 13]]);
    expect(added.color).toBe(color);
    expect(undoCount()).toBe(1);
    expect(app.state.nextStapleColor).toBe((next + 1) % STAPLE_COLORS.length);
    app.dispatch({ type: 'undo', times: 1 });
    expect(app.state.design!.strands).toEqual(rows.strands);
  });

  test('on a forward row it stops before the domains on either side', () => {
    const d = press(at(0, 11, true))!;
    d.move(at(0, 25, true));
    expect(preview()).toEqual([[[0, true, 11, 14]]]);
    d.move(at(0, 0, true));
    expect(preview()).toEqual([[[0, true, 10, 12]]]);
    d.drop();
    expect(shape(strands().at(-1)!)).toEqual([[0, true, 10, 12]]);
  });

  test('it stops at the ends of the helix, also when the pointer is far past them', () => {
    const d = press(at(0, 5, false))!;
    d.move(at(0, 50, false));
    expect(preview()).toEqual([[[0, false, 5, 30]]]);
    d.move(at(0, -20, false));
    expect(preview()).toEqual([[[0, false, 0, 6]]]);
    d.move(at(1, 3, true)); // on another helix: the offset across from it
    expect(preview()).toEqual([[[0, false, 3, 6]]]);
    d.drop();
    expect(shape(strands().at(-1)!)).toEqual([[0, false, 3, 6]]);
  });

  test('a reverse row next to a domain: it stops before it', () => {
    const d = press(at(1, 25, false))!;
    d.move(at(1, 5, false));
    expect(preview()).toEqual([[[1, false, 20, 26]]]);
    d.drop();
    expect(shape(strands().at(-1)!)).toEqual([[1, false, 20, 26]]);
  });

  test('dragging back to the first base, and dropping there, adds a strand of one base', () => {
    const d = press(at(0, 5, false))!;
    d.move(at(0, 9, false));
    d.move(at(0, 5, false));
    expect(preview()).toEqual([[[0, false, 5, 6]]]);
    d.drop();
    expect(shape(strands().at(-1)!)).toEqual([[0, false, 5, 6]]);
    expect(undoCount()).toBe(1);
    // but a press and drop without a move adds nothing, as a click draws nothing
    press(at(0, 12, false))!.drop();
    expect(undoCount()).toBe(1);
  });

  test('with dynamicallyUpdateHelices it goes past the end of the helix, and the drop makes the helix longer in the same undo step', () => {
    settings.dynamicallyUpdateHelices = true;
    const d = press(at(0, 25, false))!;
    d.move(at(0, 35, false));
    expect(preview()).toEqual([[[0, false, 25, 36]]]);
    expect(app.state.design!.helices.get(0)!.maxOffset).toBe(30);
    d.drop();
    expect(shape(strands().at(-1)!)).toEqual([[0, false, 25, 36]]);
    expect(app.state.design!.helices.get(0)!.maxOffset).toBe(36);
    expect(undoCount()).toBe(1);
    app.dispatch({ type: 'undo', times: 1 });
    expect(app.state.design!.helices.get(0)!.maxOffset).toBe(30);
    expect(strands()).toHaveLength(4);
  });

  test('with dynamicallyUpdateHelices it goes below the start of the helix, but still stops before domains', () => {
    settings.dynamicallyUpdateHelices = true;
    const d = press(at(0, 3, false))!;
    d.move(at(0, -4, false));
    expect(preview()).toEqual([[[0, false, -4, 4]]]);
    d.drop();
    expect(app.state.design!.helices.get(0)!.minOffset).toBe(-4);
    expect(app.state.design!.helices.get(0)!.maxOffset).toBe(30);
    expect(undoCount()).toBe(1);
    const e = press(at(0, 11, true))!;
    e.move(at(0, 40, true));
    expect(preview()).toEqual([[[0, true, 11, 14]]]);
    e.cancel();
    app.dispatch({ type: 'undo', times: 1 });
    expect(app.state.design!.helices.get(0)!.minOffset).toBe(0);
  });

  test('without dynamicallyUpdateHelices the helix stays as it was', () => {
    const d = press(at(0, 25, false))!;
    d.move(at(0, 35, false));
    d.drop();
    expect(app.state.design!.helices.get(0)!.maxOffset).toBe(30);
    expect(app.state.design!.helices.get(0)!.minOffset).toBe(0);
  });

  test('a press on a strand, on an end, or on a free end of an extension starts no strand', () => {
    expect(press(at(0, 5, true))).toBeUndefined(); // A
    expect(press(at(0, 0, true))).toBeUndefined(); // A's 5' end
    expect(press(at(0, 9, true))).toBeUndefined(); // A's 3' end
    expect(press(at(1, 10, false))).toBeUndefined(); // C
    expect(press(extensionEnds(current(), strands()[3]!, 1)!.free)).toBeUndefined();
  });

  test('zoomed out, a press on an empty row starts a strand, also with a strand on the other row (found in review)', () => {
    expect(press(at(0, 5, false), 10)).toBeDefined(); // 2 pixels at a zoom of 0.2
    expect(press(at(0, 5, true), 10)).toBeUndefined();
  });

  test('a press on the domain of a strand with a crossover starts no strand', () => {
    start(ends);
    expect(press(at(3, 5, true))).toBeUndefined();
    expect(press(at(4, 6, false))).toBeUndefined();
    expect(press(at(3, 5, false))).toBeDefined();
  });

  test('a press on a crossover, where it passes over an empty row, starts no strand', () => {
    start(ends);
    const [first, second] = domainsOf(strands()[S]!);
    const points = overEmptyRows(crossoverCurve(current(), first!, second!)!);
    expect(points.length).toBeGreaterThan(0);
    for (const p of points) expect(press(p), `${p}`).toBeUndefined();
    // and the same rows next to it do start one
    expect(press(at(3, 12, false))).toBeDefined();
  });

  test('a press on the base next to a domain starts a strand that stays off the domain', () => {
    const d = press(at(0, 10, true))!;
    d.move(at(0, 2, true));
    expect(preview()).toEqual([[[0, true, 10, 11]]]);
    d.move(at(0, 12, true));
    expect(preview()).toEqual([[[0, true, 10, 13]]]);
    d.drop();
    const e = press(at(0, 13, true));
    expect(e).toBeDefined();
    e!.move(at(0, 18, true));
    expect(preview()).toEqual([[[0, true, 13, 14]]]);
    e!.move(at(0, 8, true));
    expect(preview()).toEqual([[[0, true, 13, 14]]]); // the strand just drawn is on the left now
    e!.cancel();
    expect(strands().map(shape)).toContainEqual([[0, true, 10, 13]]);
  });

  test('a press between two helices, or past the end of a helix, starts no strand', () => {
    const place = current().places.get(0)!, base = place.sizes.base;
    const [x] = at(0, 25, true);
    expect(press(place.placement.apply(...[25.5 * base, place.y + 2 * base + 2] as const))).toBeUndefined();
    expect(press([x, at(0, 25, false)[1] + base])).toBeUndefined();
    expect(press(at(0, 31, false))).toBeUndefined();
    expect(press(at(0, -2, false))).toBeUndefined();
    expect(press([x, at(0, 25, false)[1]])).toBeDefined();
  });

  test('without the pencil a press on an empty row starts nothing', () => {
    start(rows, ['select']);
    expect(press(at(0, 5, false))).toBeUndefined();
    start(rows, ['nick']);
    expect(press(at(0, 5, false))).toBeUndefined();
  });

  test('a press while a crossover is being drawn starts nothing', () => {
    start(ends);
    click(at(0, 2, true)); // P's 5' end
    expect(pencil.pending).toBeDefined();
    expect(press(at(0, 20, false))).toBeUndefined();
  });

  test('a design changed during the drag stops it, and the drop adds nothing', () => {
    const d = press(at(0, 5, false))!;
    d.move(at(0, 9, false));
    app.dispatch({ type: 'nick', helix: 0, forward: true, offset: 5 });
    d.move(at(0, 12, false));
    d.drop();
    expect(undoCount()).toBe(1);
    expect(strands().every((strand) => strand.substrands.every((ss) => ss.type !== 'domain' || ss.forward || ss.helix !== 0))).toBe(true);
  });

  test('pencil with nick: dragging on an empty row draws a strand, and a click on a domain nicks it', () => {
    start(rows, ['pencil', 'nick']);
    const d = press(at(0, 5, false))!;
    d.move(at(0, 8, false));
    d.drop();
    expect(shape(strands().at(-1)!)).toEqual([[0, false, 5, 9]]);
    click(at(0, 5, true));
    expect(strands().filter((strand) => strand.substrands[0]?.type === 'domain' && (strand.substrands[0] as Domain).helix === 0
      && (strand.substrands[0] as Domain).forward).map(shape)).toEqual(expect.arrayContaining([[[0, true, 0, 5]], [[0, true, 5, 10]]]));
    expect(undoCount()).toBe(2);
  });

  test('pencil alone: a click on a domain does nothing', () => {
    const actions = watchDispatch();
    click(at(0, 5, true));
    expect(actions).toEqual([]);
  });
});

// ---- A crossover between two ends

describe('a crossover between two ends', () => {
  beforeEach(() => start(ends));

  test('a click on a 5\' end, then on a 3\' end, adds one crossover from the first to the second', () => {
    const actions = watchDispatch();
    click(at(0, 2, true)); // P's 5' end
    expect(actions).toEqual([]);
    click(at(1, 17, true)); // Q's 3' end
    expect(actions).toEqual([{ type: 'joinStrandsByCrossover', firstEnd: end(0, 2, true, true), secondEnd: end(1, 17, true, false) }]);
    expect(pencil.pending).toBeUndefined();
    expect(strands()).toHaveLength(5);
    expect(shape(strands().find((strand) => strand.substrands.length === 2 && domainsOf(strand)[0]!.helix === 1)!))
      .toEqual([[1, true, 12, 18], [0, true, 2, 8]]);
    expect(undoCount()).toBe(1);
  });

  test.for(['addInsertion', 'addDeletion'] as const)('also where the ends are covered by what %s adds', (type) => {
    start(ends);
    app.dispatch({ type, helix: 0, forward: true, offset: 7, allHelices: false });
    app.dispatch({ type, helix: 1, forward: true, offset: 12, allHelices: false });
    click(at(0, 7, true));
    click(at(1, 12, true));
    expect(strands().map(shape)).toContainEqual([[0, true, 2, 8], [1, true, 12, 18]]);
  });

  test('a click on a 3\' end, then on a 5\' end, joins them the other way', () => {
    const actions = watchDispatch();
    click(at(2, 20, false)); // R's 3' end
    click(at(0, 2, true)); // P's 5' end
    expect(actions).toEqual([{ type: 'joinStrandsByCrossover', firstEnd: end(2, 20, false, false), secondEnd: end(0, 2, true, true) }]);
  });

  test('while it is pending, a line goes from the middle of the first end\'s base to the pointer, in its strand\'s color', () => {
    click(at(1, 12, true)); // Q's 5' end
    expect(pencilPreview(current())).toBeUndefined(); // no pointer yet
    const pointer: Point = [123, 456];
    hover(pointer);
    expect(pencilPreview(current())).toEqual({
      lines: [{ from: at(1, 12, true), to: pointer, color: rgb(strands()[Q]!.color) }], allowed: true,
    });
    // leaving the view keeps the line at the last point, as in the Dart version
    hover(undefined);
    expect(pencilPreview(current())?.lines?.[0]?.to).toEqual(pointer);
    expect(pencil.pending).toBeDefined();
  });

  test('its line stays at the end when the helices move on the page', () => {
    click(at(1, 12, true));
    hover([123, 456]);
    const design = app.state.design!, places = placeHelices(design, undefined, true), { x, y } = { x: at(1, 12, true)[0], y: places.get(1)!.y };
    const [from] = pencilPreview({ design, places, settings: { ...settings, invertY: true } })!.lines!.map((line) => line.from);
    expect(from![0]).toBeCloseTo(x, 6);
    expect(from![1]).toBeCloseTo(y + places.get(1)!.sizes.base / 2, 6);
  });

  test('after leaving the view and pressing Escape, no faint crossover is shown (found in review)', () => {
    click(at(1, 12, true));
    hover([123, 456]);
    hover(undefined);
    handleKey(keyEvent('Escape'), 'default_group');
    expect(pencil.pending).toBeUndefined();
    expect(pencilPreview(current())).toBeUndefined();
  });

  test('loading another design stops it (found in review)', () => {
    click(at(1, 12, true));
    expect(pencil.pending).toBeDefined();
    app.dispatch({ type: 'loadDesign', design: { ...app.state.design! } });
    expect(pencil.pending).toBeUndefined();
  });

  test('a second click on an end of the same kind does nothing, and the crossover stays pending', () => {
    const actions = watchDispatch();
    click(at(0, 2, true)); // P's 5' end
    click(at(2, 24, false)); // R's 5' end
    click(at(0, 2, true)); // P's 5' end again
    expect(actions).toEqual([]);
    expect(pencil.pending?.from).toEqual(end(0, 2, true, true));
    click(at(1, 17, true));
    expect(actions).toEqual([{ type: 'joinStrandsByCrossover', firstEnd: end(0, 2, true, true), secondEnd: end(1, 17, true, false) }]);
  });

  test('a click on an end of a domain inside a strand, while it is pending, does nothing', () => {
    const actions = watchDispatch();
    click(at(0, 2, true)); // P's 5' end
    click(at(3, 7, true)); // S's first domain's 3' end, at the crossover
    click(at(5, 7, true)); // T's first domain's 3' end, at the loopout
    click(at(7, 7, true)); // U's domain's 3' end, at the extension
    expect(actions).toEqual([]);
    expect(pencil.pending?.from).toEqual(end(0, 2, true, true));
    expect(pencil.pending?.linker).toBeUndefined();
  });

  test('a click on the background or on a domain, while it is pending, does nothing and keeps it', () => {
    const actions = watchDispatch();
    click(at(0, 2, true));
    click(at(0, 20, false));
    click(at(1, 14, true));
    expect(actions).toEqual([]);
    expect(pencil.pending).toBeDefined();
  });

  test('Escape stops it', () => {
    click(at(0, 2, true));
    hover([10, 10]);
    expect(handleKey(keyEvent('Escape'), 'default_group')).toBe(true);
    expect(pencil.pending).toBeUndefined();
    expect(pencilPreview(current())).toBeUndefined();
    const actions = watchDispatch();
    click(at(1, 17, true)); // a 3' end now starts a new one
    expect(actions).toEqual([]);
    expect(pencil.pending?.from).toEqual(end(1, 17, true, false));
  });

  test('turning off the pencil stops it, when the pointer moves next', () => {
    click(at(0, 2, true));
    hover([20, 20]);
    expect(pencil.pointer).toEqual([20, 20]);
    app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
    hover([10, 10]);
    expect(pencil.pending).toBeUndefined();
    // the point is kept until the pointer leaves, and then no more while the pencil is off
    hover(undefined);
    expect(pencil.pointer).toBeUndefined();
    hover([30, 30]);
    expect(pencil.pointer).toBeUndefined();
    app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
    hover([10, 10]);
    expect(pencilPreview(current())).toBeUndefined();
  });

  test('turning off the pencil while a crossover is pending, without moving the pointer, hides its line', () => {
    click(at(0, 2, true));
    hover([20, 20]);
    expect(pencilPreview(current())?.lines).toHaveLength(1);
    app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
    expect(pencilPreview(current())).toBeUndefined();
  });

  // found in review: only a pointer move used to stop it
  test('turning the pencil off and on with the keyboard, without moving the pointer, stops it', () => {
    click(at(0, 2, true));
    hover([10, 10]);
    handleKey(keyEvent('p'), 'default_group');
    expect(app.state.editModes.has('pencil')).toBe(false);
    handleKey(keyEvent('p'), 'default_group');
    expect(app.state.editModes.has('pencil')).toBe(true);
    expect(pencil.pending).toBeUndefined();
  });

  test('a click on a 5\' end, then on the 3\' end of its own strand, makes the strand circular', () => {
    const actions = watchDispatch();
    click(at(0, 2, true));
    click(at(0, 7, true));
    expect(actions).toEqual([{ type: 'joinStrandsByCrossover', firstEnd: end(0, 2, true, true), secondEnd: end(0, 7, true, false) }]);
    expect(strands()[P]!.circular).toBe(true);
  });

  test('a click on the 3\' end of a strand that spans a crossover starts from that end', () => {
    click(at(4, 4, false)); // S's 3' end
    expect(pencil.pending).toEqual({ design: app.state.design, from: end(4, 4, false, false), lineFrom: end(4, 4, false, false), color: rgb(strands()[S]!.color) });
  });

  test('on a circular strand, the ends of domains start nothing', () => {
    app.dispatch({ type: 'joinStrandsByCrossover', firstEnd: end(0, 2, true, true), secondEnd: end(0, 7, true, false) });
    const actions = watchDispatch();
    click(at(0, 2, true));
    click(at(0, 7, true));
    expect(pencil.pending).toBeUndefined();
    expect(actions).toEqual([]);
  });

  test('without the pencil, clicks on ends add no crossover', () => {
    start(ends, ['select']);
    click(at(0, 2, true));
    expect(pencil.pending).toBeUndefined();
    start(ends, ['nick']);
    const actions = watchDispatch();
    click(at(0, 2, true));
    click(at(1, 17, true));
    expect(pencil.pending).toBeUndefined();
    expect(actions).toEqual([]);
  });
});

// ---- Moving a crossover or loopout

describe('moving a crossover or loopout', () => {
  beforeEach(() => start(ends));

  test('a click on the 3\' end of a domain before a crossover, then on a 3\' end of another strand, moves the crossover there', () => {
    const actions = watchDispatch();
    click(at(3, 7, true)); // S's first domain's 3' end
    expect(pencil.pending).toEqual({ design: app.state.design, from: end(4, 7, false, true), lineFrom: end(4, 7, false, true), color: rgb(strands()[S]!.color), linker: 'crossover' });
    click(at(0, 2, true)); // P's 5' end: the same kind as the end that stays
    expect(actions).toEqual([]);
    click(at(1, 17, true)); // Q's 3' end
    expect(actions).toEqual([{ type: 'moveLinker', fixedEnd: end(4, 7, false, true), to: end(1, 17, true, false), linker: 'crossover' }]);
    expect(pencil.pending).toBeUndefined();
    expect(undoCount()).toBe(1);
    expect(strands().map(shape)).toContainEqual([[1, true, 12, 18], [4, false, 4, 8]]);
    expect(strands().map(shape)).toContainEqual([[3, true, 2, 8]]);
  });

  test('a click on the 5\' end of a domain after a crossover, then on a 5\' end, moves the crossover from the other side', () => {
    const actions = watchDispatch();
    click(at(4, 7, false)); // S's second domain's 5' end
    expect(pencil.pending?.from).toEqual(end(3, 7, true, false));
    expect(pencil.pending?.lineFrom).toEqual(end(3, 7, true, false));
    click(at(0, 2, true)); // P's 5' end
    expect(actions).toEqual([{ type: 'moveLinker', fixedEnd: end(3, 7, true, false), to: end(0, 2, true, true), linker: 'crossover' }]);
    expect(strands().map(shape)).toContainEqual([[3, true, 2, 8], [0, true, 2, 8]]);
  });

  test('the ends next to a loopout move the loopout', () => {
    const actions = watchDispatch();
    click(at(5, 7, true)); // T's first domain's 3' end
    expect(pencil.pending).toEqual({ design: app.state.design, from: end(6, 7, false, true), lineFrom: end(6, 7, false, true), color: rgb(strands()[T]!.color), linker: 'loopout' });
    click(at(1, 17, true));
    expect(actions).toEqual([{ type: 'moveLinker', fixedEnd: end(6, 7, false, true), to: end(1, 17, true, false), linker: 'loopout' }]);
    expect(strands().some((strand) => strand.substrands.length === 3 && strand.substrands[1]!.type === 'loopout'
      && shape(strand)[0]![0] === 1)).toBe(true);
    cancelPencil();
    click(at(5, 7, true)); // the 3' end of what is left of T: now a strand end
    expect(pencil.pending).toEqual({ design: app.state.design, from: end(5, 7, true, false), lineFrom: end(5, 7, true, false), color: rgb(strands()[T]!.color) });
  });

  test('the 5\' end after a loopout keeps the end before it', () => {
    click(at(6, 7, false));
    expect(pencil.pending).toEqual({ design: app.state.design, from: end(5, 7, true, false), lineFrom: end(5, 7, true, false), color: rgb(strands()[T]!.color), linker: 'loopout' });
  });

  test('to an end of the same strand: an alert, and nothing changes', () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    const actions = watchDispatch();
    click(at(3, 7, true));
    click(at(4, 4, false)); // S's own 3' end
    expect(alert).toHaveBeenCalledOnce();
    expect(alert.mock.calls[0]![0]).toMatch(/circular/);
    expect(actions).toEqual([]);
    expect(pencil.pending).toBeUndefined();
  });

  test('the end of a domain next to an extension starts nothing', () => {
    const actions = watchDispatch();
    click(at(7, 7, true)); // U's domain's 3' end, at the extension
    expect(pencil.pending).toBeUndefined();
    click(at(1, 17, true)); // a 3' end now starts a crossover, not a move
    expect(pencil.pending?.linker).toBeUndefined();
    expect(actions).toEqual([]);
  });

  test('a click on the free end of an extension does nothing, also while a crossover is pending', () => {
    const actions = watchDispatch();
    const free = extensionEnds(current(), strands()[U]!, 1)!.free;
    click(free);
    expect(pencil.pending).toBeUndefined();
    click(at(0, 2, true));
    click(free);
    expect(pencil.pending?.from).toEqual(end(0, 2, true, true));
    expect(actions).toEqual([]);
  });
});

// ---- Faint crossovers

describe('faint crossovers between helices next to each other', () => {
  beforeEach(() => start(adjacent));

  const ids = (list: readonly { top: DomainEnd; bottom: DomainEnd }[]): string[] =>
    list.map(({ top, bottom }) => [top, bottom].map(({ helix, offset, forward, is5p }) => `${helix} ${offset} ${forward} ${is5p}`).join(' to ')).sort();

  test('they go from each 5\' end to a 3\' end at the same offset, going the other way, on the helix whose idx is one more or less', () => {
    const found = verticalCrossovers(current());
    expect(ids(found)).toEqual(ids([
      { top: end(0, 5, true, true), bottom: end(1, 5, false, false) }, // V to W
      { top: end(1, 8, false, true), bottom: end(2, 8, true, false) }, // W to X
      { top: end(2, 15, true, true), bottom: end(3, 15, false, false) }, // Z to Y
      { top: end(2, 20, true, false), bottom: end(3, 20, false, true) }, // Y to Z
    ]));
  });

  test('each is in the color of the strand with the 5\' end, along the crossover it would add', () => {
    const found = verticalCrossovers(current());
    const yToZ = found.find(({ bottom }) => bottom.helix === 3 && bottom.is5p)!;
    expect(yToZ.color).toEqual(rgb(strands()[Y]!.color)); // Y, which has the 5' end, on the helix below
    const vToW = found.find(({ top }) => top.helix === 0)!;
    expect(vToW.color).toEqual(rgb(strands()[V]!.color));
    // from the middle of the 3' end's base to the middle of the 5' end's base
    const near = (p: Point, q: Point) => expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(1e-6);
    near(vToW.curve[0], at(1, 5, false));
    near(vToW.curve[3], at(0, 5, true));
  });

  test('none in another group', () => {
    const twoGroups = (second: string): Design => createDesign({
      groups: new Map([
        ['default_group', createGroup({ grid: 'square', helicesViewOrder: second === 'default_group' ? [0, 1] : [0] })],
        ...second === 'default_group' ? [] : [[second, createGroup({ grid: 'square', helicesViewOrder: [1], position: { x: 0, y: 10, z: 0 } })] as const],
      ]),
      helices: [
        { idx: 0, group: 'default_group', maxOffset: 30, gridPosition: { h: 0, v: 0 } },
        { idx: 1, group: second, maxOffset: 30, gridPosition: { h: 0, v: 1 } },
      ],
      strands: [drawStrand(0, 5).to(10).build(), drawStrand(1, 9).to(5).build()],
    });
    start(twoGroups('default_group'));
    expect(verticalCrossovers(current())).toHaveLength(1);
    start(twoGroups('Group 2'));
    expect(verticalCrossovers(current())).toEqual([]);
  });

  test('none to a hidden helix, with onlyDisplaySelectedHelices', () => {
    start(adjacent, ['pencil'], [0, 1, 2]);
    const shown = (): MainScene => ({ design: app.state.design!, places: placeHelices(app.state.design!, app.state.selectedHelices), settings });
    expect(ids(verticalCrossovers(shown()))).toEqual(ids([
      { top: end(0, 5, true, true), bottom: end(1, 5, false, false) },
      { top: end(1, 8, false, true), bottom: end(2, 8, true, false) },
    ]));
    start(adjacent, ['pencil'], [1, 2, 3]);
    expect(ids(verticalCrossovers(shown()))).toEqual(ids([
      { top: end(1, 8, false, true), bottom: end(2, 8, true, false) },
      { top: end(2, 15, true, true), bottom: end(3, 15, false, false) },
      { top: end(2, 20, true, false), bottom: end(3, 20, false, true) },
    ]));
  });

  test('hovering over one shows it, faint, in its color; elsewhere nothing', () => {
    const vToW = verticalCrossovers(current()).find(({ top }) => top.helix === 0)!;
    hover(middle(vToW.curve));
    expect(pencilPreview(current())).toEqual({ curves: [{ curve: vToW.curve, color: vToW.color }], allowed: true });
    hover(at(0, 25, false));
    expect(pencilPreview(current())).toBeUndefined();
    // a few pixels of slop
    const [x, y] = middle(vToW.curve);
    main.hover!([x + 6, y], 0);
    expect(pencilPreview(current())).toBeUndefined();
    main.hover!([x + 6, y], 5);
    expect(pencilPreview(current())?.curves).toHaveLength(1);
  });

  test('without the pencil, hovering shows nothing', () => {
    start(adjacent, ['select']);
    const vToW = verticalCrossovers(current()).find(({ top }) => top.helix === 0)!;
    hover(middle(vToW.curve));
    expect(pencilPreview(current())).toBeUndefined();
  });

  test('the distance to a curve is to its line, not to the straight line between its ends', () => {
    const curve: Cubic = [[0, 0], [0, 40], [40, 40], [40, 0]];
    expect(curveDistance(curve, middle(curve))).toBeLessThan(0.5);
    expect(curveDistance(curve, along(curve, 0.2))).toBeLessThan(0.5);
    expect(curveDistance(curve, [20, 0])).toBeGreaterThan(15); // on the straight line between its ends
    expect(curveDistance(curve, [20, 40])).toBeCloseTo(10, 0);
    expect(curveDistance(curve, [-3, 0])).toBeCloseTo(3, 1);
  });

  test('a click on one joins the strands, with the end on the helix of the smaller idx first', () => {
    const actions = watchDispatch();
    const yToZ = verticalCrossovers(current()).find(({ bottom }) => bottom.helix === 3 && bottom.is5p)!;
    click(middle(yToZ.curve));
    expect(actions).toEqual([{ type: 'joinStrandsByCrossover', firstEnd: end(2, 20, true, false), secondEnd: end(3, 20, false, true) }]);
    expect(strands().map(shape)).toContainEqual([[2, true, 15, 21], [3, false, 15, 21]]);
    expect(pencil.pending).toBeUndefined();
  });

  test('a click on one that ends on a 5\' end on the helix above joins with that end first', () => {
    const actions = watchDispatch();
    const vToW = verticalCrossovers(current()).find(({ top }) => top.helix === 0)!;
    click(middle(vToW.curve));
    expect(actions).toEqual([{ type: 'joinStrandsByCrossover', firstEnd: end(0, 5, true, true), secondEnd: end(1, 5, false, false) }]);
  });

  test('one can be clicked right up to the ends that it joins, but a click on an end starts a crossover', () => {
    const { curve } = verticalCrossovers(current()).find(({ top }) => top.helix === 0)!; // from V to W
    for (const point of [curve[0], curve[3]]) {
      const [x, y] = point, toOther = point === curve[0] ? Math.sign(curve[3][1] - y) : Math.sign(curve[0][1] - y);
      for (const dy of [-2, 0, 2]) expect(verticalCrossoverAt(current(), [x, y + dy], 0), `${dy}`).toBeUndefined();
      expect(verticalCrossoverAt(current(), [x, y + 6 * toOther], 0)).toBeDefined();
      hover(point);
      expect(pencilPreview(current())).toBeUndefined();
    }
    const actions = watchDispatch();
    click(at(0, 5, true));
    expect(actions).toEqual([]);
    expect(pencil.pending).toMatchObject({ from: end(0, 5, true, true) });
    click(at(1, 5, false));
    expect(actions).toEqual([{ type: 'joinStrandsByCrossover', firstEnd: end(0, 5, true, true), secondEnd: end(1, 5, false, false) }]);
  });

  test('a click on an end that a faint crossover of other strands passes over starts a crossover there', () => {
    // at a blunt edge of two helices, that of the outer rows passes over the ends of the inner ones
    const strandsAtEdge = [drawStrand(0, 8).to(24).build(), drawStrand(1, 24).to(8).build(), drawStrand(0, 24).to(8).build(), drawStrand(1, 8).to(24).build()];
    for (const strands of [strandsAtEdge, [...strandsAtEdge].reverse()]) {
      for (const [helix, forward] of [[0, true], [0, false], [1, true], [1, false]] as const) for (const offset of [8, 23]) {
        start(createDesign({ helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square', strands }));
        const before = app.state.design;
        click(at(helix, offset, forward));
        expect(app.state.design).toBe(before);
        expect(pencil.pending?.from).toMatchObject({ helix, forward, offset });
        cancelPencil();
      }
    }
  });

  test('zoomed out, the nearest of two next to each other is clicked, whatever the order of the strands (found in review)', () => {
    const nicked = [drawStrand(0, 0).to(16).build(), drawStrand(0, 16).to(32).build(), drawStrand(1, 16).to(0).build(), drawStrand(1, 32).to(16).build()];
    for (const strands of [nicked, [...nicked].reverse()]) {
      start(createDesign({ helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 32 })), grid: 'square', strands }));
      const found = verticalCrossovers(current());
      expect(found.map(({ top }) => top.offset).sort((a, b) => a - b)).toEqual([0, 15, 16, 31]);
      for (const crossover of found) expect(verticalCrossoverAt(current(), middle(crossover.curve), 10)).toEqual(crossover);
    }
  });

  test('a raster scaffold is linked by clicks on the middle of one end and then the other', () => {
    start(createDesign({
      helices: createHelices(4, 'square').map((helix) => ({ ...helix, maxOffset: 64 })), grid: 'square',
      strands: [0, 1, 2, 3].map((helix) => helix % 2 === 0 ? drawStrand(helix, 4).to(60).build() : drawStrand(helix, 60).to(4).build()),
    }));
    for (const [helix, offset] of [[0, 59], [1, 4], [2, 59]] as const) {
      click(at(helix, offset, helix % 2 === 0));
      click(at(helix + 1, offset, helix % 2 !== 0));
    }
    expect(strands().map(shape)).toEqual([[[0, true, 4, 60], [1, false, 4, 60], [2, true, 4, 60], [3, false, 4, 60]]]);
  });

  test('a press on one starts no strand, also where it passes over an empty row', () => {
    const vToW = verticalCrossovers(current()).find(({ top }) => top.helix === 0)!;
    expect(press(middle(vToW.curve))).toBeUndefined();
    const points = overEmptyRows(vToW.curve);
    expect(points.length).toBeGreaterThan(0);
    for (const p of points) expect(press(p), `${p}`).toBeUndefined();
    // with W deleted there is no faint crossover there, and the same point starts a strand
    app.dispatch({ type: 'deleteStrands', strands: [{ helix: 1, forward: false, offset: 5 }] }); // W
    expect(verticalCrossovers(current()).some(({ top }) => top.helix === 0)).toBe(false);
    expect(press(points[0]!)).toBeDefined();
  });

  test('none is offered while a crossover is being drawn', () => {
    click(at(0, 9, true)); // V's 3' end
    expect(pencil.pending).toBeDefined();
    const vToW = verticalCrossovers(current()).find(({ top }) => top.helix === 0)!;
    hover(middle(vToW.curve));
    expect(pencilPreview(current())?.curves).toBeUndefined();
    expect(pencilPreview(current())?.lines).toHaveLength(1);
    const actions = watchDispatch();
    click(middle(vToW.curve));
    expect(actions).toEqual([]);
    expect(pencil.pending?.from).toEqual(end(0, 9, true, false));
  });

  test('none is clicked without the pencil', () => {
    start(adjacent, ['nick']);
    const actions = watchDispatch();
    const vToW = verticalCrossovers(current()).find(({ top }) => top.helix === 0)!;
    click(middle(vToW.curve));
    expect(actions.filter((a) => a.type === 'joinStrandsByCrossover')).toEqual([]);
  });

  test('after a join, the list is of the new design', () => {
    const yToZ = verticalCrossovers(current()).find(({ bottom }) => bottom.helix === 3 && bottom.is5p)!;
    click(middle(yToZ.curve));
    const after = ids(verticalCrossovers(current()));
    expect(after).not.toContain(ids([yToZ])[0]);
    expect(after).toHaveLength(3);
  });
});

// ---- The side view

describe('the side view', () => {
  const group = (): HelixGroup => app.state.design!.groups.get('default_group')!;
  /** The middle of a grid position in the side view. */
  const cellCenter = (h: number, v: number): Point => {
    const design = app.state.design!, g = group();
    const { x, y } = helixPosition({ gridPosition: { h, v }, minOffset: 0 }, g.grid, geometryOfGroup(design, g));
    return [x * NM_TO_SVG, y * NM_TO_SVG];
  };
  const radius = (): number => sideCircles(app.state.design!, 'default_group')[0]!.r;

  test('hovering keeps the point, for the new helix shown there, and leaving clears it', () => {
    start(sideDesign('square', [[0, 0]]));
    side.hover!([200, 100], 0);
    expect(pencil.side).toEqual([200, 100]);
    expect(newHelixSpot(app.state.design!, 'default_group', pencil.side!)).toMatchObject({ gridPosition: { h: 2, v: 1 } });
    side.hover!(undefined, 0);
    expect(pencil.side).toBeUndefined();
    // kept without the pencil too, so that it shows at once when the pencil is turned on, as in the Dart version
    app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
    side.hover!([210, 100], 0);
    expect(pencil.side).toEqual([210, 100]);
  });

  test('the spot of the new helix is that of the grid position, the size of a helix; none over a helix', () => {
    start(sideDesign('square', [[0, 0]]));
    const [cx, cy] = cellCenter(1, 2);
    expect(newHelixSpot(app.state.design!, 'default_group', [cx + 5, cy - 7])).toEqual({ cx, cy, r: radius(), gridPosition: { h: 1, v: 2 } });
    expect(newHelixSpot(app.state.design!, 'default_group', cellCenter(0, 0))).toBeUndefined();
    // in the grid position of a helix, outside its circle
    const [hx, hy] = cellCenter(0, 0);
    expect(newHelixSpot(app.state.design!, 'default_group', [hx + 1.2 * radius(), hy])).toBeUndefined();
    expect(newHelixSpot(app.state.design!, 'default_group', [hx, hy - 1.3 * radius()])).toBeUndefined();
  });

  test('without a grid, the spot is at the point, but none over a helix', () => {
    start(sideDesign('none', [[0, 0]]));
    expect(newHelixSpot(app.state.design!, 'default_group', [0.5 * radius(), 0])).toBeUndefined();
    const p: Point = [1.5 * radius(), 0];
    expect(newHelixSpot(app.state.design!, 'default_group', p)).toEqual({ cx: p[0], cy: 0, r: radius(), position: { x: p[0] / NM_TO_SVG, y: 0, z: 0 } });
  });

  for (const grid of ['square', 'hex', 'honeycomb'] as const) {
    test(`${grid}: a click at the middle of each free grid position, or 0.8 of a radius from it, adds a helix there`, () => {
      const taken: [number, number][] = [[0, 0], [1, 1], [-1, 2]];
      const design = sideDesign(grid, taken);
      for (let h = -2; h <= 2; h++) {
        for (let v = -2; v <= 2; v++) {
          if (taken.some(([th, tv]) => th === h && tv === v)) continue;
          start(design);
          const [cx, cy] = cellCenter(h, v), r = radius();
          const points: Point[] = [[cx, cy], ...Array.from({ length: 12 }, (_, k): Point =>
            [cx + 0.8 * r * Math.cos(k * Math.PI / 6), cy + 0.8 * r * Math.sin(k * Math.PI / 6)])];
          for (const p of points) {
            expect(newHelixSpot(app.state.design!, 'default_group', p)?.gridPosition, `${h},${v} at ${p}`).toEqual({ h, v });
          }
          const actions = watchDispatch();
          sideClick(points[3]!);
          expect(actions, `${h},${v}`).toEqual([{ type: 'addHelix', group: 'default_group', gridPosition: { h, v } }]);
          const added = app.state.design!.helices.get(3)!;
          expect(added.gridPosition).toEqual({ h, v });
          expect(added.group).toBe('default_group');
          vi.restoreAllMocks();
        }
      }
    });
  }

  test('a click in a free grid position but outside the circle shown adds nothing', () => {
    start(sideDesign('square', [[0, 0]]));
    const [cx, cy] = cellCenter(2, 0), r = radius();
    const actions = watchDispatch();
    sideClick([cx + 1.1 * r, cy]);
    sideClick([cx, cy - 1.1 * r]);
    expect(actions).toEqual([]);
    sideClick([cx + 0.95 * r, cy]);
    expect(actions).toEqual([{ type: 'addHelix', group: 'default_group', gridPosition: { h: 2, v: 0 } }]);
  });

  test('in a group without a grid, a click adds a helix at the pointer', () => {
    start(sideDesign('none', [[0, 0]]));
    const actions = watchDispatch();
    const p: Point = [250.5, -130.25];
    expect(newHelixSpot(app.state.design!, 'default_group', p)).toMatchObject({ cx: p[0], cy: p[1], r: radius() });
    sideClick(p);
    expect(actions).toEqual([{ type: 'addHelix', group: 'default_group', position: { x: p[0] / NM_TO_SVG, y: p[1] / NM_TO_SVG, z: 0 } }]);
    expect(app.state.design!.helices.get(1)!.position).toEqual({ x: p[0] / NM_TO_SVG, y: p[1] / NM_TO_SVG, z: 0 });
  });

  test('a click on a helix without domains removes it without asking', () => {
    start(sideDesign('square', [[0, 0], [1, 0]], [drawStrand(0, 0).to(10).build()]));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const actions = watchDispatch();
    const [cx, cy] = cellCenter(1, 0);
    sideClick([cx + 0.9 * radius(), cy]);
    expect(confirm).not.toHaveBeenCalled();
    expect(actions).toEqual([{ type: 'removeHelix', helix: 1 }]);
    expect(app.state.design!.helices.has(1)).toBe(false);
  });

  test('a click in the grid position of a helix, outside its circle, does nothing, as in Dart (found in review)', () => {
    const actions = watchDispatch();
    for (const grid of ['square', 'hex', 'honeycomb'] as const) {
      start(sideDesign(grid, [[0, 0], [0, 1]]));
      actions.length = 0;
      const [cx, cy] = cellCenter(0, 0);
      sideClick([cx + 1.1 * radius(), cy]);
      expect(actions).toEqual([]);
      expect(app.state.design!.helices.size).toBe(2);
    }
  });

  test('a click on a helix with domains asks first, and removes it only if the answer is yes', () => {
    start(sideDesign('square', [[0, 0], [1, 0]], [drawStrand(0, 0).to(10).build()]));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const actions = watchDispatch();
    sideClick(cellCenter(0, 0));
    expect(confirm).toHaveBeenCalledOnce();
    expect((confirm.mock.calls[0] as unknown[])[0]).toMatch(/Helix 0 has domains/);
    expect(actions).toEqual([]);
    confirm.mockReturnValue(true);
    sideClick(cellCenter(0, 0), { shift: true });
    expect(actions).toEqual([{ type: 'removeHelix', helix: 0 }]);
    expect(app.state.design!.helices.has(0)).toBe(false);
    expect(app.state.design!.strands).toEqual([]);
  });

  test('a helix with domains only on its other row also asks', () => {
    start(sideDesign('square', [[0, 0], [1, 0]], [drawStrand(1, 10).to(0).build()]));
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    sideClick(cellCenter(1, 0));
    expect(confirm).toHaveBeenCalledOnce();
    sideClick(cellCenter(0, 0));
    expect(confirm).toHaveBeenCalledOnce();
    expect(app.state.design!.helices.size).toBe(0);
  });

  test('without the pencil, Shift and Ctrl clicks on a helix select it, and plain clicks do nothing', () => {
    start(sideDesign('square', [[0, 0], [1, 0]]), ['select']);
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    const actions = watchDispatch();
    sideClick(cellCenter(1, 0));
    sideClick(cellCenter(2, 0));
    expect(actions).toEqual([]);
    sideClick(cellCenter(1, 0), { shift: true });
    expect([...app.state.selectedHelices]).toEqual([1]);
    sideClick(cellCenter(0, 0), { ctrl: true });
    expect(new Set(app.state.selectedHelices)).toEqual(new Set([0, 1]));
    sideClick(cellCenter(1, 0), { ctrl: true });
    expect([...app.state.selectedHelices]).toEqual([0]);
    expect(app.state.design!.helices.size).toBe(2);
    start(sideDesign('square', [[0, 0], [1, 0]]), ['nick']);
    sideClick(cellCenter(1, 0), { shift: true });
    expect([...app.state.selectedHelices]).toEqual([1]);
    expect(confirm).not.toHaveBeenCalled();
  });
});
