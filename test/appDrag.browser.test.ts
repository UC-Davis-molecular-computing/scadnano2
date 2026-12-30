// Dragging in the whole app in Chrome, with real pointer input: a staple, and the slice bar.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { dragging } from '../src/app/drags.svelte.ts';
import { loaded, loadExample } from '../src/app/files.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { baseCenter, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import type { Domain, Strand } from '../src/state/design.ts';
import { sliceBarRect, type MainScene } from '../src/view/drawMain.ts';
import { pick } from '../src/view/pick.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

/**
 * The main view's handler, wrapped to learn the scene it draws, the group shown in the side view, and, from a click,
 * where the canvas shows the page: the point and slop of a click give the view, as LayerCanvas keeps it private.
 */
const probe = vi.hoisted(() => ({
  scene: undefined as (() => MainScene | undefined) | undefined,
  group: undefined as (() => string) | undefined,
  last: undefined as { at: Point; slop: number } | undefined,
}));
vi.mock('../src/app/mouse.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app/mouse.ts')>();
  const mainPointer: typeof actual.mainPointer = (scene, group) => {
    probe.scene = scene;
    probe.group = group;
    const handler = actual.mainPointer(scene, group);
    return { ...handler, click(event, at, slop) { probe.last = { at, slop }; handler.click!(event, at, slop); } };
  };
  return { ...actual, mainPointer };
});

/** The slop of a click, in CSS pixels, as in canvas.svelte.ts. */
const SLOP = 2;

let target: HTMLDivElement;
let canvas: HTMLCanvasElement;
/** Where the canvas shows the page: the page point at its top left, and CSS pixels per page unit. */
let view: { x: number; y: number; zoom: number };

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

beforeEach(async () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  probe.last = undefined;
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
  await render(App, { target });
  await loadExample('6_helix_origami_rectangle');
  expect(loaded.error).toBeNull();
  await expect.poll(() => target.querySelector<HTMLCanvasElement>('.main canvas')).toBeTruthy();
  canvas = target.querySelector<HTMLCanvasElement>('.main canvas')!;
  // fit() runs in the frame after the drawings are made
  await nextFrame();
  await nextFrame();
  const corner = { x: 2, y: 2 };
  await userEvent.click(canvas, { position: corner });
  expect(probe.last).toBeDefined();
  const { at, slop } = probe.last!, zoom = SLOP / slop;
  view = { x: at[0] - corner.x / zoom, y: at[1] - corner.y / zoom, zoom };
  app.dispatch({ type: 'clearSelection' });
});

afterEach(async () => {
  await userEvent.cleanup();
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  Object.assign(loaded, { filename: null, error: null });
  target.remove();
});

/** The position on the canvas of a page point. */
const toCanvas = ([x, y]: Point) => ({ x: (x - view.x) * view.zoom, y: (y - view.y) * view.zoom });

const press = (x: number, y: number) => userEvent.pointer({ target: canvas, coords: { x, y }, keys: '[MouseLeft>]' });
const moveTo = (x: number, y: number) => userEvent.pointer({ target: canvas, coords: { x, y } });
const release = (x: number, y: number) => userEvent.pointer({ target: canvas, coords: { x, y }, keys: '[/MouseLeft]' });

/** Drags from one canvas position to another, in a few steps. */
async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
  await press(from.x, from.y);
  for (const t of [0.25, 0.5, 0.75, 1]) await moveTo(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
  await release(to.x, to.y);
}

const domainsOf = (strand: Strand) => strand.substrands.filter((ss): ss is Domain => ss.type === 'domain');
const describeDomains = (strand: Strand) => domainsOf(strand).map(({ helix, forward, start, end }) => ({ helix, forward, start, end }));

/**
 * A staple with a long domain whose middle is inside the canvas, away from its sides, and on top, on a helix that is not
 * turned: that middle's position on the canvas, and the width of a base on the page.
 */
