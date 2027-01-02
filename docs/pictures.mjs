// Takes the pictures in docs/images from the running program. Run `npm run dev` first, then this, with the names of
// pictures to take only those:
//   node docs/pictures.mjs [name...]
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { tutorial } from './tutorial.mjs';

const PAGE = 'http://127.0.0.1:5173/', wait = (ms) => new Promise((done) => setTimeout(done, ms));
const example = (name) => readFileSync(new URL(`../public/examples/${name}.sc`, import.meta.url), 'utf8');
/** The example design of terminology.md. */
const small = readFileSync(new URL('terminology.md', import.meta.url), 'utf8').match(/```json\r?\n([^]*?)```/)[1];
const BLUE = '#0066cc', ORANGE = '#f74308', GREEN = '#57bb00', PURPLE = '#7300de';
const designOf = (numHelices, max_offset, strands, more = {}) =>
  JSON.stringify({ grid: 'square', helices: Array.from({ length: numHelices }, (_, i) => ({ max_offset, grid_position: [0, i] })), strands, ...more });
const domain = (helix, forward, start, end, more = {}) => ({ helix, forward, start, end, ...more });

/** The program in a window of its own. */
class Program {
  static async open(browser, { design, settings = {}, size = [1000, 420] }) {
    const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1.5 });
    const program = new Program(), page = program.page = await context.newPage();
    // a clipboard for this window alone, which leaves the real one as it is
    await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; }, readText: async () => window.copied ?? '' } }); });
    await page.goto(PAGE);
    await page.waitForFunction(() => window.scadnano);
    await page.evaluate(async ({ design, settings }) => {
      // the address that the page itself used, which ends in ?t=… after the file was edited
      const loaded = performance.getEntriesByType('resource').map(({ name }) => name).find((name) => name.includes('/src/view/canvas.svelte.ts'));
      const { LayerCanvas } = await import(loaded), { setView } = LayerCanvas.prototype;
      window.canvases = new Set();
      LayerCanvas.prototype.setView = function (view) { window.canvases.add(this); return setView.call(this, view); };
      Object.assign(window.scadnano.settings, { saveToOpenedFile: false, ...settings });
      await window.scadnano.loadText(design, 'design.sc');
    }, { design, settings });
    await wait(500);
    return program;
  }
  /** Where a base is in the window, or a place `down` bases below and `right` bases beside it. */
  at(helix, offset, forward, right = 0, down = 0) {
    return this.page.evaluate(async ({ helix, offset, forward, right, down }) => {
      const { placeHelices, baseCenter } = await import('/src/geometry/layout.ts');
      const place = placeHelices(window.scadnano.app.state.design).get(helix), { base } = place.sizes, [x, y] = baseCenter(place.y, base, offset, forward);
      const point = place.placement.apply(x + right * base, y + down * base);
      const canvas = [...window.canvases].find((c) => c.renderer.domElement.closest('.main') && c.renderer.domElement.isConnected);
      const { left, top } = canvas.renderer.domElement.getBoundingClientRect(), { x: x0, y: y0, zoom } = canvas.view;
      return [left + (point[0] - x0) * zoom, top + (point[1] - y0) * zoom];
    }, { helix, offset, forward, right, down });
  }
  async move(...where) { const [x, y] = await this.at(...where); await this.page.mouse.move(x - 2, y); await this.page.mouse.move(x, y); }
  async click(...where) { await this.move(...where); await this.page.mouse.down(); await this.page.mouse.up(); await wait(100); }
  dispatch(action) { return this.page.evaluate((a) => window.scadnano.app.dispatch(a), action); }
  key(key) { return this.page.keyboard.press(key); }
  /** Chooses an item of the menus that starts with each of these. */
  async menu(title, ...items) {
    await this.page.locator(`.menu-title:text-is("${title}")`).click();
    for (const item of items) await this.page.locator('.menu-item').filter({ hasText: item }).first().click();
    await wait(300);
  }
  async box(selector) { return this.page.locator(selector).first().boundingBox(); }
  /** Writes names next to parts of the window, each with an arrow to a point. */
  async label(labels) {
    await this.page.evaluate((labels) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1000';
      svg.innerHTML = '<defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#c00"/></marker></defs>'
        + labels.map(([text, [x, y], to]) => {
          const width = text.length * 8.2 + 12, cx = x + width / 2;
          let line = '';
          if (to) {
            // from the edge of the box that faces the point
            const dx = to[0] - cx, dy = to[1] - y, k = Math.min(Math.abs(width / 2 / (dx || 1e-9)), Math.abs(12 / (dy || 1e-9)));
            line = `<line x1="${cx + dx * k}" y1="${y + dy * k}" x2="${to[0]}" y2="${to[1]}" stroke="#c00" stroke-width="1.5" marker-end="url(#head)"/>`;
          }
          return `${line}<rect x="${x}" y="${y - 12}" width="${width}" height="24" rx="4" fill="#fff" stroke="#c00"/>`
            + `<text x="${cx}" y="${y + 5}" text-anchor="middle" font-family="Arial" font-size="15" fill="#c00">${text}</text>`;
        }).join('');
      document.body.append(svg);
    }, labels);
  }
  path(name) { return new URL(`images/${name}.png`, import.meta.url).pathname.replace(/^\/(?=\w:)/, ''); }
  async save(name, selector) {
    await wait(300);
    const clip = selector && await this.box(selector);
    await this.page.screenshot({ path: this.path(name), ...(clip && { clip }) });
  }
  close() { return this.page.context().close(); }
}

