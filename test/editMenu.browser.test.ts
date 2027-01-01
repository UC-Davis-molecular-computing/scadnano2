// The Edit menu's items and dialogs, and pasting in the whole app in Chrome with real pointer input. The clipboard is
// replaced and pastes are made events, so that the tests leave the real clipboard alone.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { editMenu } from '../src/app/barMenus.ts';
import { cancelPaste, clipboard, copyStrands } from '../src/app/clipboard.svelte.ts';
import type { MenuItem } from '../src/app/contextMenu.svelte.ts';
import { dialogs, type FieldValue } from '../src/app/dialog.svelte.ts';
import { loadText } from '../src/app/files.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';
import type { Part, SelectMode } from '../src/state/parts.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import { domainsOf, strandDnaLength } from '../src/state/queries.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

/** Two helices. On helix 0 a strand forward from 0 to 10, with a deletion; on helix 1 one back from 10 to 0, and a red one from 30 to 40. */
const FILE = JSON.stringify({
  grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }, { max_offset: 40, grid_position: [0, 1] }],
  strands: [
    { color: '#0066cc', domains: [{ helix: 0, forward: true, start: 0, end: 10, deletions: [4] }] },
    { color: '#0066cc', domains: [{ helix: 1, forward: false, start: 0, end: 10 }] },
    { color: '#cc0000', domains: [{ helix: 1, forward: true, start: 30, end: 40 }] },
  ],
});
const STRAND: Part = { kind: 'strand', helix: 0, forward: true, offset: 0 };

let target: HTMLDivElement, written: string;
const frames = async (n = 2) => { for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve)); };
const now = () => app.state.design!;
const find = (label: string, items: readonly MenuItem[] = editMenu()): MenuItem =>
  items.flatMap((item) => [item, ...item.items ?? []]).find((item) => item.label === label)!;
const select = (modes: SelectMode[], ...parts: Part[]) => {
  app.state = { ...app.state, selectModes: new Set<SelectMode>([...modes, 'scaffold', 'staple']) };
  app.dispatch({ type: 'select', parts, how: 'only' });
};
/** Chooses the item, and answers its dialog with these changes to its values. */
async function answer(label: string, changes: Record<string, FieldValue>) {
  const done = find(label).run!();
  const { question, answer } = dialogs.open!;
  const values = { ...Object.fromEntries(Object.entries(question.fields).map(([key, field]) => [key, field.value])), ...changes };
  const problem = question.problem?.(values);
  answer(problem ? undefined : values);
  await done;
  return problem;
}

beforeEach(async () => {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  written = '';
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(async (text) => { written = text; });
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
  loadText(FILE, 'two.sc');
  render(App, { target });
  await frames(4);
});
afterEach(async () => {
  cancelPaste();
  dialogs.open?.answer(undefined);
  await userEvent.cleanup();
  target.remove();
  vi.restoreAllMocks();
});

// the browser itself pastes with Cmd+V on a Mac and on an iPad, and with Ctrl+V elsewhere; the app takes both
const withMod = (keys: string) => /Mac|iPhone|iPad/.test(navigator.platform) ? `{Meta>}${keys}{/Meta}` : `{Control>}${keys}{/Control}`;

const paste = (on: Element = document.body) => {
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', written);
  const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
  on.dispatchEvent(event);
  return event.defaultPrevented;
};

test('a paste follows the pointer from the start, and a real click puts the strands there', async () => {
  const canvas = document.querySelector<HTMLCanvasElement>('.main canvas')!, { width, height } = canvas.getBoundingClientRect();
  const position = { x: Math.round(width * 0.45), y: Math.round(height / 2) };
  await userEvent.hover(canvas, { position });
  select(['strand'], STRAND);
  copyStrands();
  expect(paste()).toBe(true);
  await frames();
  const { to } = clipboard.pasting!.place!;
  expect(to.offset).toBeGreaterThan(5);
  await userEvent.click(canvas, { position });
  expect(clipboard.pasting).toBeUndefined();
  expect(now().strands[3]!.substrands[0]).toMatchObject({ helix: to.helix, start: to.offset });
});

