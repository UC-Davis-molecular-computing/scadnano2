// The pencil in the whole app in Chrome, with real pointer input: drawing a strand, adding a crossover between two ends,
// and adding and removing a helix in the side view.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { dragging } from '../src/app/drags.svelte.ts';
import { loaded, loadExample } from '../src/app/files.svelte.ts';
import { pencil } from '../src/app/pencil.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { baseCenter, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import type { Domain, Strand } from '../src/state/design.ts';
import type { MainScene } from '../src/view/drawMain.ts';
import { newHelixSpot, sideCircles } from '../src/view/drawSide.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

/**
 * The handlers of both views, wrapped to learn the main view's scene and the group shown, and, from a click, where each
 * canvas shows the page: the point and slop of a click give the view, as LayerCanvas keeps it private.
 */
const probe = vi.hoisted(() => ({
  scene: undefined as (() => MainScene | undefined) | undefined,
  group: undefined as (() => string) | undefined,
  main: undefined as { at: Point; slop: number } | undefined,
  side: undefined as { at: Point; slop: number } | undefined,
}));
vi.mock('../src/app/mouse.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app/mouse.ts')>();
  const mainPointer: typeof actual.mainPointer = (scene, group) => {
    probe.scene = scene;
    const handler = actual.mainPointer(scene, group);
    return { ...handler, click(event, at, slop) { probe.main = { at, slop }; handler.click!(event, at, slop); } };
  };
  const sidePointer: typeof actual.sidePointer = (group) => {
    probe.group = group;
    const handler = actual.sidePointer(group);
    return { ...handler, click(event, at, slop) { probe.side = { at, slop }; handler.click!(event, at, slop); } };
  };
  return { ...actual, mainPointer, sidePointer };
});

/** The slop of a click, in CSS pixels, as in canvas.svelte.ts. */
const SLOP = 2;

type View = { x: number; y: number; zoom: number };

let target: HTMLDivElement;
let canvas: HTMLCanvasElement;
let sideCanvas: HTMLCanvasElement;
/** Where each canvas shows the page: the page point at its top left, and CSS pixels per page unit. */
let view: View;
let sideView: View;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** Clicks near the top left corner of a canvas and returns where the canvas shows the page, from what the click got. */
async function viewOf(element: HTMLCanvasElement, last: () => { at: Point; slop: number } | undefined): Promise<View> {
  const corner = { x: 2, y: 2 };
  await userEvent.click(element, { position: corner });
  expect(last()).toBeDefined();
  const { at, slop } = last()!, zoom = SLOP / slop;
  return { x: at[0] - corner.x / zoom, y: at[1] - corner.y / zoom, zoom };
}

beforeEach(async () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  Object.assign(probe, { main: undefined, side: undefined });
  pencil.pending = undefined;
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
  await render(App, { target });
  await loadExample('6_helix_origami_rectangle');
  expect(loaded.error).toBeNull();
  await expect.poll(() => target.querySelector<HTMLCanvasElement>('.main canvas')).toBeTruthy();
  await expect.poll(() => target.querySelector<HTMLCanvasElement>('.side canvas')).toBeTruthy();
  canvas = target.querySelector<HTMLCanvasElement>('.main canvas')!;
  sideCanvas = target.querySelector<HTMLCanvasElement>('.side canvas')!;
  // fit() runs in the frame after the drawings are made
  await nextFrame();
  await nextFrame();
  view = await viewOf(canvas, () => probe.main);
  sideView = await viewOf(sideCanvas, () => probe.side);
  app.dispatch({ type: 'clearSelection' });
});

afterEach(async () => {
  await userEvent.cleanup();
  pencil.pending = undefined;
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  Object.assign(loaded, { filename: null, error: null });
  target.remove();
});

/** The position on a canvas of a page point. */
const toCanvas = ([x, y]: Point, v: View = view) => ({ x: (x - v.x) * v.zoom, y: (y - v.y) * v.zoom });

const press = (x: number, y: number) => userEvent.pointer({ target: canvas, coords: { x, y }, keys: '[MouseLeft>]' });
const moveTo = (x: number, y: number) => userEvent.pointer({ target: canvas, coords: { x, y } });
const release = (x: number, y: number) => userEvent.pointer({ target: canvas, coords: { x, y }, keys: '[/MouseLeft]' });

const domainsOf = (strand: Strand) => strand.substrands.filter((ss): ss is Domain => ss.type === 'domain');
const describeDomains = (strand: Strand) => domainsOf(strand).map(({ helix, forward, start, end }) => ({ helix, forward, start, end }));

/** The position on the canvas of the middle of a base. */
function baseOnCanvas(helix: number, offset: number, forward: boolean) {
  const place = probe.scene!()!.places.get(helix)!;
  return toCanvas(place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward)));
}