function chooseStaple(): { strand: Strand; position: { x: number; y: number }; base: number } {
  const scene = probe.scene!()!, rect = canvas.getBoundingClientRect();
  for (const strand of scene.design.strands) {
    if (strand.isScaffold) continue;
    const long = domainsOf(strand).find((d) => d.end - d.start >= 12);
    if (!long) continue;
    const offset = Math.floor((long.start + long.end) / 2), place = scene.places.get(long.helix)!;
    const p = place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, long.forward));
    const position = toCanvas(p);
    if (position.x < 100 || position.y < 5 || position.x > rect.width - 100 || position.y > rect.height - 5) continue;
    if (place.placement.angle !== 0) continue;
    const [hit] = pick(scene, scene.design.strands, p, 0);
    if (hit?.strand === strand) return { strand, position, base: place.sizes.base };
  }
  throw new Error('no staple to drag');
}

test('dragging a staple, alone on its helices, moves it by the offsets dragged, and Ctrl+Z puts it back', async () => {
  const scene = probe.scene!()!, { strand, position, base } = chooseStaple();
  // every other staple is deleted, so the staple has room to move along its helices
  const others = scene.design.strands.filter((s) => !s.isScaffold && s !== strand)
    .map((s) => { const d = domainsOf(s)[0]!; return { helix: d.helix, forward: d.forward, offset: d.start }; });
  app.dispatch({ type: 'deleteStrands', strands: others });
  const before = app.state.design!;
  expect(before.strands.filter((s) => !s.isScaffold)).toHaveLength(1);
  await nextFrame();

  // 3 bases to the right
  const step = base * view.zoom;
  await drag(position, { x: position.x + 3 * step, y: position.y });
  expect(dragging.preview).toBeUndefined();
  const after = app.state.design!;
  expect(after).not.toBe(before);
  const moved = after.strands.filter((s) => !s.isScaffold);
  expect(moved).toHaveLength(1);
  expect(describeDomains(moved[0]!)).toEqual(describeDomains(strand).map((d) => ({ ...d, start: d.start + 3, end: d.end + 3 })));

  await userEvent.keyboard('{Control>}z{/Control}');
  expect(app.state.design).toBe(before);
});

test('Escape during a drag of a staple leaves the design as it was, and removes the preview', async () => {
  const { position: middle } = chooseStaple();
  const before = app.state.design!;
  await press(middle.x, middle.y);
  await moveTo(middle.x + 40, middle.y);
  await moveTo(middle.x + 80, middle.y);
  expect(dragging.preview).toBeDefined();
  await userEvent.keyboard('{Escape}');
  expect(dragging.preview).toBeUndefined();
  await release(middle.x + 80, middle.y);
  expect(app.state.design).toBe(before);
});

test('the slice bar, once shown, follows a drag to the offset under the pointer, and undo does not move it back', async () => {
  settings.showSliceBar = true;
  settings.sliceBarOffset = 20;
  await nextFrame();
  const scene = probe.scene!()!, group = probe.group!();
  const bar = sliceBarRect(scene, group)!;
  expect(bar).toBeDefined();
  expect(bar.offset).toBe(20);
  const middle = toCanvas(bar.place.placement.apply(bar.left + bar.width / 2, bar.top + bar.height / 2));
  const before = app.state.design;
  const step = bar.base * view.zoom;
  await drag(middle, { x: middle.x + 5 * step, y: middle.y + 30 });
  expect(settings.sliceBarOffset).toBe(25);
  // dragging it is not an edit, and selects nothing
  expect(app.state.design).toBe(before);
  expect(app.state.selection.size).toBe(0);
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(settings.sliceBarOffset).toBe(25);
});

test('Escape during a drag of the slice bar puts it back where it was', async () => {
  settings.showSliceBar = true;
  settings.sliceBarOffset = 20;
  await nextFrame();
  const bar = sliceBarRect(probe.scene!()!, probe.group!())!;
  const middle = toCanvas(bar.place.placement.apply(bar.left + bar.width / 2, bar.top + bar.height / 2));
  const step = bar.base * view.zoom;
  await press(middle.x, middle.y);
  await moveTo(middle.x + 4 * step, middle.y);
  await moveTo(middle.x + 8 * step, middle.y);
  expect(settings.sliceBarOffset).toBe(28);
  await userEvent.keyboard('{Escape}');
  expect(settings.sliceBarOffset).toBe(20);
  await release(middle.x + 8 * step, middle.y);
  expect(settings.sliceBarOffset).toBe(20);
});
