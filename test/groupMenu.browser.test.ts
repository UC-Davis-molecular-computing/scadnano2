// The Group menu above the side view, in the whole app in Chrome.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { dialogs } from '../src/app/dialog.svelte.ts';
import { loadText } from '../src/app/files.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';

const strand = (helix: number) => ({ color: '#0066cc', domains: [{ helix, forward: true, start: 0, end: 30 }] });
const ONE = JSON.stringify({
  grid: 'square', geometry: { rise_per_base_pair: 0.4 },
  helices: [0, 1, 2].map((v) => ({ max_offset: 40, grid_position: [0, v] })), strands: [strand(0), strand(1)],
});
const TWO = JSON.stringify({
  groups: { left: { grid: 'square', position: { x: 0, y: 0, z: 0 } }, right: { grid: 'none', position: { x: 10, y: 0, z: 0 } } },
  helices: [
    { group: 'left', max_offset: 40, grid_position: [0, 0] }, { group: 'left', max_offset: 40, grid_position: [0, 1] },
    { group: 'right', max_offset: 40, position: { x: 0, y: 0, z: 0 } }, { group: 'right', max_offset: 40, position: { x: 0.1, y: 0, z: 0 } },
  ],
  strands: [strand(0), strand(2)],
});

let target: HTMLDivElement;
async function open(file: string) {
  app.state = INITIAL_STATE;
  Object.assign(settings, DEFAULT_VIEW_SETTINGS, { sideWidthPercent: 30 });
  loadText(file, 'test.sc');
  await render(App, { target });
}
beforeEach(() => {
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
});
afterEach(async () => {
  dialogs.open?.answer(undefined);
  await userEvent.cleanup();
  target.remove();
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  vi.restoreAllMocks();
});

const design = () => app.state.design!;
const group = (name = 'default_group') => design().groups.get(name)!;
const item = (name: string | RegExp) => page.getByRole('menuitem', { name, exact: true });
const openMenu = () => item('Group').click();
const choose = async (name: string | RegExp) => { await openMenu(); await item(name).click(); };
const box = (name: string | RegExp) => page.getByLabelText(name, { exact: true });
const ok = () => page.getByRole('button', { name: 'OK' }).click();
const shownName = () => target.querySelector('.group-bar b')?.textContent;

test('the name of the group is shown unless it is the only one and has the default name', async () => {
  await open(ONE);
  await openMenu();
  await expect.element(item('remove current group')).toHaveAttribute('aria-disabled', 'true');
  expect(shownName()).toBeUndefined();
  await userEvent.keyboard('{Escape}');
  loadText(TWO, 'two.sc');
  await expect.poll(shownName).toBe('left');
  await openMenu();
  await expect.element(item(/^✓ ?left$/)).toHaveAttribute('aria-disabled', 'true');
  await item('right').click();
  await expect.poll(shownName).toBe('right');
});

test('changes the grid, with the present one checked', async () => {
  await open(ONE);
  await openMenu();
  await item(/^Grid/).hover();
  await expect.element(item(/^✓ ?square$/)).toHaveAttribute('aria-disabled', 'true');
  await item('honeycomb').click();
  expect(group().grid).toBe('honeycomb');
});

test('says which helices keep a group from getting a grid', async () => {
  const alert = vi.spyOn(window, 'alert').mockReturnValue();
  await open(TWO);
  settings.shownGroup = 'right';
  await openMenu();
  await item(/^Grid/).hover();
  await item('square').click();
  expect(alert).toHaveBeenCalledOnce();
  expect(alert.mock.calls[0]![0]).toMatch(/Two helices, 2 and 3, .* grid position \(0, 0\).*\(0, 0, 0\) and \(0\.1, 0, 0\)/);
  expect(group('right').grid).toBe('none');
});

test('adds a group, shows it, and refuses a name in use', async () => {
  await open(ONE);
  await choose('new group…');
  await box('name').fill('default_group');
  await ok();
  await expect.element(page.getByRole('alert')).toHaveTextContent('There already is a group with the name default_group.');
  await box('name').fill('g2');
  await page.getByRole('combobox').selectOptions('hex');
  await ok();
  await expect.poll(() => design().groups.size).toBe(2);
  expect(group('g2')).toMatchObject({ grid: 'hex', helicesViewOrder: [] });
  await expect.poll(shownName).toBe('g2');
  // undoing removes the group, so that another has to be shown
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(() => settings.shownGroup).toBe('default_group');
});