test('after Ctrl+Shift+V the paste is automatic, and after Ctrl+V it is not', async () => {
  select(['strand'], STRAND);
  copyStrands();
  const down = (shiftKey: boolean) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, shiftKey, bubbles: true }));
  down(true);
  paste();
  expect(clipboard.pasting).toBeUndefined();
  expect(now().strands).toHaveLength(4);
  down(false);
  paste();
  expect(clipboard.pasting).toBeDefined();
  expect(now().strands).toHaveLength(4);
});

test('a paste into a text field, or while a dialog is open, is left to the browser', () => {
  select(['strand'], STRAND);
  copyStrands();
  const input = document.body.appendChild(document.createElement('input'));
  expect(paste(input)).toBe(false);
  input.remove();
  void find('Set geometric parameters…').run!();
  expect(paste()).toBe(false);
  expect(clipboard.pasting).toBeUndefined();
});

test('only Ctrl+Shift+V makes the next paste automatic, not Shift with another key, or long before', async () => {
  select(['strand'], STRAND);
  copyStrands();
  const down = (init: KeyboardEventInit) => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  for (const key of ['Shift', 'Insert']) {
    down({ key, shiftKey: true });
    paste();
    expect(clipboard.pasting).toBeDefined();
    cancelPaste();
  }
  down({ key: 'V', ctrlKey: true, shiftKey: true });
  paste();
  expect(now().strands).toHaveLength(4);
  paste();
  expect(clipboard.pasting).toBeDefined();
  // a repeated key does not even give a paste
  expect(down({ key: 'V', ctrlKey: true, shiftKey: true, repeat: true })).toBe(false);
});

test('releasing the middle button, which pastes on Linux, pastes nothing', () => {
  select(['strand'], STRAND);
  copyStrands();
  window.dispatchEvent(new PointerEvent('pointerup', { button: 1 }));
  paste();
  expect(clipboard.pasting).toBeUndefined();
});

test('the number of objects to warn about is only in the menu while the warning is on', async () => {
  const warn = () => page.getByRole('menuitemcheckbox', { name: /Warn before deselecting/ });
  const count = () => page.getByText('Objects selected before warning', { exact: true });
  try {
    await userEvent.click(page.getByRole('menuitem', { name: 'Edit' }));
    await userEvent.hover(page.getByRole('menuitem', { name: /^Copy\/Paste\/Select/ }));
    await expect.element(warn()).toBeVisible();
    await expect.element(count()).toBeVisible();
    await userEvent.click(warn());
    expect(settings.warnDeselect).toBe(false);
    await expect.element(count()).not.toBeInTheDocument();
    await userEvent.click(warn());
    await expect.element(count()).toBeVisible();
    const box = count().element().closest('label')!.querySelector('input')!;
    await userEvent.fill(box, '9');
    expect(settings.warnDeselectCount).toBe(9);
  } finally {
    Object.assign(settings, { warnDeselect: DEFAULT_VIEW_SETTINGS.warnDeselect, warnDeselectCount: DEFAULT_VIEW_SETTINGS.warnDeselectCount });
    await userEvent.keyboard('{Escape}');
  }
});

test('Escape stops a paste that was chosen in the menu with the keyboard', async () => {
  select(['strand'], STRAND);
  copyStrands();
  vi.spyOn(navigator.clipboard, 'readText').mockImplementation(async () => written);
  await userEvent.click(page.getByRole('menuitem', { name: 'Edit' }));
  await userEvent.hover(page.getByRole('menuitem', { name: /^Copy\/Paste\/Select/ }));
  const item = page.getByRole('menuitem', { name: /^Paste/ });
  await expect.element(item).toBeVisible();
  (item.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => clipboard.pasting).toBeDefined();
  await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
  page.getByRole('menuitem', { name: 'Edit' }).element().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(clipboard.pasting).toBeUndefined();
});

test('the browser sends a paste for Ctrl+V, and Chrome also for Ctrl+Shift+V', async () => {
  let count = 0;
  const stop = (event: Event) => { count++; event.stopImmediatePropagation(); event.preventDefault(); };
  window.addEventListener('paste', stop, true);
  try {
    await userEvent.keyboard(withMod('v'));
    await expect.poll(() => count).toBe(1);
    await userEvent.keyboard(withMod('{Shift>}v{/Shift}'));
    // Safari sends none, and then the clipboard is read instead, as the next test shows
    if (/Chrome/.test(navigator.userAgent)) await expect.poll(() => count).toBe(2);
  } finally {
    window.removeEventListener('paste', stop, true);
  }
});

