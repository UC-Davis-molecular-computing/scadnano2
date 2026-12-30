// What the pencil draws: drawPreview's faint lines and curves in the main view, and drawSidePencil in the side view.

import { describe, expect, test } from 'vitest';
import type { Cubic } from '../src/geometry/curves.ts';
import { placeHelices, type Point } from '../src/geometry/layout.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GROUP_NAME, type Design } from '../src/state/design.ts';
import { Drawing } from '../src/view/canvas.svelte.ts';
import { drawPreview, type MainScene, type Preview } from '../src/view/drawMain.ts';
import { drawSidePencil, sideCircles } from '../src/view/drawSide.ts';
import type { RGB } from '../src/view/gpu.ts';
import { GOLDENROD, MAIN_LAYERS, SIDE_LAYERS, type MainLayer, type SideLayer } from '../src/view/style.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { colorsOf, expectNear, itemsOf, pointOf } from './drawItems.ts';

/** The layers of a drawing that have items. */
const layersOf = <L extends string>(d: Drawing<L>) => new Set([...d.layers].filter(([, l]) => l.items.length > 0).map(([name]) => name));

describe('drawPreview', () => {
  const design = createDesign({ helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square' });
  const scene: MainScene = { design, places: placeHelices(design), settings: DEFAULT_VIEW_SETTINGS };
  const RED: RGB = [200, 0, 0], GREEN: RGB = [0, 150, 0], BLUE: RGB = [0, 0, 220];
  const items = (d: Drawing<MainLayer>, layer: MainLayer) => itemsOf(d, MAIN_LAYERS, layer);
  function preview(p: Preview) {
    const d = new Drawing(MAIN_LAYERS);
    drawPreview(d, scene, p);
    return d;
  }

  test('lines go to faintLines, from their start to their end, each in its color, and nothing else is drawn', () => {
    const a: [Point, Point] = [[10, 20], [130, 45]], b: [Point, Point] = [[-5, 7.5], [60, -12]];
    const d = preview({ lines: [{ from: a[0], to: a[1], color: RED }, { from: b[0], to: b[1], color: GREEN }], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['faintLines']));
    const [first, second] = items(d, 'faintLines');
    expect(items(d, 'faintLines')).toHaveLength(2);
    expectNear(pointOf(first!, 0), a[0]);
    expectNear(pointOf(first!, 1), a[1]);
    expectNear(pointOf(second!, 0), b[0]);
    expectNear(pointOf(second!, 1), b[1]);
    expect(colorsOf(d, 'faintLines')).toEqual([RED, GREEN]);
  });

  test('curves go to faintCurves, with their four control points, each in its color', () => {
    const c1: Cubic = [[0, 0], [10, 30], [40, 30], [50, 0]], c2: Cubic = [[5, 5], [6, 7], [8, 9], [10, 11]];
    const d = preview({ curves: [{ curve: c1, color: BLUE }, { curve: c2, color: RED }], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['faintCurves']));
    const curves = items(d, 'faintCurves');
    expect(curves).toHaveLength(2);
    for (let k = 0; k < 4; k++) {
      expectNear(pointOf(curves[0]!, k), c1[k]!);
      expectNear(pointOf(curves[1]!, k), c2[k]!);
    }
    expect(colorsOf(d, 'faintCurves')).toEqual([BLUE, RED]);
  });

  test('lines and curves keep their colors when not allowed', () => {
    const d = preview({ lines: [{ from: [0, 0], to: [1, 1], color: GREEN }], curves: [{ curve: [[0, 0], [1, 1], [2, 1], [3, 0]], color: BLUE }], allowed: false });
    expect(colorsOf(d, 'faintLines')).toEqual([GREEN]);
    expect(colorsOf(d, 'faintCurves')).toEqual([BLUE]);
  });

  test('the faint layers are half transparent, as wide as strands, and drawn under the moving layers', () => {
    expect(MAIN_LAYERS.faintLines.kind).toBe('lines');
    expect(MAIN_LAYERS.faintCurves.kind).toBe('curves');
    expect(MAIN_LAYERS.faintCurves.opacity).toBe(MAIN_LAYERS.faintLines.opacity);
    expect(MAIN_LAYERS.faintCurves.opacity).toBeLessThan(1);
    expect(MAIN_LAYERS.faintCurves.width).toBe(MAIN_LAYERS.movingCurves.width);
    const order = Object.keys(MAIN_LAYERS);
    expect(order.indexOf('faintCurves')).toBeGreaterThan(order.indexOf('domains'));
    expect(order.indexOf('faintCurves')).toBeLessThan(order.indexOf('movingLines'));
  });
});

describe('drawSidePencil', () => {
  /** Three helices on the square grid at (0,0), (0,1) and (0,2). */
  const design = createDesign({ helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square' });
  const circles = sideCircles(design, DEFAULT_GROUP_NAME);
  const [c0, c1] = circles, r = c0!.r, spacing = c1!.cy - c0!.cy;
  const items = (d: Drawing<SideLayer>, layer: SideLayer) => itemsOf(d, SIDE_LAYERS, layer);
  function draw(p: Point, d0: Design = design, group = DEFAULT_GROUP_NAME) {
    const d = new Drawing(SIDE_LAYERS);
    drawSidePencil(d, d0, group, p);
    return d;
  }

  test('over a helix, a removable circle of its size at its center, and nothing else', () => {
    const d = draw([c1!.cx + r / 2, c1!.cy - r / 3]);
    expect(layersOf(d)).toEqual(new Set(['removable']));
    expect(items(d, 'removable')).toEqual([[c1!.cx, c1!.cy, 2 * r, 2 * r, 0, r]]);
  });

  test('just inside the edge of a helix still is over it', () => {
    const d = draw([c0!.cx + r * 0.99, c0!.cy]);
    expect(items(d, 'removable')).toEqual([[c0!.cx, c0!.cy, 2 * r, 2 * r, 0, r]]);
  });

  test('over a free grid cell, a pale circle with a gold rim at the center of that cell', () => {
    // grid position (1, 1), to the right of helix 1, a little off its center
    const cx = c1!.cx + spacing, cy = c1!.cy;
    const d = draw([cx + r / 4, cy - r / 5]);
    expect(layersOf(d)).toEqual(new Set(['newHelix', 'newHelixRim']));
    const [rim] = items(d, 'newHelixRim'), [fill] = items(d, 'newHelix');
    expect(items(d, 'newHelixRim')).toHaveLength(1);
    expect(items(d, 'newHelix')).toHaveLength(1);
    expect(rim![0]).toBeCloseTo(cx, 6);
    expect(rim![1]).toBeCloseTo(cy, 6);
    expect(fill!.slice(0, 2)).toEqual(rim!.slice(0, 2));
    // the rim shows around the fill, both about the size of a helix
    expect(rim![2]).toBeGreaterThan(fill![2]!);
    expect(rim![5]).toBeGreaterThan(fill![5]!);
    expect(rim![5]).toBeCloseTo(r + 0.5, 6);
    expect(fill![5]).toBeCloseTo(r - 0.5, 6);
    expect(rim![2]).toBeCloseTo(2 * rim![5]!, 6);
    expect(fill![3]).toBeCloseTo(2 * fill![5]!, 6);
  });

  test('a point in the cell of a helix, outside its circle, shows that a click would remove it, as in the Dart version', () => {
    // in the cell of helix 0 at (0,0), outside its circle
    const d = draw([c0!.cx + 0.45 * spacing, c0!.cy + 0.45 * spacing]);
    expect(Math.hypot(0.45 * spacing, 0.45 * spacing)).toBeGreaterThan(r);
    expect(layersOf(d)).toEqual(new Set(['removable']));
    const [circle] = items(d, 'removable');
    expect(circle![0]).toBeCloseTo(c0!.cx, 6);
    expect(circle![1]).toBeCloseTo(c0!.cy, 6);
  });

  test('a point below the last helix offers the free cell under it', () => {
    const d = draw([c0!.cx, c0!.cy + 3 * spacing]);
    const [rim] = items(d, 'newHelixRim');
    expect(rim![0]).toBeCloseTo(c0!.cx, 6);
    expect(rim![1]).toBeCloseTo(c0!.cy + 3 * spacing, 6);
  });

  test('in a group without a grid, the new helix is centered at the point', () => {
    const free = createDesign({
      helices: [{ idx: 0, position: { x: 0, y: 0, z: 0 }, maxOffset: 20 }],
      groups: new Map([[DEFAULT_GROUP_NAME, createGroup({ grid: 'none', helicesViewOrder: [0] })]]),
    });
    const d = draw([40, 70], free);
    const [rim] = items(d, 'newHelixRim'), [fill] = items(d, 'newHelix');
    expect(rim!.slice(0, 2)).toEqual([40, 70]);
    expect(fill!.slice(0, 2)).toEqual([40, 70]);
    expect(items(d, 'removable')).toEqual([]);
  });

  test('a group that is not in the design draws nothing', () => {
    expect(layersOf(draw([0, 0], design, 'missing'))).toEqual(new Set());
  });

  test('the new helix is drawn under the helices, pale goldenrod in a goldenrod rim, and removable over them, light gray', () => {
    const order = Object.keys(SIDE_LAYERS);
    expect(order.indexOf('newHelixRim')).toBeLessThan(order.indexOf('newHelix'));
    expect(order.indexOf('newHelix')).toBeLessThan(order.indexOf('circles'));
    expect(order.indexOf('removable')).toBeGreaterThan(order.indexOf('circles'));
    expect(order.indexOf('removable')).toBeLessThan(order.indexOf('idxs'));
    expect(SIDE_LAYERS.newHelixRim.color).toEqual(GOLDENROD);
    expect(SIDE_LAYERS.newHelix.color).toEqual([238, 232, 170]);
    expect(SIDE_LAYERS.removable.color).toEqual([211, 211, 211]);
  });
});
