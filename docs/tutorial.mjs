// Does the steps of tutorial.md with the mouse and the keyboard, and takes its pictures on the way; pictures.mjs runs it.
// If a step no longer has the result that the tutorial says, it ends with an error.

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const HELICES = 24, LENGTH = 288, MAIN = '.main';

export async function tutorial(p) {
  const { page } = p, { mouse, keyboard } = page;
  const expect = async (step, strands) => {
    const now = await page.evaluate(() => window.scadnano.app.state.design.strands.length);
    if (now !== strands) throw new Error(`${step}: ${now} strands instead of ${strands}`);
  };
  const setting = (values) => page.evaluate((values) => { Object.assign(window.scadnano.settings, values); }, values);
  /** The whole main view, with thicker lines than usual, since the picture is shown smaller than the window. */
  const picture = async (name) => { await setting({ strokeWidth: 7 }); await p.save(name, MAIN); await setting({ strokeWidth: 5 }); };
  /** The upper part of the main view. */
  const part = async (name, share) => {
    await wait(300);
    const { x, y, width, height } = await p.box(MAIN);
    await page.screenshot({ path: p.path(name), clip: { x, y, width, height: height * share } });
  };
  const fit = () => p.menu('View', 'Autofit', 'Auto-fit current design');
  /** Shows some helices and offsets of the main view, as by zooming and panning. */
  const show = async (helix, offset, offsets, down = -3) => {
    await page.evaluate(async ({ helix, offset, offsets, down }) => {
      const { placeHelices } = await import('/src/geometry/layout.ts');
      const place = placeHelices(window.scadnano.app.state.design).get(helix), { base } = place.sizes;
      const canvas = [...window.canvases].find((c) => c.renderer.domElement.closest('.main') && c.renderer.domElement.isConnected);
      canvas.setView({ x: offset * base, y: place.y + down * base, zoom: canvas.renderer.domElement.getBoundingClientRect().width / (offsets * base) });
    }, { helix, offset, offsets, down });
    await wait(300);
  };
  const drag = async (from, to, button) => {
    await mouse.move(...from); if (button) await keyboard.down(button);
    await mouse.down();
    for (let i = 1; i <= 6; i++) { await mouse.move(from[0] + (to[0] - from[0]) * i / 6, from[1] + (to[1] - from[1]) * i / 6); await wait(15); }
    await mouse.up(); if (button) await keyboard.up(button);
    await wait(100);
  };
  const draw = async (helix, forward, from, to) => drag(await p.at(helix, from, forward), await p.at(helix, to, forward));
  const rightClick = async (...where) => { await p.move(...where); await mouse.click(...await p.at(...where), { button: 'right' }); await wait(150); };
  const choose = async (...items) => { for (const item of items) await page.locator('.menu-item').filter({ hasText: item }).first().click(); await wait(200); };
  const field = (label) => page.locator('dialog label').filter({ hasText: label }).locator('input, select, textarea').first();
  const ok = async () => { await page.locator('dialog button').filter({ hasText: 'OK' }).click(); await wait(400); };
  const paste = async (auto = false) => {
    await page.evaluate((shiftKey) => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: shiftKey ? 'V' : 'v', code: 'KeyV', ctrlKey: true, shiftKey, bubbles: true, cancelable: true }));
      const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', window.copied);
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    }, auto);
    await wait(80);
  };
  const copy = async () => { await p.key('Control+c'); await wait(100); };
  const autopaste = async (times) => { for (let i = 0; i < times; i++) await paste(true); };
  /** The faint crossover between two helices, at the right (+) or left side of an offset. */
  const crossover = async (helix, offset) => { await p.click(helix, offset, true, 0, 2.2); };
  const box = async (from, to) => drag(from, to, 'Shift');

  // helices
  await p.key('p');
  const side = await p.box('.side .view');
  const origin = await page.evaluate(() => {
    const canvas = [...window.canvases].find((c) => c.renderer.domElement.closest('.side') && c.renderer.domElement.isConnected);
    const { left, top } = canvas.renderer.domElement.getBoundingClientRect(), { x, y, zoom } = canvas.view;
    return [left - x * zoom, top - y * zoom];
  });
  await mouse.move(origin[0] + 1, origin[1]); await mouse.click(...origin); await wait(400);
  const sideAt = (row) => page.evaluate(async (row) => {
    const { sideCircles } = await import('/src/view/drawSide.ts');
    const canvas = [...window.canvases].find((c) => c.renderer.domElement.closest('.side') && c.renderer.domElement.isConnected);
    const [first] = sideCircles(window.scadnano.app.state.design, 'default_group'), { left, top } = canvas.renderer.domElement.getBoundingClientRect(), { x, y, zoom } = canvas.view;
    return [left + (first.cx - x) * zoom, top + (first.cy + row * 90.36 - y) * zoom];
  }, row);

  await mouse.move(...await sideAt(0));
  while ((await sideAt(HELICES))[1] > side.y + side.height - 20) { await mouse.wheel(0, 100); await wait(60); }
  for (let i = 1; i < HELICES; i++) { const at = await sideAt(i); await mouse.move(at[0], at[1] - 1); await mouse.click(...at); await wait(30); }
  await fit();
  await rightClick(0, 3, true);
  await choose('set max offset');
  await field('maximum').fill(String(LENGTH));
  await p.save('tutorial-max-offset', 'dialog');
  await ok();
  await p.key('s'); await fit(); // with the buttons of the select modes, which make the main view narrower
  await p.save('tutorial-helices');

  // scaffold
  await p.key('p');
  await draw(0, true, 0, LENGTH - 1);
  await expect('first strand', 1);
  await p.key('s');
  await rightClick(0, 100, true);
  await choose('set as scaffold');
  await p.key('n'); await p.click(0, 144, true);
  await expect('nick', 2);
  await p.key('s'); await p.key('Control+a'); await copy(); await paste();
  await p.click(1, 0, false); await picture('tutorial-paste');
  await expect('paste', 4);
  await p.key('Control+a'); await copy(); await paste(); await p.click(2, 0, true); await autopaste(10);
  await expect('autopaste of the scaffold', 48);
  await p.key('l'); await p.click(0, 144, true);
  await expect('ligate', 47);
  await picture('tutorial-scaffold-domains');
  await p.key('s'); await p.key('Alt+e'); await p.key('Control+a');
  await p.menu('Edit', 'Connect selected ends by crossovers');
  await expect('scaffold', 1);
  await p.key('Escape');
  await picture('tutorial-scaffold');
  await p.menu('Edit', 'Copy/Paste/Select', 'Pasted strands keep original color'); await p.key('Escape'); await p.key('Escape');

  // staples at the edges
  await p.key('p');
  // from the inside, since a drag that starts on a crossover of the scaffold draws nothing
  await draw(0, false, 15, 0); await draw(1, true, 15, 0); await crossover(0, 15);
  await draw(0, false, 272, 287); await draw(1, true, 272, 287); await crossover(0, 272);
  await expect('edge staples', 3);
  await show(0, -5, 60); await part('tutorial-edge-staple', 0.38); await fit();
  const selectStaples = async (helix, start, helix2, end) => {
    await p.key('Escape'); await box(await p.at(helix, start, true, -4, -1.4), await p.at(helix2, end - 1, false, 4, 1.4)); await copy();
  };
  await p.key('s'); await p.key('Alt+s');
  await selectStaples(0, 0, 1, LENGTH);
  await autopaste(11);
  await expect('all edge staples', 25);
  await fit(); await picture('tutorial-edges');
  // at the seam
  await p.key('p');
  await draw(1, true, 128, 135); await draw(2, false, 151, 128); await crossover(1, 128);
  await draw(1, true, 136, 159); await draw(2, false, 159, 152); await crossover(1, 159);
  await expect('seam staples', 27);
  await show(0, 115, 60); await part('tutorial-seam-staples', 0.6); await fit();
  await p.key('s'); await selectStaples(1, 128, 2, 160); await autopaste(10);
  await expect('all seam staples', 47);
  // inside
  await p.key('p');
  await draw(0, false, 23, 16); await draw(1, true, 16, 31); await draw(2, false, 31, 24); await crossover(0, 16); await crossover(1, 31);
  await expect('inner staple', 48);
  await show(0, -5, 60); await part('tutorial-inner-staple', 0.6); await fit();
  await p.key('s'); await selectStaples(0, 16, 2, 32); await autopaste(10);
  await expect('first column', 58);
  await selectStaples(0, 16, 22, 32); await paste(); await p.click(1, 32, true);
  await expect('second column', 69);
  await p.key('p');
  await draw(0, false, 47, 24); await draw(1, true, 40, 47); await crossover(0, 47);
  await draw(22, false, 23, 16); await draw(23, true, 16, 39); await crossover(22, 16);
  await expect('top and bottom', 71);
  await picture('tutorial-two-columns');
  await p.key('s'); await selectStaples(0, 16, 23, 48); await paste(); await p.click(0, 48, false); await autopaste(4);
  await expect('blocks', 191);
  await fit(); await picture('tutorial-blocks');
  // the two columns next to the seam, and the last two staples
  await selectStaples(0, 80, 23, 104); await paste(); await p.click(0, 112, false);
  await expect('column left of the seam', 203);
  await selectStaples(0, 184, 23, 208); await paste(); await p.click(0, 152, false);
  await expect('column right of the seam', 215);
  await p.key('p'); await draw(0, false, 151, 120); await draw(23, true, 136, 167);
  await expect('all staples', 217);

  // deletions
  await p.key('p'); await p.key('d');
  for (const offset of [19, 67, 115, 163, 211, 259]) { await keyboard.down('Control'); await p.click(0, offset, true); await keyboard.up('Control'); }
  await picture('tutorial-deletions');

  // DNA
  await p.key('s');
  await rightClick(0, 130, true);
  await choose('edit DNA', 'assign DNA…');
  await field('sequence of a scaffold').selectOption({ index: 1 });
  await ok(); await wait(500);
  await show(21, 128, 50); await part('tutorial-dna', 0.7); await fit();
  await setting({ showDna: false }); await picture('tutorial-finished'); await setting({ showDna: true });

  // export
  await p.menu('Export', 'DNA sequences…');
  await field('export format').selectOption({ label: 'IDT 96-well plate(s) (.xlsx)' });
  await field('sort strands').check();
  await p.save('tutorial-export', 'dialog');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('dialog button').filter({ hasText: 'OK' }).click()]);
  if (download.suggestedFilename() !== 'sequences.xlsx') throw new Error(`export: ${download.suggestedFilename()}`);
  return page.evaluate(async () => (await import('/src/state/writeDesign.ts')).writeDesign(window.scadnano.app.state.design));
}
