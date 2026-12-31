// The whole app in Chrome: a loaded example, real clicks on the main view, keys, and the View menu.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { loaded, loadExample } from '../src/app/files.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { baseCenter, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import type { Strand } from '../src/state/design.ts';
import { partKey } from '../src/state/parts.ts';
import type { MainScene } from '../src/view/drawMain.ts';
import { pick } from '../src/view/pick.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

/**
 * The main view's handler, wrapped to learn the scene it draws and, from a click, where the canvas shows the page: the
 * point and slop of a click give the view, as LayerCanvas keeps it private.
 */
const probe = vi.hoisted(() => ({
  scene: undefined as (() => MainScene | undefined) | undefined,
  last: undefined as { at: Point; slop: number } | undefined,
}));
vi.mock('../src/app/mouse.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app/mouse.ts')>();
  const mainPointer: typeof actual.mainPointer = (scene) => {
    probe.scene = scene;
    const handler = actual.mainPointer(scene);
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
  // as the body, which main.ts mounts the app in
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
  // a click in a corner, which is undone below in case it selected something
  const corner = { x: 2, y: 2 };
  await userEvent.click(canvas, { position: corner });
  expect(probe.last).toBeDefined();
  const { at, slop } = probe.last!, zoom = SLOP / slop;
  view = { x: at[0] - corner.x / zoom, y: at[1] - corner.y / zoom, zoom };
  app.dispatch({ type: 'clearSelection' });
});

afterEach(() => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  Object.assign(loaded, { filename: null, error: null });
  target.remove();
});

/** The position on the canvas of a page point. */
const toCanvas = ([x, y]: Point) => ({ x: (x - view.x) * view.zoom, y: (y - view.y) * view.zoom });

/**
 * A point in the middle of a long domain of each strand, inside the canvas, where that domain is on top, with the
 * key of the strand's part, and the domain's helix, direction and offset there.
 */
function domainPoints() {
  const scene = probe.scene!()!, rect = canvas.getBoundingClientRect();
  const points: { strand: Strand; key: string; helix: number; forward: boolean; offset: number; position: { x: number; y: number } }[] = [];
  for (const strand of scene.design.strands) {
    for (const ss of strand.substrands) {
      if (ss.type !== 'domain' || ss.end - ss.start < 12) continue;
      const offset = Math.floor((ss.start + ss.end) / 2), place = scene.places.get(ss.helix)!;
      const p = place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, ss.forward));
      const position = toCanvas(p);
      if (position.x < 5 || position.y < 5 || position.x > rect.width - 5 || position.y > rect.height - 5) continue;
      const [hit] = pick(scene, scene.design.strands, p, 0);
      if (hit?.strand !== strand || hit.parts[0]?.kind !== 'domain' || hit.offset !== offset) continue;
      points.push({ strand, key: partKey(hit.parts.at(-1)!), helix: ss.helix, forward: ss.forward, offset, position });
      break;
    }
  }
  return points;
}

test('a click on a strand selects it, Shift+click adds another, and Esc unselects them', async () => {
  const [a, b] = domainPoints();
  expect(b).toBeDefined();
  await userEvent.click(canvas, { position: a!.position });
  expect([...app.state.selection.keys()]).toEqual([a!.key]);
  await userEvent.click(canvas, { position: b!.position, modifiers: ['Shift'] });
  expect(new Set(app.state.selection.keys())).toEqual(new Set([a!.key, b!.key]));
  await userEvent.keyboard('{Escape}');
  expect(app.state.selection.size).toBe(0);
});

test('a plain click on another strand selects only it', async () => {
  const [a, b] = domainPoints();
  await userEvent.click(canvas, { position: a!.position });
  await userEvent.click(canvas, { position: b!.position });
  expect([...app.state.selection.keys()]).toEqual([b!.key]);
});

test('pressing n and clicking a domain nicks it there, and Ctrl+Z undoes the nick', async () => {
  const [a] = domainPoints(), before = app.state.design!;
  await userEvent.keyboard('n');
  expect([...app.state.editModes]).toEqual(['nick']);
  await userEvent.click(canvas, { position: a!.position });
  const after = app.state.design!;
  expect(after.strands).toHaveLength(before.strands.length + 1);
  // one strand now ends where the click was, and the other starts there
  const ends = after.strands.flatMap((strand) => strand.substrands).filter((ss) => ss.type === 'domain' && ss.helix === a!.helix && ss.forward === a!.forward);
  expect(ends.some((ss) => ss.type === 'domain' && (a!.forward ? ss.end : ss.start) === a!.offset)).toBe(true);
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(app.state.design).toBe(before);
});

test("the DNA sequences checkbox in the View menu's DNA submenu turns the setting off and on", async () => {
  expect(settings.showDna).toBe(true);
  await userEvent.click(page.getByRole('menuitem', { name: 'View' }));
  await userEvent.hover(page.getByRole('menuitem', { name: 'DNA ▸', exact: true }));
  // a check mark comes before the label when it is checked
  const showDna = page.getByRole('menuitemcheckbox', { name: /^(✓ ?)?DNA sequences$/ });
  await userEvent.click(showDna);
  expect(settings.showDna).toBe(false);
  await expect.element(showDna).toHaveAttribute('aria-checked', 'false');
  // the menu stays open, as the Dart version's
  await userEvent.click(showDna);
  expect(settings.showDna).toBe(true);
  await expect.element(showDna).toHaveAttribute('aria-checked', 'true');
});

test('typing a letter while a menu is open does not change the edit mode', async () => {
  await userEvent.click(page.getByRole('menuitem', { name: 'View' }));
  await expect.element(page.getByRole('menu')).toBeVisible();
  await userEvent.keyboard('n');
  await userEvent.keyboard('d');
  expect([...app.state.editModes]).toEqual(['select']);
  // once the menu is closed, the keys work again
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
  await userEvent.click(canvas, { position: { x: 2, y: 2 } });
  await userEvent.keyboard('n');
  expect([...app.state.editModes]).toEqual(['nick']);
});

test('Ctrl+A in an edit mode does not select the text of the page, and the browser does not drag such text', () => {
  const isKept = (on: Element, event: Event) => !on.dispatchEvent(event);
  const ctrlA = () => new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true, cancelable: true });
  app.dispatch({ type: 'toggleEditMode', mode: 'nick' });
  expect(isKept(document.body, ctrlA())).toBe(true);
  // but the text of a field
  const field = target.appendChild(document.createElement('input'));
  expect(isKept(field, ctrlA())).toBe(false);
  // and an error message shown in place of the design
  loaded.error = 'an error';
  expect(isKept(document.body, ctrlA())).toBe(false);
  loaded.error = null;
  expect(isKept(canvas, new DragEvent('dragstart', { bubbles: true, cancelable: true }))).toBe(true);
});
