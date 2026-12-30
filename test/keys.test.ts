// Keyboard shortcuts of the views: what handleKey does to the real store for each key.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { handleKey } from '../src/app/keys.ts';
import { app } from '../src/app/store.svelte.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup } from '../src/state/createDesign.ts';
import type { Design } from '../src/state/design.ts';
import type { Part } from '../src/state/parts.ts';
import { drawStrand } from './drawStrand.ts';

/**
 * Node has no DOM, so handleKey's `target instanceof Element` needs an Element to compare with. Targets made from this
 * class say whether they are inside a text field or menu by what closest() returns.
 */
class FakeElement {
  readonly inside: boolean;
  constructor(inside: boolean) { this.inside = inside; }
  closest(): object | null { return this.inside ? {} : null; }
}

let fakedElement = false;
beforeAll(() => {
  if (typeof globalThis.Element !== 'undefined') return;
  (globalThis as { Element?: unknown }).Element = FakeElement;
  fakedElement = true;
});

afterAll(() => {
  if (fakedElement) delete (globalThis as { Element?: unknown }).Element;
});

/** Helix 0 in the default group, helix 1 in Group 2 and helix 2 in Group 2 with nothing on it. */
const design: Design = createDesign({
  groups: new Map([
    ['default_group', createGroup({ grid: 'square', helicesViewOrder: [0] })],
    ['Group 2', createGroup({ grid: 'square', helicesViewOrder: [1, 2] })],
  ]),
  helices: [
    { idx: 0, group: 'default_group', maxOffset: 40, gridPosition: { h: 0, v: 0 } },
    { idx: 1, group: 'Group 2', maxOffset: 40, gridPosition: { h: 0, v: 0 } },
    { idx: 2, group: 'Group 2', maxOffset: 40, gridPosition: { h: 0, v: 1 } },
  ],
  strands: [drawStrand(0, 0).to(10).build(), drawStrand(1, 0).to(10).build()],
});

const strand0: Part = { kind: 'strand', helix: 0, forward: true, offset: 0 };
const strand1: Part = { kind: 'strand', helix: 1, forward: true, offset: 0 };

interface Keys {
  readonly code?: string; readonly ctrl?: boolean; readonly meta?: boolean; readonly shift?: boolean; readonly alt?: boolean;
  readonly repeat?: boolean; readonly target?: unknown;
}

/** A KeyboardEvent as far as handleKey looks at it. */
const keyEvent = (key: string, keys: Keys = {}): KeyboardEvent => ({
  key, code: keys.code ?? (/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key),
  ctrlKey: keys.ctrl ?? false, metaKey: keys.meta ?? false, shiftKey: keys.shift ?? false, altKey: keys.alt ?? false,
  repeat: keys.repeat ?? false, target: keys.target ?? null,
}) as unknown as KeyboardEvent;

const press = (key: string, keys: Keys = {}, shownGroup = 'default_group'): boolean => handleKey(keyEvent(key, keys), shownGroup);
const selected = (): Part[] => [...app.state.selection.values()];
const strandCount = (): number => app.state.design!.strands.length;

