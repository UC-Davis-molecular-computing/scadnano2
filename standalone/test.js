// Runs the packaged program without a network, and checks that what depends on the packaging works:
//   node test.js <path of the program>
// For the program as it is here, not packaged, the path is that of Electron, followed by a dot.
// It controls it through Chromium's debugging port, because the program refuses that of Node.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const [program, ...args] = process.argv.slice(2);
const data = mkdtempSync(path.join(tmpdir(), 'scadnano2-test-'));
const PORT = 9333, EXAMPLE = '6_helix_origami_rectangle';
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Starts the program, gives its page to `use`, and closes the window as a user would. */
async function run(use) {
  const child = spawn(path.resolve(program), [
    ...args, `--remote-debugging-port=${PORT}`, `--user-data-dir=${data}`, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    // GitHub's Linux machines let no program start a sandbox of its own, and have no graphics card
    ...process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : [],
  ], { stdio: 'inherit' });
  const ended = new Promise((resolve) => { child.once('exit', resolve); });
  try {
    let browser;
    for (let tries = 0; !browser; tries++) {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch((error) => { if (tries === 60) throw error; });
      if (!browser) await pause(500);
    }
    const [context] = browser.contexts();
    const page = context.pages()[0] ?? await context.waitForEvent('page');
    const errors = [], requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', (request) => requests.push(request.url()));
    page.setDefaultTimeout(20_000);
    await use(page, context);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests.filter((url) => !/^(app:\/\/scadnano\/|blob:|data:)/.test(url)), [], 'it needs the network');
    await page.close({ runBeforeUnload: true }).catch(() => {});
    // on a Mac, a program goes on without windows
    if (process.platform !== 'darwin') await Promise.race([ended, pause(15_000).then(() => { throw new Error('the program did not end with its window'); })]);
  } finally {
    child.kill();
    await ended;
  }
}

const footer = (page, text) => page.locator('footer', { hasText: text }).waitFor();

await run(async (page, context) => {
  assert.equal(await page.evaluate(() => location.origin), 'app://scadnano');
  assert.ok(await page.evaluate(() => isSecureContext && !!window.showSaveFilePicker && !!navigator.clipboard && !!indexedDB));
  assert.equal(await page.evaluate(() => typeof process), 'undefined', 'the page must have no access to Node');
  await page.getByRole('menuitem', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Load example' }).hover();
  await page.getByText(EXAMPLE, { exact: true }).click();
  await footer(page, EXAMPLE);
  // something is drawn: the picture of the main view compresses badly
  await pause(1500);
  const { length } = await page.locator('.main .view, .main').first().screenshot();
  assert.ok(length > 10_000, `the main view seems empty: ${length} bytes`);
  await page.screenshot({ path: path.join(data, 'window.png') });
  // the licenses open in a window of their own
  const opened = context.waitForEvent('page');
  await page.getByRole('menuitem', { name: 'Help', exact: true }).click();
  await page.getByText('Licenses', { exact: true }).click();
  const licenses = await opened;
  await licenses.waitForLoadState();
  assert.match(await licenses.locator('body').innerText(), /three/);
  await licenses.close();
});
console.log('Runs without a network.');

await run((page) => footer(page, EXAMPLE));
console.log(`Has the design again after a restart. Picture: ${path.join(data, 'window.png')}`);
