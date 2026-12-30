// The rope select mode in the whole app in Chrome, with real keys and pointer input, and the Edit menu's setting for what
// is only partly inside.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { loaded, loadExample } from '../src/app/files.svelte.ts';
import { cancelRope, rope } from '../src/app/rope.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { baseCenter, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import type { Domain, Strand } from '../src/state/design.ts';
import type { MainScene } from '../src/view/drawMain.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

/**
 * The main view's handler, wrapped to learn its scene and, from a click, where the canvas shows the page: the point and
 * slop of a click give the view, as LayerCanvas keeps it private.
 */
const probe = vi.hoisted(() => ({
  scene: undefined as (() => MainScene | undefined) | undefined,
  click: undefined as { at: Point; slop: number } | undefined,
}));
vi.mock('../src/app/mouse.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app/mouse.ts')>();
  const mainPointer: typeof actual.mainPointer = (scene, group) => {
    probe.scene = scene;
    const handler = actual.mainPointer(scene, group);
    return { ...handler, click(event, at, slop) { probe.click = { at, slop }; handler.click!(event, at, slop); } };
  };
  return { ...actual, mainPointer };
});

/** The slop of a click, in CSS pixels, as in canvas.svelte.ts. */
const SLOP = 2;
/** The offsets of the strands: each starts at START and has LENGTH bases. */
const START = 100, LENGTH = 40;
/** The helices of the strands, all forward. */
const TOP = 0, MIDDLE = 2, BOTTOM = 4;

let target: HTMLDivElement;
let canvas: HTMLCanvasElement;
/** The page point at the top left of the canvas, and CSS pixels per page unit. */
let view: { x: number; y: number; zoom: number };

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const firstDomain = (strand: Strand) => strand.substrands.find((ss): ss is Domain => ss.type === 'domain')!;

/** The app showing the helices of an example with only three strands on them, one below the other. */
beforeEach(async () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  probe.click = undefined;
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
  const strands = app.state.design!.strands.map((s) => { const d = firstDomain(s); return { helix: d.helix, forward: d.forward, offset: d.start }; });
  app.dispatch({ type: 'deleteStrands', strands });
  for (const helix of [TOP, MIDDLE, BOTTOM]) app.dispatch({ type: 'addStrand', helix, forward: true, start: START, end: START + LENGTH });
  expect(app.state.design!.strands).toHaveLength(3);
  await nextFrame();
  const corner = { x: 2, y: 2 };
  await userEvent.click(canvas, { position: corner });
  const { at, slop } = probe.click!, zoom = SLOP / slop;
  view = { x: at[0] - corner.x / zoom, y: at[1] - corner.y / zoom, zoom };
  app.dispatch({ type: 'clearSelection' });
});

afterEach(async () => {
  await userEvent.cleanup();
  cancelRope();
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  Object.assign(loaded, { filename: null, error: null });
  target.remove();
});

/** The position on the canvas `down` bases below the middle of the base at `offset`, in the row of the strands. */
function at(helix: number, offset: number, down = 0) {
  const place = probe.scene!()!.places.get(helix)!, { base } = place.sizes;
  const [x, y] = baseCenter(place.y, base, offset, true), p = place.placement.apply(x, y + down * base);
  const position = { x: (p[0] - view.x) * view.zoom, y: (p[1] - view.y) * view.zoom }, rect = canvas.getBoundingClientRect();
  expect(position.x > 0 && position.y > 0 && position.x < rect.width && position.y < rect.height, 'inside the canvas').toBe(true);
  return position;
}

type Position = ReturnType<typeof at>;

/** A rectangle around the bases from `start` to `end` of a row. */
const around = (helix: number, start: number, end: number): Position[] =>
  [at(helix, start, -1.5), at(helix, end, -1.5), at(helix, end, 1.5), at(helix, start, 1.5)];

async function clickEach(corners: readonly Position[]) {
  for (const position of corners) await userEvent.click(canvas, { position });
}

/** The helices of the selected strands. */
const selected = () => [...app.state.selection.values()].map(({ kind, helix }) => { expect(kind).toBe('strand'); return helix; }).sort();

const LEFT = START - 5, RIGHT = START + LENGTH + 5;