test('changes the name, place, angles and order of helices in one step', async () => {
  await open(ONE);
  await choose('adjust current group…');
  const order = box('helices view order (space separated)');
  for (const [typed, problem] of [
    ['0 1 x', 'x is not an integer.'], ['0 1 7', '7 is not the index of a helix of this group.'],
    ['0 1 1', 'These helices are missing: 2. These helices are there more than once: 1.'],
  ] as const) {
    await order.fill(typed);
    await ok();
    await expect.element(page.getByRole('alert')).toHaveTextContent(problem);
  }
  await order.fill('2 0 1');
  await box('name').fill('main');
  await box('x (nm)').fill('5');
  await box('pitch (degrees)').fill('30');
  await ok();
  await expect.poll(() => design().groups.has('main')).toBe(true);
  expect(group('main')).toMatchObject({ position: { x: 5, y: 0, z: 0 }, pitch: 30, helicesViewOrder: [2, 0, 1] });
  expect([...design().helices.values()].every((helix) => helix.group === 'main')).toBe(true);
  expect(app.state.undoRedo.undo).toHaveLength(1);
  await expect.poll(shownName).toBe('main');
});

test('undoing and redoing a new name keeps the group shown', async () => {
  await open(TWO);
  settings.shownGroup = 'right';
  await choose('adjust current group…');
  await box('name').fill('r2');
  await ok();
  await expect.poll(shownName).toBe('r2');
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(shownName).toBe('right');
  await userEvent.keyboard('{Control>}y{/Control}');
  await expect.poll(shownName).toBe('r2');
});

test('with many helices, a mistake is explained in sight', async () => {
  await open(JSON.stringify({ grid: 'square', helices: Array.from({ length: 60 }, (_, v) => ({ max_offset: 40, grid_position: [0, v] })), strands: [] }));
  await choose('adjust helix indices…');
  await box('helix 0').fill('1');
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
});

test('with many groups or long names, the menu stays in the window', async () => {
  const names = Array.from({ length: 60 }, (_, i) => `${i} ${'long '.repeat(50)}`);
  await open(JSON.stringify({ groups: Object.fromEntries(names.map((name) => [name, { grid: 'square', position: { x: 0, y: 0, z: 0 } }])), helices: [], strands: [] }));
  await openMenu();
  const { bottom, right } = document.querySelector('[role="menu"]')!.getBoundingClientRect();
  expect(bottom).toBeLessThanOrEqual(innerHeight);
  expect(right).toBeLessThanOrEqual(innerWidth);
});

test('removes a group with its helices in one step, after asking', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await open(TWO);
  await choose('remove current group');
  expect(confirm.mock.calls[0]![0]).toContain('Group "left" has helices in it.');
  expect(design().groups.size).toBe(2);
  confirm.mockReturnValue(true);
  await choose('remove current group');
  expect([...design().groups.keys()]).toEqual(['right']);
  expect([...design().helices.keys()]).toEqual([2, 3]);
  expect(design().strands).toHaveLength(1);
  expect(app.state.undoRedo.undo).toHaveLength(1);
  await expect.poll(shownName).toBe('right');
});

test('changes the indices of helices, also swapping them', async () => {
  await open(TWO);
  await choose('adjust helix indices…');
  await box('helix 0').fill('1');
  await ok();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Each helix must have an index of its own, but helices 0 and 1 would both have 1.');
  await box('helix 1').fill('3');
  await ok();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Another group already has a helix 3.');
  await box('helix 1').fill('0');
  await ok();
  await expect.poll(() => design().strands[0]!.substrands[0]).toMatchObject({ helix: 1 });
  expect(design().helices.get(1)!.gridPosition).toEqual({ h: 0, v: 0 });
  expect(app.state.undoRedo.undo).toHaveLength(1);
});

test("a group's own geometry starts as the design's", async () => {
  await open(ONE);
  await choose('adjust current group geometry…');
  await expect.element(box('rise per base pair (nm)')).toHaveValue(0.4);
  await box('helix radius (nm)').fill('1.2');
  await ok();
  await expect.poll(() => group().geometry).toMatchObject({ risePerBasePair: 0.4, helixRadius: 1.2 });
  expect(design().geometry.helixRadius).toBe(1);
});

test('the keys work right after a menu was used', async () => {
  await open(ONE);
  await openMenu();
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
  expect(document.activeElement?.closest('[role="menubar"]')).toBeTruthy();
  await userEvent.keyboard('p');
  expect([...app.state.editModes]).toEqual(['pencil']);
});

test('deleting helices names them in the question', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await open(ONE);
  app.state = { ...app.state, selectedHelices: new Set([0, 1, 2]) };
  await userEvent.keyboard('{Delete}');
  expect(confirm.mock.calls[0]![0]).toMatch(/^Selected helices 0, 1 have domains on them\. .* remove selected helices 0, 1, 2\?$/);
  expect(design().helices.size).toBe(3);
});

test('says why no helices are displayed', async () => {
  await open(ONE);
  const message = page.getByText(/No helices are displayed here/);
  await expect.element(message).not.toBeInTheDocument();
  settings.onlyDisplaySelectedHelices = true;
  await expect.element(message).toBeVisible();
  app.state = { ...app.state, selectedHelices: new Set([0]) };
  await expect.element(message).not.toBeInTheDocument();
});

test('hiding the mode buttons is a setting, which the browser saves', async () => {
  await open(ONE);
  await page.getByTitle('Hide the modes').click();
  expect(settings.showModes).toBe(false);
  await expect.element(page.getByAltText('pencil')).not.toBeInTheDocument();
});