/** Deletes every staple, which leaves rows of helices empty, and returns the empty rows of helices that are not turned. */
async function onlyScaffold() {
  const design = app.state.design!;
  const staples = design.strands.filter((s) => !s.isScaffold)
    .map((s) => { const d = domainsOf(s)[0]!; return { helix: d.helix, forward: d.forward, offset: d.start }; });
  app.dispatch({ type: 'deleteStrands', strands: staples });
  await nextFrame();
  const scene = probe.scene!()!, after = app.state.design!;
  const rows: { helix: number; forward: boolean }[] = [];
  for (const [idx, place] of scene.places) {
    if (place.placement.angle !== 0) continue;
    for (const forward of [true, false]) {
      if (!after.strands.some((s) => domainsOf(s).some((d) => d.helix === idx && d.forward === forward))) rows.push({ helix: idx, forward });
    }
  }
  return rows;
}

/** An offset of a helix whose base is at least `room` bases from the canvas's left and right sides. */
function offsetInside(helix: number, forward: boolean, room: number) {
  const rect = canvas.getBoundingClientRect(), { minOffset, maxOffset } = app.state.design!.helices.get(helix)!;
  for (let offset = minOffset + room; offset < maxOffset - room; offset++) {
    const left = baseOnCanvas(helix, offset - room, forward), right = baseOnCanvas(helix, offset + room, forward);
    if (left.x > 10 && right.x < rect.width - 10 && left.y > 10 && left.y < rect.height - 10) return offset;
  }
  throw new Error(`no offset of helix ${helix} is inside the canvas`);
}

test('p turns on the pencil, dragging along an empty row draws a strand there, and Ctrl+Z removes it', async () => {
  const rows = await onlyScaffold();
  expect(rows.length).toBeGreaterThan(0);
  const { helix, forward } = rows[0]!, start = offsetInside(helix, forward, 6);
  await userEvent.keyboard('p');
  expect([...app.state.editModes]).toEqual(['pencil']);
  const before = app.state.design!;

  const from = baseOnCanvas(helix, start, forward), to = baseOnCanvas(helix, start + 5, forward);
  await press(from.x, from.y);
  for (const t of [0.25, 0.5, 0.75, 1]) await moveTo(from.x + (to.x - from.x) * t, to.y);
  // the new strand is shown while dragging
  expect(dragging.preview?.strands?.map(describeDomains)).toEqual([[{ helix, forward, start, end: start + 6 }]]);
  await release(to.x, to.y);
  expect(dragging.preview).toBeUndefined();

  const after = app.state.design!;
  expect(after.strands).toHaveLength(before.strands.length + 1);
  const added = after.strands.filter((s) => !before.strands.includes(s));
  expect(added.map(describeDomains)).toEqual([[{ helix, forward, start, end: start + 6 }]]);

  await userEvent.keyboard('{Control>}z{/Control}');
  expect(app.state.design).toBe(before);
});

test('dragging with the pencil from the right to the left draws the strand between the two bases', async () => {
  const rows = await onlyScaffold();
  const { helix, forward } = rows[0]!, start = offsetInside(helix, forward, 6);
  await userEvent.keyboard('p');
  const from = baseOnCanvas(helix, start + 4, forward), to = baseOnCanvas(helix, start, forward);
  await press(from.x, from.y);
  for (const t of [0.5, 1]) await moveTo(from.x + (to.x - from.x) * t, to.y);
  await release(to.x, to.y);
  const added = app.state.design!.strands.filter((s) => domainsOf(s).some((d) => d.helix === helix && d.forward === forward));
  expect(added.map(describeDomains)).toEqual([[{ helix, forward, start, end: start + 5 }]]);
});

test('dragging away and back to the first base draws a strand of one base, and a click draws nothing', async () => {
  const rows = await onlyScaffold();
  const { helix, forward } = rows[0]!, start = offsetInside(helix, forward, 6);
  await userEvent.keyboard('p');
  const before = app.state.design!;
  const from = baseOnCanvas(helix, start, forward), away = baseOnCanvas(helix, start + 3, forward);
  // a click, which does not move the pointer, draws nothing
  await press(from.x, from.y);
  await release(from.x, from.y);
  expect(app.state.design).toBe(before);
  // and a drag out and back makes the strand of one base
  await press(from.x, from.y);
  await moveTo(away.x, away.y);
  await moveTo(from.x, from.y);
  expect(dragging.preview?.strands?.map(describeDomains)).toEqual([[{ helix, forward, start, end: start + 1 }]]);
  await release(from.x, from.y);
  const added = app.state.design!.strands.filter((s) => !before.strands.includes(s));
  expect(added.map(describeDomains)).toEqual([[{ helix, forward, start, end: start + 1 }]]);
});

