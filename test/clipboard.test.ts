// Copying and pasting: what the keys and mainPointer do to the real store, and the preview. No canvas: the tests call hover,
// press and click as the canvas would. The clipboard itself is replaced, so that tests leave the real one alone.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cancelPaste, clipboard, copyStrands, hoverPaste, pasteFromClipboard, pasteText } from '../src/app/clipboard.svelte.ts';
import { hovering } from '../src/app/hover.svelte.ts';
import { handleKey } from '../src/app/keys.ts';
import { mainPointer } from '../src/app/mouse.ts';
import { app } from '../src/app/store.svelte.ts';
import { baseCenter, placeHelices, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { Design } from '../src/state/design.ts';
import type { EditMode } from '../src/state/editModes.ts';
import type { Part } from '../src/state/parts.ts';
import type { MainScene } from '../src/view/drawMain.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

/** Helix 0: A forward from 0 to 10, crossing over to helix 1 back to 0. Helix 2: B forward from 0 to 8. Helices go to 30. */
const plain: Design = createDesign({
  helices: createHelices(4, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [drawStrand(0, 0).to(10).cross(1).to(0).build(), drawStrand(2, 0).to(8).build()],
});
const A: Part = { kind: 'strand', helix: 0, forward: true, offset: 0 };
const B: Part = { kind: 'strand', helix: 2, forward: true, offset: 0 };

/** Two groups with a strand each. */
const twoGroups: Design = createDesign({
  groups: new Map([
    ['default_group', createGroup({ grid: 'square', helicesViewOrder: [0] })],
    ['Group 2', createGroup({ grid: 'square', helicesViewOrder: [1], position: { x: 0, y: 10, z: 0 } })],
  ]),
  helices: [
    { idx: 0, group: 'default_group', maxOffset: 30, gridPosition: { h: 0, v: 0 } },
    { idx: 1, group: 'Group 2', maxOffset: 30, gridPosition: { h: 0, v: 0 } },
  ],
  strands: [drawStrand(0, 0).to(10).build(), drawStrand(1, 0).to(10).build()],
});

const now = () => app.state.design!;
const scene = (): MainScene => ({ design: now(), places: placeHelices(now(), undefined, settings.invertY), settings });
const main = mainPointer(() => app.state.design ? scene() : undefined, () => 'default_group');
const at = (helix: number, offset: number, forward = true): Point => {
  const place = scene().places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
};
const event = (keys: object = {}) => ({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, button: 0, ...keys }) as PointerEvent;
const click = (p: Point, keys = {}) => main.click!(event(keys), p, 2);
const press = (key: string, keys: object = {}) =>
  handleKey({ key, code: `Key${key.toUpperCase()}`, repeat: false, ...event(keys), target: null } as unknown as KeyboardEvent, 'default_group');
const domainsOf = (i: number) => now().strands[i]!.substrands.map((ss) => ss.type === 'domain' ? [ss.helix, ss.start, ss.end] : ss.type);

let written: string[], alerts: string[], readText: () => Promise<string>;
beforeEach(() => {
  written = [];
  alerts = [];
  readText = async () => written.at(-1) ?? '';
  // handleKey compares the target with it
  vi.stubGlobal('Element', class {});
  vi.stubGlobal('alert', (text: string) => alerts.push(text));
  vi.stubGlobal('navigator', { platform: '', clipboard: { writeText: async (text: string) => { written.push(text); }, readText: () => readText() } });
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  app.state = INITIAL_STATE;
  app.dispatch({ type: 'loadDesign', design: plain });
});
afterEach(() => {
  cancelPaste();
  hovering.part = undefined;
  vi.unstubAllGlobals();
});

/** Copies these strands, and gives the text that is on the clipboard then. */
const copy = (...parts: Part[]): string => {
  app.dispatch({ type: 'select', parts, how: 'only' });
  copyStrands();
  return written.at(-1)!;
};

describe('copying', () => {
  test('Ctrl+C copies the selected strands, in every edit mode, and without any leaves the key to the browser', () => {
    expect(press('c', { ctrlKey: true })).toBe(false);
    app.dispatch({ type: 'select', parts: [B], how: 'only' });
    app.dispatch({ type: 'toggleEditMode', mode: 'nick' });
    expect(press('c', { metaKey: true })).toBe(true);
    expect(written).toHaveLength(1);
    expect(JSON.parse(written[0]!).strands).toHaveLength(1);
    expect(press('c', { ctrlKey: true, altKey: true })).toBe(false);
    expect(written).toHaveLength(1);
  });

  test('strands of several groups are not copied, and it says why', () => {
    app.dispatch({ type: 'loadDesign', design: twoGroups });
    copy({ ...A }, { ...A, helix: 1 });
    expect(written).toEqual([]);
    expect(alerts).toEqual(['Cannot copy strands unless they are all on the same helix group.']);
  });
});

describe('pasting with the mouse', () => {
  test('the strands follow the pointer, and a click puts them there and ends it', () => {
    pasteText(copy(B), false);
    expect(main.hover!(at(3, 12), 2)).toEqual({ cursor: 'default' });
    expect(clipboard.pasting!.place).toMatchObject({ to: { helix: 3, offset: 12, forward: true }, preview: { allowed: true } });
    click(at(3, 15));
    expect(clipboard.pasting).toBeUndefined();
    expect(domainsOf(2)).toEqual([[3, 15, 23]]);
    expect(app.state.undoRedo.undo.map((item) => item.description)).toEqual(['paste strands']);
    // the next click is an ordinary one again
    click(at(0, 3));
    expect(now().strands).toHaveLength(3);
  });

  test('without the pointer in the view they are where they were copied from, and leaving the view keeps their place', () => {
    pasteText(copy(B), false);
    hoverPaste(scene());
    expect(clipboard.pasting!.place).toMatchObject({ to: { helix: 2, offset: 0, forward: true }, preview: { allowed: false } });
    main.hover!(at(3, 12), 2);
    main.hover!(undefined, 2);
    expect(clipboard.pasting!.place!.to).toMatchObject({ helix: 3, offset: 12 });
  });

  test('a click where there is no room does nothing, and the paste goes on', () => {
    pasteText(copy(B), false);
    click(at(2, 4));
    expect(now().strands).toHaveLength(2);
    expect(app.state.undoRedo.undo).toEqual([]);
    expect(clipboard.pasting!.place!.preview.allowed).toBe(false);
    // off the bottom helix, A has no place at all: the preview stays where it was
    pasteText(copy(A), false);
    main.hover!(at(2, 12), 2);
    main.hover!(at(3, 12), 2);
    expect(clipboard.pasting!.place!.to).toMatchObject({ helix: 2 });
  });

  test.each<EditMode>(['select', 'ropeSelect', 'pencil', 'nick', 'ligate', 'insertion', 'deletion', 'moveGroup'])(
    'in %s mode, only the paste takes the click, and drags only pan', (mode) => {
      if (mode !== 'select') app.dispatch({ type: 'toggleEditMode', mode });
      pasteText(copy(B), false);
      for (const keys of [{}, { shiftKey: true }, { ctrlKey: true }]) {
        expect(main.press!(event(keys), at(0, 4), 2)).toBeUndefined();
        expect(main.boxes!(event(keys))).toBe(false);
        expect(main.crosshair!(event(keys))).toBe(false);
      }
      const before = now();
      click(at(0, 4));
      expect(now()).toBe(before);
      click(at(0, 14));
      expect(now().strands).toHaveLength(3);
    });

  test('nothing glows under the strands to paste', () => {
    main.hover!(at(0, 4), 2);
    expect(hovering.part).toEqual(A);
    pasteText(copy(B), false);
    main.hover!(at(0, 4), 2);
    expect(hovering.part).toBeUndefined();
  });

  test('Escape stops it and keeps the selection; an edit stops it too', () => {
    const text = copy(B);
    pasteText(text, false);
    press('Escape');
    expect(clipboard.pasting).toBeUndefined();
    expect(app.state.selection.size).toBe(1);
    pasteText(text, false);
    app.dispatch({ type: 'nick', helix: 0, forward: true, offset: 5 });
    expect(clipboard.pasting).toBeUndefined();
  });

  test('a rope begun before is dropped, so that releasing its key pastes nothing', () => {
    app.dispatch({ type: 'toggleEditMode', mode: 'ropeSelect' });
    main.press!(event({ ctrlKey: true }), at(0, 14), 2);
    pasteText(copy(B), false);
    main.hover!(at(3, 12), 2);
    main.keysReleased!();
    expect(now().strands).toHaveLength(2);
    expect(clipboard.pasting).toBeDefined();
  });

  test('turning off that helices get longer also changes what is allowed where the strands already are', () => {
    settings.dynamicallyUpdateHelices = true;
    pasteText(copy(B), false);
    main.hover!(at(3, 26), 2);
    expect(clipboard.pasting!.place!.preview.allowed).toBe(true);
    settings.dynamicallyUpdateHelices = false;
    click(at(3, 26));
    expect(now().strands).toHaveLength(2);
    expect(clipboard.pasting).toBeDefined();
    expect(clipboard.pasting!.place).toBeUndefined();
  });

  test('past the end of a helix only while helices get longer', () => {
    const text = copy(B);
    pasteText(text, false);
    click(at(3, 26));
    expect(now().strands).toHaveLength(2);
    settings.dynamicallyUpdateHelices = true;
    click(at(3, 27));
    expect(domainsOf(2)).toEqual([[3, 27, 35]]);
    expect(now().helices.get(3)!.maxOffset).toBe(35);
  });

  test('into another design', () => {
    const text = copy(A);
    app.dispatch({ type: 'loadDesign', design: createDesign({ helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square' }) });
    pasteText(text, false);
    click(at(0, 5));
    expect(domainsOf(0)).toEqual([[0, 5, 15], [1, 5, 15]]);
  });
});

describe('autopaste', () => {
  test('continues in the direction of the first paste', () => {
    const text = copy(B);
    pasteText(text, false);
    click(at(2, 10));
    pasteText(text, true);
    expect(domainsOf(3)).toEqual([[2, 20, 28]]);
    expect(clipboard.pasting).toBeUndefined();
  });

  test('ends a paste with the mouse', () => {
    const text = copy(B);
    pasteText(text, false);
    pasteText(text, true);
    expect(clipboard.pasting).toBeUndefined();
    expect(now().strands).toHaveLength(3);
  });

  test('says so if there is no place', () => {
    app.dispatch({ type: 'loadDesign', design: createDesign({ helices: createHelices(1, 'square').map((h) => ({ ...h, maxOffset: 8 })), grid: 'square', strands: [drawStrand(0, 0).to(8).build()] }) });
    pasteText(copy(A), true);
    expect(now().strands).toHaveLength(1);
    expect(alerts).toHaveLength(1);
  });
});

test('the setting for colors', () => {
  const text = copy(B);
  pasteText(text, true);
  expect(now().strands[2]!.color).toEqual(now().strands[1]!.color);
  settings.pastedStrandsKeepColor = false;
  pasteText(text, false);
  click(at(3, 15));
  expect(now().strands[3]!.color).not.toEqual(now().strands[1]!.color);
});

test('something else on the clipboard is not pasted, and it says so', () => {
  for (const text of ['', 'hello', '{"strands": []}']) pasteText(text, false);
  expect(clipboard.pasting).toBeUndefined();
  expect(alerts).toHaveLength(3);
});

test('the menu reads the clipboard itself, and says so if the browser does not let it', async () => {
  copy(B);
  await pasteFromClipboard(false);
  expect(clipboard.pasting).toBeDefined();
  cancelPaste();
  readText = () => Promise.reject(new Error('denied'));
  await pasteFromClipboard(false);
  expect(clipboard.pasting).toBeUndefined();
  expect(alerts[0]).toContain('denied');
});

test('with an inverted y-axis, the topmost helix, the last one, goes to the pointer', () => {
  settings.invertY = true;
  pasteText(copy(A), false);
  click(at(3, 15, false));
  expect(domainsOf(2)).toEqual([[2, 15, 25], [3, 15, 25]]);
  expect(app.state.lastPaste).toMatchObject({ to: { helix: 3, offset: 15, forward: false }, step: { rowsDown: 2, offsetsRight: 15, flip: false } });
});

test('inverting the y-axis during a paste does not change where it goes', () => {
  pasteText(copy(A), false);
  settings.invertY = true;
  hoverPaste(scene(), at(2, 15));
  const [preview] = clipboard.pasting!.place!.preview.strands!;
  click(at(2, 15));
  expect(domainsOf(2)).toEqual([[2, 15, 25], [3, 15, 25]]);
  expect(preview!.substrands.map((ss) => ss.type === 'domain' && ss.helix)).toEqual([2, 3]);
});