test('where the browser sends no paste for Ctrl+Shift+V, as Safari, the clipboard is read instead', async () => {
  select(['strand'], STRAND);
  copyStrands();
  const readText = vi.spyOn(navigator.clipboard, 'readText').mockImplementation(async () => written);
  const before = now().strands.length;
  // the browser's own paste, which Safari leaves out
  const stop = (event: Event) => { event.stopImmediatePropagation(); event.preventDefault(); };
  window.addEventListener('paste', stop, true);
  try {
    await userEvent.keyboard(withMod('{Shift>}v{/Shift}'));
    await expect.poll(() => now().strands.length).toBe(before + 1);
    expect(readText).toHaveBeenCalled();
  } finally {
    window.removeEventListener('paste', stop, true);
  }
});

test('items that would do nothing are disabled', () => {
  const disabled = (label: string) => find(label).disabled;
  expect(disabled('Copy')).toBe(true);
  expect(disabled('Connect selected ends by crossovers')).toBe(true);
  expect(disabled('Set *selected* helix rolls to unstrain crossovers')).toBe(true);
  expect(disabled('Inline insertions/deletions')).toBe(false);
  void find('Inline insertions/deletions').run!();
  expect(now().strands[0]!.substrands[0]).toMatchObject({ start: 0, end: 9, deletions: [] });
  expect(disabled('Inline insertions/deletions')).toBe(true);
  select(['strand'], STRAND);
  expect(disabled('Copy')).toBe(false);
  app.state = INITIAL_STATE;
  for (const label of ['Paste', 'Autopaste', 'Select all', 'Select all in helix group', 'Select all with same…', 'Set geometric parameters…']) {
    expect(disabled(label), label).toBe(true);
  }
});

test('connects the selected ends, and turns helices to fit', () => {
  select(['strandEnd5p', 'strandEnd3p'], { kind: 'strandEnd3p', helix: 0, forward: true, offset: 9 }, { kind: 'strandEnd5p', helix: 1, forward: false, offset: 9 });
  void find('Connect selected ends by crossovers').run!();
  expect(now().strands).toHaveLength(2);
  app.dispatch({ type: 'selectHelices', helices: [1], how: 'only' });
  void find('Set *selected* helix rolls to unstrain crossovers').run!();
  expect(now().helices.get(0)!.roll).toBe(0);
  expect(now().helices.get(1)!.roll).not.toBe(0);
  void find('Set helix rolls to unstrain crossovers').run!();
  expect(now().helices.get(0)!.roll).not.toBe(0);
});

test('sets helix coordinates, in a group without a grid', async () => {
  const label = 'Set helix coordinates based on crossovers';
  expect(find(label).disabled).toBe(true);
  app.dispatch({ type: 'setGrid', group: settings.shownGroup, grid: 'none' });
  expect(find(label).disabled).toBe(false);
  const before = now();
  void find(label).run!();
  expect(window.alert).toHaveBeenCalledExactlyOnceWith('There must be at least one crossover between helices 0 and 1.');
  expect(now()).toBe(before);
  app.dispatch({ type: 'joinEndsByCrossovers', ends: [{ helix: 0, forward: true, offset: 9, is5p: false }, { helix: 1, forward: false, offset: 9, is5p: true }] });
  void find(label).run!();
  expect(now().helices.get(1)!.position!.x).not.toBeCloseTo(before.helices.get(1)!.position!.x);
  expect(window.alert).toHaveBeenCalledOnce();

  // the selected crossover, not the first one
  app.dispatch({ type: 'undo', times: 1 });
  const first = vi.fn(), dispatch = vi.spyOn(app, 'dispatch').mockImplementation(first);
  const part: Part = { kind: 'crossover', helix: 0, forward: true, offset: 9 };
  app.state = { ...app.state, selection: new Map([['one', part]]), selectedHelices: new Set([0, 1]) };
  void find(label).run!();
  expect(first).toHaveBeenLastCalledWith(expect.objectContaining({ selected: [part], helices: [0, 1] }));
  dispatch.mockRestore();

  // helices selected only in another group: nothing moves
  const { design } = app.state;
  app.state = { ...app.state, selectedHelices: new Set([99]) };
  void find(label).run!();
  expect(window.alert).toHaveBeenLastCalledWith(expect.stringContaining('at least two selected ones'));
  expect(app.state.design).toBe(design);

  // one of the two kinds is always on
  const [scaffold, staple] = ['scaffold', 'staple'].map((kind) => () => find(`Default to leftmost ${kind} crossover`));
  void scaffold!().run!();
  void staple!().run!();
  expect([scaffold!().checked, staple!().checked]).toEqual([false, true]);
});