test('r turns on rope select, and clicking corners around a strand with Shift held and releasing Shift selects it', async () => {
  await userEvent.keyboard('r');
  expect([...app.state.editModes]).toEqual(['ropeSelect']);
  const corners = around(TOP, LEFT, RIGHT), before = app.state.design;
  await userEvent.keyboard('{Shift>}');
  await clickEach(corners);
  expect(rope.corners).toHaveLength(4);
  // the corners are where the clicks were, to within the rounding of the pointer to device pixels
  rope.corners.forEach(([x, y], k) => {
    expect(Math.abs((x - view.x) * view.zoom - corners[k]!.x)).toBeLessThan(1);
    expect(Math.abs((y - view.y) * view.zoom - corners[k]!.y)).toBeLessThan(1);
  });
  expect(app.state.selection.size).toBe(0);
  await userEvent.keyboard('{/Shift}');
  expect(selected()).toEqual([TOP]);
  expect(rope.corners).toEqual([]);
  expect(app.state.design).toBe(before);
});

test('a rope that goes around two strands and leaves out the one between them selects the two', async () => {
  await userEvent.keyboard('r');
  // A C, open to the right, with the middle strand in its opening. It starts at an inner corner, as the polygon must not
  // cross itself after any of the clicks.
  const inner = START - 3;
  const corners = [
    at(TOP, inner, 1.5), at(TOP, RIGHT, 1.5), at(TOP, RIGHT, -1.5), at(TOP, LEFT, -1.5),
    at(BOTTOM, LEFT, 1.5), at(BOTTOM, RIGHT, 1.5), at(BOTTOM, RIGHT, -1.5), at(BOTTOM, inner, -1.5),
  ];
  await userEvent.keyboard('{Shift>}');
  await clickEach(corners);
  expect(rope.corners).toHaveLength(8);
  await userEvent.keyboard('{/Shift}');
  expect(selected()).toEqual([TOP, BOTTOM]);
});

test('a second rope with Shift adds to the selection, and one with Ctrl toggles', async () => {
  await userEvent.keyboard('r');
  for (const helix of [TOP, MIDDLE]) {
    await userEvent.keyboard('{Shift>}');
    await clickEach(around(helix, LEFT, RIGHT));
    await userEvent.keyboard('{/Shift}');
  }
  expect(selected()).toEqual([TOP, MIDDLE]);
  await userEvent.keyboard('{Control>}');
  await clickEach(around(TOP, LEFT, RIGHT));
  await userEvent.keyboard('{/Control}');
  expect(selected()).toEqual([MIDDLE]);
});

test('in the rope select mode, one Shift+click on a strand selects it when Shift is released', async () => {
  await userEvent.keyboard('r');
  await userEvent.keyboard('{Shift>}');
  await clickEach([at(MIDDLE, START + 10)]);
  expect(app.state.selection.size).toBe(0);
  await userEvent.keyboard('{/Shift}');
  expect(selected()).toEqual([MIDDLE]);
});

test('Escape drops the rope, and releasing Shift then selects nothing', async () => {
  await userEvent.keyboard('r');
  await userEvent.keyboard('{Shift>}');
  await clickEach(around(TOP, LEFT, RIGHT));
  await userEvent.keyboard('{Escape}');
  expect(rope.corners).toEqual([]);
  await userEvent.keyboard('{/Shift}');
  expect(app.state.selection.size).toBe(0);
});

const ropeAroundHalf = async () => {
  await userEvent.keyboard('{Shift>}');
  await clickEach(around(TOP, LEFT, START + LENGTH / 2));
  await userEvent.keyboard('{/Shift}');
};

test("the Edit menu's Selection box intersection checkbox changes the setting, and ropes then select what is partly inside", async () => {
  await userEvent.keyboard('r');
  await ropeAroundHalf();
  expect(app.state.selection.size).toBe(0);

  expect(settings.selectionBoxIntersection).toBe(false);
  const openSubmenu = async () => {
    await userEvent.click(page.getByRole('menuitem', { name: 'Edit' }));
    await userEvent.hover(page.getByRole('menuitem', { name: /^Copy\/Paste\/Select/ }));
  };
  await openSubmenu();
  // a check mark comes before the label when it is checked
  const checkbox = page.getByRole('menuitemcheckbox', { name: /^(✓ ?)?Selection box intersection$/ });
  await expect.element(checkbox).toHaveAttribute('aria-checked', 'false');
  await userEvent.click(checkbox);
  expect(settings.selectionBoxIntersection).toBe(true);
  await expect.element(checkbox).toHaveAttribute('aria-checked', 'true');
  await userEvent.keyboard('{Escape}');
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('menu')).not.toBeInTheDocument();

  await ropeAroundHalf();
  expect(selected()).toEqual([TOP]);

  await openSubmenu();
  await userEvent.click(checkbox);
  expect(settings.selectionBoxIntersection).toBe(false);
  await expect.element(checkbox).toHaveAttribute('aria-checked', 'false');
});
