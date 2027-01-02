// The Help menu, and what the page shows when something goes wrong.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {} from '@vitest/browser-playwright';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import App from '../src/app/App.svelte';
import { loadText } from '../src/app/files.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import '../src/app/style.css';
import { INITIAL_STATE } from '../src/state/appState.ts';

const FILE = JSON.stringify({
  grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }],
  strands: [{ color: '#0066cc', domains: [{ helix: 0, forward: true, start: 0, end: 30 }] }],
});
const frames = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise((resolve) => requestAnimationFrame(resolve)); };

let target: HTMLDivElement;
beforeEach(() => {
  target = document.body.appendChild(document.createElement('div'));
  Object.assign(target.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
  loadText(FILE, 'test.sc');
});
afterEach(async () => {
  await userEvent.cleanup();
  target.remove();
  vi.restoreAllMocks();
});

test('links to version 1', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  await render(App, { target });
  await page.getByRole('menuitem', { name: 'Help', exact: true }).click();
  await page.getByRole('menuitem', { name: /Other versions/ }).click();
  await page.getByRole('menuitem', { name: 'version 1', exact: true }).click();
  expect(open).toHaveBeenCalledExactlyOnceWith('https://scadnano.org', '_blank', 'noopener');
});

test('links to the documentation', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  await render(App, { target });
  for (const [menu, item] of [['Help', 'help (web interface)'], ['Help', 'tutorial (web interface)'], ['Help', 'Python scripting API'], ['Export', 'cadnano v2 export instructions']] as const) {
    await page.getByRole('menuitem', { name: menu, exact: true }).click();
    await page.getByRole('menuitem', { name: item, exact: true }).click();
  }
  expect(open.mock.calls.map(([url]) => url)).toEqual([
    'https://scadnano.readthedocs.io/en/latest/', 'https://scadnano.readthedocs.io/en/latest/tutorial.html', 'https://scadnano.readthedocs.io/projects/python/',
    'https://scadnano.readthedocs.io/en/latest/exporting.html#cadnano-v2',
  ]);
});

test('the File menu links to the instructions for the standalone program', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  await render(App, { target });
  await page.getByRole('menuitem', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: /Download scadnano executable/ }).click();
  expect(open).toHaveBeenCalledExactlyOnceWith('https://github.com/UC-Davis-molecular-computing/scadnano2/blob/main/standalone/README.md', '_blank', 'noopener');
});

test('without a design, the page says what scadnano is, and links to cadnano and the paper', async () => {
  app.state = INITIAL_STATE;
  await render(App, { target });
  await expect.element(page.getByText(/it is distinct from cadnano/)).toBeVisible();
  await expect.element(page.getByText(/No design is loaded/)).toBeVisible();
  const links = [...target.querySelectorAll('.message a')].map((a) => a.getAttribute('href'));
  expect(links).toEqual(['https://cadnano.org/', 'https://bionano.ucsf.edu/', 'https://doi.org/10.4230/LIPIcs.DNA.2020.9', 'https://web.cs.ucdavis.edu/~doty/papers/scadnano.bib']);
});

test('an unexpected error is shown until it is closed', async () => {
  await render(App, { target });
  window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }));
  window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught Error: of an extension', filename: 'chrome-extension://abc/x.js' }));
  await frames();
  await expect.element(page.getByText(/Something went wrong/)).not.toBeInTheDocument();
  window.dispatchEvent(new ErrorEvent('error', { message: 'x is not a function' }));
  await expect.element(page.getByText(/Something went wrong: x is not a function/)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect.element(page.getByText(/Something went wrong/)).not.toBeInTheDocument();
});

test('a message replaces the views without WebGL', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const getContext = HTMLCanvasElement.prototype.getContext;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, ...[type, ...rest]: unknown[]) {
    return type === 'webgl2' ? null : Reflect.apply(getContext, this, [type, ...rest]);
  } as typeof getContext);
  await render(App, { target });
  await expect.element(page.getByText(/this browser has no WebGL 2/).first()).toBeVisible();
});

test('the design is drawn again after the browser lost the WebGL context', async () => {
  await render(App, { target });
  await frames(10);
  const canvas = target.querySelector<HTMLCanvasElement>('.main canvas')!, before = canvas.toDataURL();
  const lose = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
  const event = (name: string) => new Promise((resolve) => { canvas.addEventListener(name, resolve, { once: true }); });
  const lost = event('webglcontextlost');
  lose.loseContext();
  await lost;
  await expect.element(page.getByText(/The browser stopped drawing the design/)).toBeVisible();
  const restored = event('webglcontextrestored');
  setTimeout(() => lose.restoreContext(), 50);
  await restored;
  await expect.element(page.getByText(/The browser stopped drawing the design/)).not.toBeInTheDocument();
  await frames(5);
  expect(canvas.toDataURL() === before).toBe(true);
});