test('autobreak', async () => {
  const label = 'Autobreak… (experimental)', alerts = vi.mocked(window.alert), method = 'nearest to target length', lengths = () => now().strands.map(strandDnaLength);
  app.dispatch({ type: 'loadDesign', design: createDesign({
    helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 300 })), grid: 'square',
    strands: [drawStrand(0, 0).to(100).build(), drawStrand(1, 0).to(100).build(), drawStrand(2, 0).to(5).cross(0, 205).to(200).cross(2, 100).to(105).build()],
  }) });
  void find(label).run!();
  expect(alerts).toHaveBeenLastCalledWith(expect.stringContaining('no scaffold'));
  expect(dialogs.open).toBeUndefined();

  // only the selected strand
  select(['strand'], { kind: 'strand', helix: 1, forward: true, offset: 0 });
  expect(await answer(label, { minLength: 50 })).toContain('between');
  expect(await answer(label, { minDistanceToCrossover: 0 })).toContain('at least 1');
  expect(lengths()).toEqual([100, 100, 15]);
  await answer(label, {});
  expect(lengths()).toEqual([100, 15, 50, 50]);
  expect(app.state.undoRedo.undo.at(-1)!.description).toBe('autobreak');
  expect(alerts).toHaveBeenCalledTimes(1);

  // all staples, one of which has no place for a nick
  app.dispatch({ type: 'clearSelection' });
  app.dispatch({ type: 'setScaffold', strands: [{ helix: 0, offset: 0, forward: true }], isScaffold: true });
  void find(label).run!();
  expect(dialogs.open!.question.fields['method']!.value).toBe('thermodynamically optimized');
  dialogs.open!.answer(undefined);
  await answer(label, { method, targetLength: 25, minLength: 5, maxLength: 30, minDistanceToCrossover: 3 });
  expect(lengths()).toEqual([100, 15, 25, 25, 25, 25]);
  expect(alerts).toHaveBeenCalledTimes(1);
  // the scaffold is left out if it is selected with staples, but not alone
  const all = [[0, 0], [1, 0], [1, 25]].map(([helix, offset]): Part => ({ kind: 'strand', helix: helix!, forward: true, offset: offset! }));
  select(['strand'], ...all);
  await answer(label, { method, targetLength: 25, minLength: 5, maxLength: 30 });
  expect(lengths()).toHaveLength(6);
  expect(alerts).toHaveBeenLastCalledWith(expect.stringContaining('No strand was nicked'));
  select(['strand'], all[0]!);
  await answer(label, {});
  expect(lengths()).toHaveLength(9);
  app.dispatch({ type: 'undo', times: 1 });
  app.dispatch({ type: 'clearSelection' });
  await answer(label, { method, targetLength: 7, minLength: 7, maxLength: 9 });
  expect(alerts).toHaveBeenLastCalledWith(expect.stringMatching(/^1 strand was not nicked.*from 7 to 9.*\n- 5' end at helix 2, offset 0, length 15$/));
  // the last answers are still there
  void find(label).run!();
  expect(dialogs.open!.question.fields['targetLength']!.value).toBe(7);
  dialogs.open!.answer(undefined);
});

