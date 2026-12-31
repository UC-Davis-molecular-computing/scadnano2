// The letters of WebGL: the texture they come from, and how sharp they are on the screen.

import { afterEach, expect, test } from 'vitest';
import { LayerCanvas, type Drawing } from '../src/view/canvas.svelte.ts';
import { ATLAS, atlas, DISTANCES, FONTS, HALO } from '../src/view/fonts.ts';
import type { Style } from '../src/view/gpu.ts';
import { text } from '../src/view/text.ts';
import { showOnCanvas } from './canvasEffect.svelte.ts';

const LAYERS = {
  under: { kind: 'boxes', color: [255, 0, 0] }, plain: { kind: 'glyphs', color: [0, 0, 0] }, outlined: { kind: 'glyphs', color: [0, 0, 0], halo: true },
} as const satisfies Record<string, Style>;
type Layer = keyof typeof LAYERS;

const cleanups: (() => void)[] = [];
afterEach(() => { for (const f of cleanups.splice(0)) f(); });

/** The colors along the horizontal line y = 0 of the page, from 200 CSS pixels left of the origin to 200 right of it, and the device pixels per CSS pixel. */
async function scan(zoom: number, draw: (d: Drawing<Layer>) => void): Promise<{ row: number[][]; ratio: number }> {
  const div = document.createElement('div');
  Object.assign(div.style, { position: 'fixed', left: '0', top: '0', width: '400px', height: '300px' });
  document.body.append(div);
  const canvas = new LayerCanvas<Layer>(div, LAYERS);
  canvas.setView({ x: -200 / zoom, y: -150 / zoom, zoom });
  const stop = showOnCanvas(canvas, draw);
  cleanups.push(() => { stop(); canvas.destroy(); div.remove(); });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const element = div.querySelector('canvas')!, copy = document.createElement('canvas');
  copy.width = element.width; copy.height = element.height;
  const context = copy.getContext('2d')!;
  context.drawImage(element, 0, 0);
  const { data } = context.getImageData(0, Math.round(element.height / 2), element.width, 1);
  return { row: Array.from({ length: element.width }, (_, i) => [...data.slice(4 * i, 4 * i + 3)]), ratio: element.width / 400 };
}

/** An I whose stem crosses the line y = 0: `size` world units high, in the font of the DNA. */
const stem = (layer: 'plain' | 'outlined', size: number) => (d: Drawing<Layer>) => { text(d.items(layer), 'I', 0, 0.3 * size, { font: 'mono', size }); };
const between = (row: number[][]) => row.filter(([r]) => r! > 25 && r! < 230).length;
const dark = (row: number[][]) => row.reduce((sum, [r]) => sum + 1 - r! / 255, 0);

test('the edges of large letters are as sharp as those of small ones', async () => {
  // 240 CSS pixels, four times as large as in the texture: a stem has two edges, each at most two pixels wide
  const { row } = await scan(20, stem('plain', 12));
  expect(dark(row)).toBeGreaterThan(10);
  expect(between(row)).toBeLessThanOrEqual(4);
});

test('a stem gets wider in proportion to the zoom, also where the distances take over from the coverage', async () => {
  const widths: number[] = [];
  for (const size of [40, 60, 90, 120, 240]) {
    const { row, ratio } = await scan(size / 12, stem('plain', 12));
    widths.push(dark(row) / ratio / size);
  }
  expect(Math.min(...widths)).toBeGreaterThan(0.05);
  // within 1% of the size of the letter
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.01);
});

test('large letters have the white outline, as wide as in the SVG export', async () => {
  const size = 240, { row, ratio } = await scan(20, (d) => { d.items('under').push(0, 0, 100, 100, 0, 0); stem('outlined', 12)(d); });
  const black = row.map(([r], i) => r! < 128 ? i : -1).filter((i) => i >= 0), last = black.at(-1)!;
  const red = row.findIndex(([r, g], i) => i > last && r! > 200 && g! < 128);
  expect((red - last) / ratio).toBeGreaterThan(HALO * size - 2.5);
  expect((red - last) / ratio).toBeLessThan(HALO * size + 2.5);
});

test('the distances in the texture belong to the same letters as the coverage, in the same places', () => {
  const { pixels, width, height } = atlas(), edge = 255 * (1 - DISTANCES.inside), perPixel = 255 / DISTANCES.radius;
  let inside = 0, wrong = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const covered = pixels[i]!, distance = pixels[i + 2]!;
    if (covered === 255) inside++;
    // a pixel that is all in or all out is at least half a pixel from the edge; TinySDF is off by up to a quarter, and blurring rounds corners
    if (covered === 255 && distance < edge - perPixel || covered === 0 && distance > edge + perPixel) wrong++;
  }
  expect(width).toBe(ATLAS.cell * ATLAS.columns);
  expect(height).toBe(ATLAS.cell * ATLAS.rows);
  expect(inside).toBeGreaterThan(1000 * Object.keys(FONTS).length);
  // the fonts fit their letters to the pixels, which moves a few edges by a pixel between the two sizes that are drawn
  expect(wrong / inside).toBeLessThan(0.002);
});
