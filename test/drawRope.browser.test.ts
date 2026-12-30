// What drawRope draws for the rope of the rope select mode, and lines whose width is in CSS pixels, read back from the
// WebGL canvas.

import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Point } from '../src/geometry/layout.ts';
import { Drawing, LayerCanvas } from '../src/view/canvas.svelte.ts';
import { drawRope } from '../src/view/drawRope.ts';
import type { RGB, Style } from '../src/view/gpu.ts';
import { MAIN_LAYERS, type MainLayer } from '../src/view/style.ts';
import { showOnCanvas } from './canvasEffect.svelte.ts';
import { colorsOf, itemsOf, pointOf } from './drawItems.ts';

describe('drawRope', () => {
  // CSS colors of the Dart version's rope
  const GRAY: RGB = [128, 128, 128], DIM_GRAY: RGB = [105, 105, 105], RED: RGB = [255, 0, 0], DARK_RED: RGB = [139, 0, 0];
  const SQUARE: Point[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
  /** A C, open to the right. */
  const CONCAVE: Point[] = [[0, 0], [90, 0], [90, 20], [30, 20], [30, 70], [90, 70], [90, 100], [0, 100]];
  const CONCAVE_AREA = 90 * 20 + 30 * 50 + 90 * 30;

  function draw(corners: readonly Point[], pointer?: Point) {
    const d = new Drawing(MAIN_LAYERS);
    drawRope(d, corners, pointer);
    return d;
  }
  const items = (d: Drawing<MainLayer>, layer: MainLayer) => itemsOf(d, MAIN_LAYERS, layer);
  const layersOf = (d: Drawing<MainLayer>) => new Set([...d.layers].filter(([, l]) => l.items.length > 0).map(([name]) => name));
  const triangles = (d: Drawing<MainLayer>, layer: MainLayer) => items(d, layer).map((t) => [pointOf(t, 0), pointOf(t, 1), pointOf(t, 2)] as const);
  type Triangle = ReturnType<typeof triangles>[number];
  /** Twice the area of a triangle, signed by which way it turns. */
  const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const area = (t: readonly Triangle[]) => t.reduce((sum, [a, b, c]) => sum + Math.abs(turn(a, b, c)) / 2, 0);
  const covers = ([a, b, c]: Triangle, p: Point) => {
    const signs = [turn(a, b, p), turn(b, c, p), turn(c, a, p)];
    return signs.every((s) => s > 0) || signs.every((s) => s < 0);
  };
  /** The edges of a closed polygon, as items of a line layer. */
  const closed = (corners: readonly Point[]) => corners.map((p, k) => [...p, ...corners[(k + 1) % corners.length]!]);

  test('without corners, nothing is drawn, even with a pointer', () => {
    expect(layersOf(draw([]))).toEqual(new Set());
    expect(layersOf(draw([], [10, 20]))).toEqual(new Set());
  });

  test('without a pointer, the polygon is filled gray with closed dim gray edges, and there is no next rope', () => {
    const d = draw(SQUARE);
    expect(layersOf(d)).toEqual(new Set(['rope', 'ropeEdges']));
    expect(items(d, 'ropeEdges')).toEqual(closed(SQUARE));
    expect(colorsOf(d, 'ropeEdges')).toEqual(SQUARE.map(() => DIM_GRAY));
    expect(area(triangles(d, 'rope'))).toBeCloseTo(100 * 100, 6);
    expect(colorsOf(d, 'rope')).toEqual(items(d, 'rope').map(() => GRAY));
  });

  test('the triangles of a concave rope cover exactly its inside, once', () => {
    const inside = ([x, y]: Point) => x < 90 && (x < 30 || y < 20 || y > 70);
    for (const corners of [CONCAVE, CONCAVE.toReversed()]) {
      const found = triangles(draw(corners), 'rope');
      expect(area(found)).toBeCloseTo(CONCAVE_AREA, 6);
      // points that are on no edge of a triangle, as those join corners at whole numbers
      for (let x = 1.137; x < 100; x += 4.31) {
        for (let y = 1.259; y < 100; y += 4.73) {
          const p: Point = [x, y];
          expect(found.filter((t) => covers(t, p)), `at ${x}, ${y}`).toHaveLength(inside(p) ? 1 : 0);
        }
      }
    }
  });

  test('with a pointer where a corner can be added, the polygon with it is drawn too, in the same grays', () => {
    const corners = SQUARE.slice(0, 3), pointer = SQUARE[3]!;
    const d = draw(corners, pointer);
    expect(layersOf(d)).toEqual(new Set(['rope', 'nextRope', 'ropeEdges']));
    expect(area(triangles(d, 'rope'))).toBeCloseTo(100 * 100 / 2, 6);
    expect(area(triangles(d, 'nextRope'))).toBeCloseTo(100 * 100, 6);
    expect(colorsOf(d, 'nextRope')).toEqual(items(d, 'nextRope').map(() => GRAY));
    expect(items(d, 'ropeEdges')).toEqual([...closed(corners), ...closed(SQUARE)]);
    expect(colorsOf(d, 'ropeEdges')).toEqual(Array(7).fill(DIM_GRAY));
  });

  test('with a pointer where the rope would cross itself, the polygon with it is red with dark red edges, and the rope stays gray', () => {
    // the edge from (100, 100) to the pointer crosses the one from (0, 0) to (100, 0)
    const corners = SQUARE.slice(0, 3), pointer: Point = [50, -50];
    const d = draw(corners, pointer);
    expect(colorsOf(d, 'rope')).toEqual(items(d, 'rope').map(() => GRAY));
    expect(items(d, 'nextRope').length).toBeGreaterThan(0);
    expect(colorsOf(d, 'nextRope')).toEqual(items(d, 'nextRope').map(() => RED));
    expect(items(d, 'ropeEdges')).toEqual([...closed(corners), ...closed([...corners, pointer])]);
    expect(colorsOf(d, 'ropeEdges')).toEqual([...Array(3).fill(DIM_GRAY), ...Array(4).fill(DARK_RED)]);
  });

  test('with the pointer at the last corner, as right after a press, there is no next rope', () => {
    for (const n of [1, 3, 4]) {
      const corners = SQUARE.slice(0, n), d = draw(corners, [...corners.at(-1)!]);
      expect(items(d, 'nextRope')).toEqual([]);
      expect(colorsOf(d, 'ropeEdges')).toEqual(corners.map(() => DIM_GRAY));
    }
  });

  test('one corner and a pointer give a line between them and no fill', () => {
    const d = draw([[10, 20]], [40, 60]);
    expect(layersOf(d)).toEqual(new Set(['ropeEdges']));
    expect(items(d, 'ropeEdges')).toContainEqual([10, 20, 40, 60]);
  });

  test('the fills are half and a quarter opaque, the edges 2 CSS pixels wide, over the strands, and the edges on top', () => {
    expect(MAIN_LAYERS.rope.opacity).toBe(0.5);
    expect(MAIN_LAYERS.nextRope.opacity).toBe(0.25);
    expect(MAIN_LAYERS.ropeEdges).toMatchObject({ width: 2, widthOnScreen: true });
    const order = Object.keys(MAIN_LAYERS), at = (layer: MainLayer) => order.indexOf(layer);
    expect(at('rope')).toBeGreaterThan(at('domains'));
    expect(at('ropeEdges')).toBeGreaterThan(at('rope'));
    expect(at('ropeEdges')).toBeGreaterThan(at('nextRope'));
  });
});

describe('the width of lines on the WebGL canvas', () => {
  const STYLES = {
    onScreen: { kind: 'lines', width: 6, widthOnScreen: true, color: [0, 0, 0] },
    onPage: { kind: 'lines', width: 6, color: [0, 0, 0] },
  } satisfies Record<string, Style>;
  type Layer = keyof typeof STYLES;

  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
    vi.unstubAllGlobals();
  });

  /** The thickness in CSS pixels, at each zoom, of a horizontal black line of a layer through the middle of a canvas. */
  async function thicknesses(layer: Layer, zooms: readonly number[]) {
    const width = 200, height = 150, div = document.createElement('div');
    Object.assign(div.style, { position: 'fixed', left: '0px', top: '0px', width: `${width}px`, height: `${height}px` });
    document.body.append(div);
    cleanups.push(() => div.remove());
    const canvas = new LayerCanvas<Layer>(div, STYLES);
    cleanups.push(() => canvas.destroy());
    cleanups.push(showOnCanvas(canvas, (d) => { d.items(layer).push(-1000, 0, 1000, 0); }));
    const element = div.querySelector('canvas')!, result: number[] = [];
    for (const zoom of zooms) {
      canvas.setView({ x: -width / 2 / zoom, y: -height / 2 / zoom, zoom });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const copy = Object.assign(document.createElement('canvas'), { width: element.width, height: element.height });
      const context = copy.getContext('2d')!;
      context.drawImage(element, 0, 0);
      const { data } = context.getImageData(Math.floor(element.width / 2), 0, 1, element.height);
      // how dark the pixels of a column are, in all: a pixel partly covered counts partly
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) dark += 1 - data[i]! / 255;
      result.push(dark / (element.height / height));
    }
    return result;
  }

  test('a line with widthOnScreen has its width in CSS pixels at every zoom', async () => {
    for (const thickness of await thicknesses('onScreen', [0.25, 1, 8])) expect(thickness).toBeCloseTo(6, 1);
  });

  test('a line without widthOnScreen gets thicker with the zoom', async () => {
    const [small, large] = await thicknesses('onPage', [0.5, 8]);
    expect(small).toBeCloseTo(3, 1);
    expect(large).toBeCloseTo(48, 1);
  });

  test('on a screen with 2 pixels per CSS pixel, a line with widthOnScreen still has its width in CSS pixels', async () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const found = await thicknesses('onScreen', [0.5, 4]);
    expect(document.querySelector('canvas')!.width).toBe(400);
    for (const thickness of found) expect(thickness).toBeCloseTo(6, 1);
  });
});