test('thermodynamically optimized autobreak', async () => {
  const label = 'Autobreak… (experimental)', method = 'thermodynamically optimized', byLength = 'nearest to target length', staples = () => now().strands.filter(({ isScaffold }) => !isScaffold);
  const load = (isScaffold: boolean, dna?: string) => {
    const drawing = drawStrand(0, 0).to(100);
    app.dispatch({ type: 'loadDesign', design: createDesign({
      helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 300 })), grid: 'square',
      strands: [{ ...(dna ? drawing.sequence(dna) : drawing).build(), isScaffold }, drawStrand(0, 100).to(0).build()],
    }) });
  };
  const suggested = () => {
    void find(label).run!();
    const { value } = dialogs.open!.question.fields['method']!;
    dialogs.open!.answer(undefined);
    return value;
  };
  load(false);
  select(['strand'], { kind: 'strand', helix: 0, forward: false, offset: 99 });
  expect(await answer(label, { method })).toContain('no scaffold strand to bind to');

  // it is suggested again after it was chosen, but not without a scaffold, or to nick the scaffold itself
  load(true);
  await answer(label, { method });
  load(false);
  select(['strand'], { kind: 'strand', helix: 0, forward: false, offset: 99 });
  expect(suggested()).toBe(byLength);
  await answer(label, { minLength: 10 });
  load(true);
  expect(suggested()).toBe(method);
  select(['strand'], { kind: 'strand', helix: 0, forward: true, offset: 0 });
  expect(suggested()).toBe(byLength);

  // without DNA it says that averages are used, and the target length, which is not used, can be empty
  load(true);
  app.dispatch({ type: 'clearSelection' });
  void find(label).run!();
  expect(dialogs.open!.question.text).toContain('no DNA sequence');
  dialogs.open!.answer(undefined);
  await answer(label, { method, targetLength: null as never, minLength: 21, maxLength: 60, minDistanceToCrossover: 3 });
  expect(staples().length).toBeGreaterThan(1);

  // 100 bases need two staples; the one with weak AT pairs gets more of them
  load(true, 'AT'.repeat(25) + 'GC'.repeat(25));
  void find(label).run!();
  expect(dialogs.open!.question.text).toBeUndefined();
  const { question } = dialogs.open!;
  expect(question.fields['method']!.value).toBe(method);
  expect(Number.isInteger(question.fields['targetLength']!.value)).toBe(true);
  expect(question.disabled!({ method })).toEqual(['targetLength']);
  expect(question.disabled!({ method: byLength })).toEqual([]);
  dialogs.open!.answer(undefined);
  await answer(label, { minLength: 21, maxLength: 60 });
  expect(staples()).toHaveLength(2);
  const weak = staples().find((s) => domainsOf(s)[0]!.start === 0)!;
  expect(strandDnaLength(weak)).toBeGreaterThan(50);
  app.dispatch({ type: 'undo', times: 1 });
  expect(staples()).toHaveLength(1);

  // a strand that binds to no scaffold is cut by length, so the target length can be changed for it
  app.dispatch({ type: 'loadDesign', design: { ...now(), strands: [...now().strands, drawStrand(1, 0).to(100).build()] } });
  void find(label).run!();
  expect(dialogs.open!.question.disabled!({ method })).toEqual([]);
  dialogs.open!.answer(undefined);
  expect(await answer(label, { method, targetLength: 70, minLength: 15, maxLength: 60 })).toContain('between');

  // the last choice is kept
  await answer(label, { method: byLength, targetLength: 49 });
  expect(suggested()).toBe(byLength);
});

test('selects all with the same traits', async () => {
  select(['strand'], STRAND);
  expect(await answer('Select all with same…', {})).toContain('at least one');
  expect(app.state.selection.size).toBe(1);
  await answer('Select all with same…', { color: true });
  expect(app.state.selection.size).toBe(2);
  app.dispatch({ type: 'clearSelection' });
  void find('Select all with same…').run!();
  expect(window.alert).toHaveBeenCalledOnce();
  expect(dialogs.open).toBeUndefined();
});

test('Alt+Shift+A asks for the traits too', async () => {
  select(['strand'], STRAND);
  await userEvent.keyboard('{Alt>}{Shift>}a{/Shift}{/Alt}');
  expect(dialogs.open?.question.title).toContain('same traits');
});

test('the buttons of a dialog are below its last field', async () => {
  const done = find('Set geometric parameters…').run!();
  await expect.poll(() => document.querySelector('dialog .buttons')).not.toBeNull();
  const last = [...document.querySelectorAll('dialog input')].at(-1)!.getBoundingClientRect();
  expect(document.querySelector('dialog .end')!.getBoundingClientRect().top).toBeGreaterThanOrEqual(last.bottom);
  dialogs.open!.answer(undefined);
  await done;
});

test('sets the geometry, but none that cannot be drawn', async () => {
  expect(await answer('Set geometric parameters…', { risePerBasePair: 0 })).toContain('more than 0');
  expect(app.state.undoRedo.undo).toEqual([]);
  await answer('Set geometric parameters…', { risePerBasePair: 0.34, interHelixGap: 0 });
  expect(now().geometry).toMatchObject({ risePerBasePair: 0.34, helixRadius: 1, interHelixGap: 0 });
});