const center = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
const MAIN = '.main';

const PICTURES = {
  window: { design: small, size: [1100, 560], settings: { sideWidthPercent: 18 }, async take(p) {
    const [side, main] = [await p.box('.side'), await p.box(MAIN)], buttons = await p.page.locator('.design > :last-child').boundingBox();
    await p.label([
      ['menu bar', [420, 16]], ['Group menu', [side.x + 85, side.y + 16], [side.x + 58, side.y + 16]],
      ['side view', [side.x + 50, side.y + 60]], ['main view', [main.x + main.width / 2 - 40, main.y + 40]],
      ['select modes', [buttons.x - 130, buttons.y + 130], [buttons.x + 4, buttons.y + 130]],
      ['edit modes', [buttons.x - 130, buttons.y + 260], [buttons.x + buttons.width / 2 + 6, buttons.y + 260]], ['footer', [150, 546], [80, 548]],
    ]);
    await p.save('window');
  } },
  'example-design': { design: small, size: [1250, 580], settings: { sideWidthPercent: 1, showAxisArrows: false }, async take(p) {
    const label = async (text, where, right, down) => [text, await p.at(...where, right, down), await p.at(...where)];
    await p.label([
      await label('scaffold', [0, 18, true], -4, -5), await label('insertion', [0, 26, true], -2, -5), await label("5' end", [1, 23, false], -3, 4),
      await label("3' end", [1, 24, false], 1, 4), await label('loopout', [0, 39, true], 2, -4), await label('deletion', [1, 20, true], -6, -4.5),
      await label('staple', [1, 32, true], -2, -4), await label('crossover', [0, 8, false], -9, 4), await label('modification', [0, 39, false], 3.5, 3),
    ]);
    await p.save('example-design', MAIN);
  } },
  'first-design': { size: [1000, 260], settings: { sideWidthPercent: 1, showAxisArrows: false }, design: designOf(2, 64, [
    { color: BLUE, is_scaffold: true, domains: [domain(0, true, 8, 40), domain(1, false, 8, 40)] },
    { color: ORANGE, domains: [domain(1, true, 8, 24), domain(0, false, 8, 24)] }, { color: GREEN, domains: [domain(0, false, 24, 40), domain(1, true, 24, 40)] },
  ]), take: (p) => p.save('first-design', MAIN) },
  grids: { async take(_, browser) {
    for (const grid of ['square', 'honeycomb', 'hex']) {
      const helices = [0, 1, 2].flatMap((v) => [0, 1, 2, 3].map((h) => ({ max_offset: 32, grid_position: [h, v] })));
      const p = await Program.open(browser, { design: JSON.stringify({ grid, helices, strands: [] }), size: [620, 400], settings: { sideWidthPercent: 65, showGridCoordinatesSideView: true, showAxisArrows: false } });
      await p.save(`grid-${grid}`, '.side .view');
      await p.close();
    }
  } },
  crossover: { size: [1000, 300], settings: { sideWidthPercent: 1, showAxisArrows: false }, design: designOf(2, 48, [
    { color: ORANGE, domains: [domain(0, true, 8, 24)] }, { color: GREEN, domains: [domain(1, false, 8, 24)] }]),
  async take(p) { await p.key('p'); await p.move(0, 23, true, 0, 2.2); await p.save('crossover', MAIN); } },
  rope: { size: [1000, 360], settings: { sideWidthPercent: 1, showAxisArrows: false }, design: designOf(3, 64, [0, 1, 2].flatMap((h) => [0, 1, 2].map((i) => (
    { color: [BLUE, ORANGE, GREEN][i], domains: [domain(h, true, 4 + 20 * i, 20 + 20 * i)] })))),
  async take(p) {
    await p.key('r'); await p.page.keyboard.down('Shift');
    for (const where of [[0, 2, true, 0, -3], [0, 22, true, 0, -3], [2, 62, true, 0, -3]]) await p.click(...where);
    await p.move(2, 42, true, 0, 3); await p.save('rope', MAIN); await p.page.keyboard.up('Shift');
  } },
  // a bundle of six helices, cut from the example; autostaple gives it crossovers
  'slice-bar': { size: [1100, 470], settings: { sideWidthPercent: 33, showSliceBar: true, sliceBarOffset: 27, showAxisArrows: false, showDna: false }, design: (() => {
    const helices = [[0, 0], [0, 1], [1, 1], [2, 1], [2, 0], [1, 0]].map((grid_position) => ({ max_offset: 56, grid_position }));
    return JSON.stringify({ grid: 'honeycomb', helices, strands: helices.map((_, h) => ({ color: BLUE, is_scaffold: true, domains: [domain(h, h % 2 === 0, 7, 49)] })) });
  })(), async take(p) { await p.dispatch({ type: 'autostaple' }); await p.save('slice-bar'); } },
  stars: { size: [1000, 260], settings: { sideWidthPercent: 1, showAxisArrows: false }, design: designOf(1, 40, [
    { color: BLUE, sequence: 'ACGTACGTACGTACGTACGTACGTACGTACGT', domains: [domain(0, true, 4, 20, { name: 'a' }), domain(0, true, 20, 36, { name: 'b' })] },
    { color: ORANGE, sequence: 'ACGTAGTACGTACGT', domains: [domain(0, false, 20, 36, { name: 'c*', deletions: [30] })] },
    { color: GREEN, sequence: 'ACGTATGTACGTACGT', domains: [domain(0, false, 4, 20, { name: 'a*' })] },
  ]), take: (p) => p.save('stars', MAIN) },
  extensions: { size: [1000, 330], settings: { sideWidthPercent: 1, showAxisArrows: false }, design: designOf(1, 32, [
    { color: PURPLE, sequence: 'TTTTTACGTACGTACGTACGTAAAAAAA', domains: [
      { extension_num_bases: 5, display_length: 2, display_angle: 60 }, domain(0, true, 8, 24), { extension_num_bases: 7, display_length: 2.5, display_angle: 30 }] }]),
  take: (p) => p.save('extensions', MAIN) },
  modifications: { size: [1000, 300], settings: { sideWidthPercent: 1, showAxisArrows: false }, design: designOf(1, 32, [
    { color: BLUE, sequence: 'ACGTACGTACGTACGTACGT', domains: [domain(0, true, 6, 26)], '5prime_modification': '/5Biosg/', '3prime_modification': '/3Cy3Sp/', internal_modifications: { 8: '/iBiodT/' } },
  ], {
    modifications_5p_in_design: { '/5Biosg/': { display_text: 'B', vendor_code: '/5Biosg/', location: "5'" } },
    modifications_3p_in_design: { '/3Cy3Sp/': { display_text: 'Cy3', vendor_code: '/3Cy3Sp/', location: "3'" } },
    modifications_int_in_design: { '/iBiodT/': { display_text: 'B', vendor_code: '/iBiodT/', location: 'internal', allowed_bases: ['T'] } },
  }), take: (p) => p.save('modifications', MAIN) },
  'dna-dialog': { design: small, size: [1100, 640], async take(p) {
    await p.move(0, 30, true); await p.page.mouse.click(...await p.at(0, 30, true), { button: 'right' });
    for (const item of ['edit DNA', 'assign DNA…']) await p.page.locator('.menu-item').filter({ hasText: item }).first().click();
    await p.page.locator('dialog select').first().selectOption({ index: 1 }).catch(() => {});
    await p.save('dna-dialog', 'dialog');
  } },
  'autobreak-dialog': { design: example('6_helix_origami_rectangle'), size: [1100, 640], async take(p) { await p.menu('Edit', 'Autobreak'); await p.save('autobreak-dialog', 'dialog'); } },
  staples: { design: example('6_helix_origami_rectangle'), size: [1000, 330], settings: { sideWidthPercent: 1, showAxisArrows: false, showDna: false }, async take(p) {
    await p.dispatch({ type: 'autostaple' }); await p.save('autostaple', MAIN);
    await p.dispatch({ type: 'autobreak', strands: 'staples', targetLength: 49, minLength: 15, maxLength: 60, minDistanceToCrossover: 3, thermodynamic: true });
    await p.save('autobreak', MAIN);
  } },
  'drawing-order': { async take(_, browser) {
    const design = designOf(4, 40, [{ color: ORANGE, domains: [domain(0, true, 8, 20), domain(3, false, 8, 20)] }, ...[1, 2].map((h) => ({ color: BLUE, domains: [domain(h, true, 4, 36)] }))]);
    for (const [name, drawDomainLinesOverCrossovers] of [['domains-over', true], ['crossovers-over', false]]) {
      const p = await Program.open(browser, { design, size: [700, 420], settings: { sideWidthPercent: 1, showAxisArrows: false, strokeWidth: 8, crossoverOpacity: 1, drawDomainLinesOverCrossovers } });
      await p.save(name, MAIN);
      await p.close();
    }
  } },
  // the steps of the tutorial, and the design that they make
  tutorial: { design: example('empty'), size: [1400, 860], settings: { showAxisArrows: false }, async take(p) {
    writeFileSync(new URL('24_helix_rectangle.sc', import.meta.url), await tutorial(p));
  } },
};

const names = process.argv.slice(2), browser = await chromium.launch({ channel: 'chrome' });
const wanted = Object.entries(PICTURES).filter(([name]) => names.length === 0 || names.includes(name));
// a few at a time
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let next = wanted.shift(); next; next = wanted.shift()) {
    const [name, { design, settings, size, take }] = next, program = design && await Program.open(browser, { design, settings, size });
    try { await take(program, browser); } catch (error) { console.error(name, error); process.exitCode = 1; }
    await program?.close();
  }
}));
await browser.close();