/** The position on the canvas of a point `part` of the way across a base, along its helix. */
function partOfBase(helix: number, offset: number, forward: boolean, part: number) {
  const place = probe.scene!()!.places.get(helix)!, [, y] = baseCenter(place.y, place.sizes.base, offset, forward);
  return toCanvas(place.placement.apply((offset + part) * place.sizes.base, y));
}

test('a press anywhere on a base starts the strand at that base, and it ends at the base the pointer is on', async () => {
  const rows = await onlyScaffold();
  const { helix, forward } = rows[0]!, start = offsetInside(helix, forward, 6);
  await userEvent.keyboard('p');
  // near the right side of the first base, to near the left side of the last
  const from = partOfBase(helix, start, forward, 0.85), to = partOfBase(helix, start + 4, forward, 0.15);
  await press(from.x, from.y);
  for (const t of [0.5, 1]) await moveTo(from.x + (to.x - from.x) * t, to.y);
  await release(to.x, to.y);
  const added = app.state.design!.strands.filter((s) => domainsOf(s).some((d) => d.helix === helix && d.forward === forward));
  expect(added.map(describeDomains)).toEqual([[{ helix, forward, start, end: start + 5 }]]);
});

test('a press with the pencil left of where a helix starts draws no strand', async () => {
  const rows = await onlyScaffold();
  const { helix, forward } = rows[0]!, { minOffset } = app.state.design!.helices.get(helix)!;
  // zoomed out about the start of the helix, so that there is room left of it
  const rect = canvas.getBoundingClientRect(), left = baseOnCanvas(helix, minOffset, forward);
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 300, clientX: rect.left + left.x, clientY: rect.top + left.y, bubbles: true, cancelable: true }));
  view = await viewOf(canvas, () => probe.main);
  app.dispatch({ type: 'clearSelection' });
  await userEvent.keyboard('p');
  const before = app.state.design!;
  const from = partOfBase(helix, minOffset - 3, forward, 0.5), to = partOfBase(helix, minOffset + 3, forward, 0.5);
  expect(from.x).toBeGreaterThan(5);
  await press(from.x, from.y);
  for (const t of [0.5, 1]) await moveTo(from.x + (to.x - from.x) * t, to.y);
  await release(to.x, to.y);
  expect(app.state.design).toBe(before);
});

/**
 * Two new strands on empty rows of two helices, so that a 3' end of the first and the 5' end of the second are at different
 * offsets, and are not offered as a faint crossover: their ends' positions on the canvas.
 */
async function twoStrands() {
  const rows = await onlyScaffold();
  const [a, b] = rows.filter((row, i) => rows.findIndex((r) => r.helix === row.helix) === i);
  expect(b).toBeDefined();
  const offset = Math.max(offsetInside(a!.helix, a!.forward, 8), offsetInside(b!.helix, b!.forward, 8));
  app.dispatch({ type: 'addStrand', helix: a!.helix, forward: a!.forward, start: offset - 6, end: offset });
  app.dispatch({ type: 'addStrand', helix: b!.helix, forward: b!.forward, start: offset + 2, end: offset + 8 });
  await nextFrame();
  const design = app.state.design!;
  const first = design.strands.find((s) => domainsOf(s)[0]!.helix === a!.helix && domainsOf(s)[0]!.forward === a!.forward)!;
  const second = design.strands.find((s) => domainsOf(s)[0]!.helix === b!.helix && domainsOf(s)[0]!.forward === b!.forward)!;
  const d1 = domainsOf(first)[0]!, d2 = domainsOf(second)[0]!;
  const end3 = baseOnCanvas(d1.helix, d1.forward ? d1.end - 1 : d1.start, d1.forward);
  const end5 = baseOnCanvas(d2.helix, d2.forward ? d2.start : d2.end - 1, d2.forward);
  return { first, second, end3, end5 };
}

test("with the pencil, a click on a 3' end and then on a 5' end of another strand joins them by a crossover", async () => {
  const { first, second, end3, end5 } = await twoStrands();
  await userEvent.keyboard('p');
  const before = app.state.design!;
  await userEvent.click(canvas, { position: end3 });
  expect(pencil.pending).toBeDefined();
  expect(app.state.design).toBe(before);
  await userEvent.click(canvas, { position: end5 });
  expect(pencil.pending).toBeUndefined();
  const after = app.state.design!;
  expect(after.strands).toHaveLength(before.strands.length - 1);
  const joined = after.strands.find((s) => !before.strands.includes(s))!;
  expect(describeDomains(joined)).toEqual([...describeDomains(first), ...describeDomains(second)]);
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(app.state.design).toBe(before);
});

