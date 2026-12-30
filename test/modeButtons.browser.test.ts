// The select-mode and edit-mode buttons right of the main view, rendered alone with a design in the store.

import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import ModeButtons from '../src/app/ModeButtons.svelte';
import { app } from '../src/app/store.svelte.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design } from '../src/state/design.ts';
import type { Part } from '../src/state/parts.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { drawStrand } from './drawStrand.ts';

/** Two helices and a strand, without a scaffold. */
const plain: Design = createDesign({
  helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square',
  strands: [drawStrand(0, 0).to(8).cross(1).to(0).build()],
});
let origami: Design;

beforeAll(async () => {
  // public/ is served at the root, as by the dev server
  const response = await fetch('/examples/2_staple_2_helix_origami_deletions_insertions_mods.sc');
  origami = readDesign(await response.text());
});

const strandPart: Part = { kind: 'strand', helix: 0, forward: true, offset: 0 };

beforeEach(() => { app.state = { ...INITIAL_STATE, design: plain }; });
afterEach(() => { app.state = INITIAL_STATE; });

/** The button of a mode, found by its icon's alt text. */
const button = (container: HTMLElement, mode: string): HTMLButtonElement | null =>
  container.querySelector<HTMLImageElement>(`img[alt="${mode}"]`)?.closest('button') ?? null;
const isOn = (container: HTMLElement, mode: string): boolean => button(container, mode)!.classList.contains('on');

test('clicking an edit-mode button turns it on and the modes it excludes off, and a second click turns it off', async () => {
  const { container } = await render(ModeButtons);
  await userEvent.click(button(container, 'nick')!);
  expect([...app.state.editModes]).toEqual(['nick']);
  // pencil goes with nick
  await userEvent.click(button(container, 'pencil')!);
  expect(new Set(app.state.editModes)).toEqual(new Set(['nick', 'pencil']));
  // insertion turns nick off, but not pencil
  await userEvent.click(button(container, 'insertion')!);
  expect(new Set(app.state.editModes)).toEqual(new Set(['pencil', 'insertion']));
  await userEvent.click(button(container, 'insertion')!);
  expect([...app.state.editModes]).toEqual(['pencil']);
});

test('clicking an edit-mode button unselects strands and their parts but keeps the selected helices', async () => {
  app.dispatch({ type: 'select', parts: [strandPart], how: 'only' });
  app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
  expect(app.state.selection.size).toBe(1);
  const { container } = await render(ModeButtons);
  await userEvent.click(button(container, 'ligate')!);
  expect(app.state.selection.size).toBe(0);
  expect([...app.state.selectedHelices]).toEqual([1]);
});

test('the select-mode buttons show only in the select and rope select modes', async () => {
  const { container } = await render(ModeButtons);
  expect(button(container, 'strand')).not.toBeNull();
  await userEvent.click(button(container, 'nick')!);
  expect(button(container, 'strand')).toBeNull();
  await userEvent.click(button(container, 'ropeSelect')!);
  expect(button(container, 'strand')).not.toBeNull();
});

test('the scaffold and staple buttons show only for an origami', async () => {
  const { container } = await render(ModeButtons);
  expect(button(container, 'scaffold')).toBeNull();
  expect(button(container, 'staple')).toBeNull();
  app.state = { ...INITIAL_STATE, design: origami };
  await expect.poll(() => button(container, 'scaffold')).not.toBeNull();
  expect(button(container, 'staple')).not.toBeNull();
});

test('"all ends" turns on the four kinds of ends, and turns off modes of other groups', async () => {
  const { container } = await render(ModeButtons);
  await userEvent.click(button(container, 'allEnds')!);
  const modes = app.state.selectModes;
  for (const mode of ['strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p']) expect(modes.has(mode as never)).toBe(true);
  expect(modes.has('strand')).toBe(false);
});

test('buttons look on exactly when their mode is on', async () => {
  const { container } = await render(ModeButtons);
  expect(isOn(container, 'strand')).toBe(true);
  expect(isOn(container, 'domain')).toBe(false);
  expect(isOn(container, 'select')).toBe(true);
  expect(isOn(container, 'allEnds')).toBe(false);
  await userEvent.click(button(container, 'domain')!);
  expect(isOn(container, 'domain')).toBe(true);
  expect(isOn(container, 'strand')).toBe(false);
  // "all ends" looks on only when all four kinds of ends are on, not just one
  await userEvent.click(button(container, 'strandEnd5p')!);
  expect(isOn(container, 'strandEnd5p')).toBe(true);
  expect(isOn(container, 'allEnds')).toBe(false);
  await userEvent.click(button(container, 'allEnds')!);
  expect(isOn(container, 'allEnds')).toBe(true);
  expect(isOn(container, 'strandEnd5p')).toBe(true);
  // a mode turned on by a key, not a button, also shows
  app.dispatch({ type: 'toggleEditMode', mode: 'deletion' });
  await expect.poll(() => isOn(container, 'deletion')).toBe(true);
  expect(isOn(container, 'select')).toBe(false);
});

test('the hide toggle hides the columns of buttons, and shows them again', async () => {
  const { container } = await render(ModeButtons);
  const toggle = container.querySelector<HTMLButtonElement>('button.toggle')!;
  expect(toggle.title).toBe('Hide the modes');
  await userEvent.click(toggle);
  expect(container.querySelectorAll('button.mode')).toHaveLength(0);
  expect(toggle.title).toBe('Show the modes');
  await userEvent.click(toggle);
  expect(button(container, 'select')).not.toBeNull();
  expect(button(container, 'strand')).not.toBeNull();
});