beforeEach(() => {
  app.state = INITIAL_STATE;
  app.dispatch({ type: 'loadDesign', design });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('Esc clears the selected parts and the selected helices', () => {
  app.dispatch({ type: 'select', parts: [strand0], how: 'only' });
  app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
  expect(press('Escape')).toBe(true);
  expect(app.state.selection.size).toBe(0);
  expect(app.state.selectedHelices.size).toBe(0);
});

describe('undo and redo', () => {
  beforeEach(() => app.dispatch({ type: 'nick', helix: 0, forward: true, offset: 5 }));

  test('Ctrl+Z undoes and Ctrl+Shift+Z redoes', () => {
    expect(strandCount()).toBe(3);
    expect(press('z', { ctrl: true })).toBe(true);
    expect(strandCount()).toBe(2);
    expect(press('Z', { ctrl: true, shift: true })).toBe(true);
    expect(strandCount()).toBe(3);
  });

  test('Ctrl+Y redoes, and Cmd works like Ctrl', () => {
    press('z', { meta: true });
    expect(strandCount()).toBe(2);
    press('y', { ctrl: true });
    expect(strandCount()).toBe(3);
  });

  test('Ctrl+Alt+Z, which is AltGr on some keyboards, does not undo, and Ctrl+Shift+Y does not redo', () => {
    expect(press('z', { ctrl: true, alt: true })).toBe(false);
    expect(strandCount()).toBe(3);
    press('z', { ctrl: true });
    expect(press('Y', { ctrl: true, shift: true })).toBe(false);
    expect(strandCount()).toBe(2);
  });

  test('a Cyrillic key at the place of Z still undoes', () => {
    expect(press('я', { ctrl: true, code: 'KeyZ' })).toBe(true);
    expect(strandCount()).toBe(2);
  });

  test('on AZERTY the letter of the key counts, not its place', () => {
    // the key at the place of Q on a US keyboard gives "a" on AZERTY: no undo
    press('a', { ctrl: true, code: 'KeyQ' });
    expect(strandCount()).toBe(3);
    // the key that gives "z" is at the place of W
    press('z', { ctrl: true, code: 'KeyW' });
    expect(strandCount()).toBe(2);
  });
});

describe('edit modes', () => {
  test('letters toggle edit modes', () => {
    expect(press('n')).toBe(true);
    expect([...app.state.editModes]).toEqual(['nick']);
    press('p');
    expect([...app.state.editModes].sort()).toEqual(['nick', 'pencil']);
    press('s');
    expect([...app.state.editModes]).toEqual(['select']);
  });

  test('a held key that repeats does not toggle again', () => {
    expect(press('n', { repeat: true })).toBe(false);
    expect([...app.state.editModes]).toEqual(['select']);
  });

  test('edit mode letters keep the selection, unlike the toolbar buttons', () => {
    app.dispatch({ type: 'select', parts: [strand0], how: 'only' });
    press('r');
    expect(selected()).toEqual([strand0]);
  });
});

describe('Delete', () => {
  test('deletes the selected parts, and not the selected helices', () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    app.dispatch({ type: 'select', parts: [strand0], how: 'only' });
    app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
    expect(press('Delete')).toBe(true);
    expect(app.state.design!.strands.map((s) => s.substrands[0])).toMatchObject([{ helix: 1 }]);
    expect(app.state.design!.helices.has(1)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  test('deletes selected helices with domains only if the user confirms', () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
    press('Delete');
    expect(app.state.design!.helices.has(1)).toBe(true);
    vi.stubGlobal('confirm', vi.fn(() => true));
    press('Delete');
    expect(app.state.design!.helices.has(1)).toBe(false);
    expect(strandCount()).toBe(1);
  });

  test('deletes selected helices with nothing on them without asking', () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    app.dispatch({ type: 'selectHelices', helices: [2], how: 'add' });
    press('Delete');
    expect(app.state.design!.helices.has(2)).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('select shortcuts', () => {
  test('Ctrl+A selects everything, Ctrl+Shift+A only what is in the shown group', () => {
    expect(press('A', { ctrl: true, shift: true }, 'Group 2')).toBe(true);
    expect(selected()).toEqual([strand1]);
    press('a', { ctrl: true });
    expect(new Set(selected())).toEqual(new Set([strand0, strand1]));
  });

  test('Alt and a letter toggles a select mode', () => {
    expect(press('o', { alt: true })).toBe(true);
    expect(app.state.selectModes.has('domain')).toBe(true);
    press('d', { alt: true });
    expect(app.state.selectModes.has('domain')).toBe(false);
    press('c', { alt: true });
    expect(app.state.selectModes.has('crossover')).toBe(true);
  });

  test('Alt+E turns on all four end modes', () => {
    press('e', { alt: true });
    for (const mode of ['strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p'] as const) {
      expect(app.state.selectModes.has(mode)).toBe(true);
    }
  });

  test('a letter with Option on a Mac gives a symbol, and the place of the key counts', () => {
    press('ø', { alt: true, code: 'KeyO' });
    expect(app.state.selectModes.has('domain')).toBe(true);
  });

  test('select shortcuts do nothing outside the select and rope select modes', () => {
    press('n');
    expect(press('a', { ctrl: true })).toBe(false);
    expect(selected()).toEqual([]);
    expect(press('o', { alt: true })).toBe(false);
    expect(app.state.selectModes.has('domain')).toBe(false);
    press('r');
    expect(press('a', { ctrl: true })).toBe(true);
    expect(selected()).toHaveLength(2);
  });
});

describe('keys typed into fields and menus', () => {
  test('are ignored', () => {
    const inField = new FakeElement(true);
    expect(press('n', { target: inField })).toBe(false);
    expect(press('z', { ctrl: true, target: inField })).toBe(false);
    expect([...app.state.editModes]).toEqual(['select']);
  });

  test('a target outside of them does not stop the key', () => {
    expect(press('n', { target: new FakeElement(false) })).toBe(true);
    expect([...app.state.editModes]).toEqual(['nick']);
  });
});