test("with the pencil, a click on a 5' end and then on a 3' end also joins them, 3' strand first", async () => {
  const { first, second, end3, end5 } = await twoStrands();
  await userEvent.keyboard('p');
  const before = app.state.design!;
  await userEvent.click(canvas, { position: end5 });
  await userEvent.click(canvas, { position: end3 });
  const joined = app.state.design!.strands.find((s) => !before.strands.includes(s))!;
  expect(describeDomains(joined)).toEqual([...describeDomains(first), ...describeDomains(second)]);
});

test('Escape after a click on an end stops drawing the crossover, so the next end starts one', async () => {
  const { end3, end5 } = await twoStrands();
  await userEvent.keyboard('p');
  const before = app.state.design!;
  await userEvent.click(canvas, { position: end3 });
  await moveTo(end5.x + 30, end5.y);
  // the line of the crossover follows the pointer, to within the rounding of the pointer to whole pixels, which WebKit does
  const away = Math.hypot(pencil.pointer![0] - (view.x + (end5.x + 30) / view.zoom), pencil.pointer![1] - (view.y + end5.y / view.zoom));
  expect(away).toBeLessThan(2 / view.zoom);
  await userEvent.keyboard('{Escape}');
  expect(pencil.pending).toBeUndefined();
  await userEvent.click(canvas, { position: end5 });
  expect(app.state.design).toBe(before);
  expect(pencil.pending?.from.is5p).toBe(true);
});

/**
 * Zooms the side view out about its middle, as it is fit to the helices, which leaves no room for another, and learns
 * where it shows the page again, with a click in the select mode.
 */
async function zoomOutSide() {
  const rect = sideCanvas.getBoundingClientRect();
  sideCanvas.dispatchEvent(new WheelEvent('wheel', {
    deltaY: 500, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true,
  }));
  sideView = await viewOf(sideCanvas, () => probe.side);
}

/** The free spot nearest to some helix of the shown group in the side view, inside the side canvas, as a canvas position. */
function freeSpot() {
  const design = app.state.design!, group = probe.group!(), rect = sideCanvas.getBoundingClientRect();
  const circles = sideCircles(design, group);
  for (const { cx, cy, r } of circles) {
    for (let k = 0; k < 12; k++) {
      const angle = (k / 12) * 2 * Math.PI, p: Point = [cx + 2.6 * r * Math.cos(angle), cy + 2.6 * r * Math.sin(angle)];
      const spot = newHelixSpot(design, group, p);
      if (!spot?.gridPosition) continue;
      const position = toCanvas([spot.cx, spot.cy], sideView);
      if (position.x > 5 && position.y > 5 && position.x < rect.width - 5 && position.y < rect.height - 5) return { spot, position };
    }
  }
  throw new Error('no free spot inside the side view');
}

test('with the pencil, a click on a free spot of the side view adds a helix there, and a click on it removes it', async () => {
  await zoomOutSide();
  await userEvent.keyboard('p');
  const before = app.state.design!, idxs = [...before.helices.keys()];
  const { spot, position } = freeSpot();
  // hovering shows where the helix would go
  await userEvent.pointer({ target: sideCanvas, coords: position });
  expect(pencil.side).toBeDefined();
  await userEvent.click(sideCanvas, { position });
  const after = app.state.design!;
  expect(after.helices.size).toBe(before.helices.size + 1);
  const added = [...after.helices.values()].find((h) => !idxs.includes(h.idx))!;
  expect(added.gridPosition).toEqual(spot.gridPosition);
  expect(added.group).toBe(probe.group!());

  await userEvent.click(sideCanvas, { position });
  expect([...app.state.design!.helices.keys()]).toEqual(idxs);
  // both are undone, one at a time
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(app.state.design!.helices.size).toBe(before.helices.size + 1);
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(app.state.design).toBe(before);
});

test('without the pencil, a click on a free spot of the side view adds no helix', async () => {
  await zoomOutSide();
  const before = app.state.design!;
  const { position } = freeSpot();
  await userEvent.click(sideCanvas, { position });
  expect(app.state.design!.helices).toBe(before.helices);
});

test('with the pencil, a click on a helix with domains asks first, and removes it with its domains only if confirmed', async () => {
  await userEvent.keyboard('p');
  const before = app.state.design!, group = probe.group!();
  const circle = sideCircles(before, group).find(({ helix }) => before.strands.some((s) => domainsOf(s).some((d) => d.helix === helix.idx)))!;
  const position = toCanvas([circle.cx, circle.cy], sideView), idx = circle.helix.idx;
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  try {
    await userEvent.click(sideCanvas, { position });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]![0]).toContain(`helix ${idx}`);
    expect(app.state.design).toBe(before);
    confirm.mockReturnValue(true);
    await userEvent.click(sideCanvas, { position });
    const after = app.state.design!;
    expect(after.helices.has(idx)).toBe(false);
    expect(after.strands.some((s) => domainsOf(s).some((d) => d.helix === idx))).toBe(false);
  } finally {
    confirm.mockRestore();
  }
});
