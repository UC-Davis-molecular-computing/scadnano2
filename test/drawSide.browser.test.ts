// What the side view's draw function appends to a Drawing: helix circles, rims, grid coordinates and rotation arrows.

import { expect, test } from 'vitest';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GROUP_NAME, type Design } from '../src/state/design.ts';
import { Drawing } from '../src/view/canvas.svelte.ts';
import { drawSide, newHelixSpot, sideCircleAt, sideCircles } from '../src/view/drawSide.ts';
import { BLACK, GOLDENROD, HOT_PINK, rgb, SIDE_LAYERS, type SideLayer } from '../src/view/style.ts';
import { DEFAULT_VIEW_SETTINGS, type ViewSettings } from '../src/view/viewSettings.ts';
import { colorsOf, itemsOf, lettersOf } from './drawItems.ts';
import { drawStrand } from './drawStrand.ts';

const RED_STRAND = '#cc0000';

/** Three helices of the default group; a forward strand on helix 0 from 0 to 8. */
const design = createDesign({
  helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square',
  strands: [drawStrand(0, 0).to(8).color(RED_STRAND).build()],
});

function draw(d: Design, selected: readonly number[], settings: Partial<ViewSettings> = {}, group = DEFAULT_GROUP_NAME) {
  const drawing = new Drawing(SIDE_LAYERS);
  drawSide(drawing, d, group, new Set(selected), { ...DEFAULT_VIEW_SETTINGS, ...settings });
  return drawing;
}
const items = (d: Drawing<SideLayer>, layer: SideLayer) => itemsOf(d, SIDE_LAYERS, layer);

test('one gold circle per helix, at the places of sideCircles, with its index', () => {
  const d = draw(design, []);
  expect(colorsOf(d, 'circles')).toEqual([GOLDENROD, GOLDENROD, GOLDENROD]);
  expect(items(d, 'circles').map((c) => c.slice(0, 2))).toEqual(sideCircles(design, DEFAULT_GROUP_NAME).map((c) => [c.cx, c.cy]));
  expect(lettersOf(d, 'idxs')).toBe('012');
  expect(items(d, 'rims')).toEqual([]);
  // on the square grid at (0,0), (0,1) and (0,2): one column, going down, without overlapping
  const [a, b, c] = items(d, 'circles');
  expect(b![0]).toBeCloseTo(a![0]!, 6);
  expect(c![0]).toBeCloseTo(a![0]!, 6);
  expect(b![1]! - a![1]!).toBeGreaterThanOrEqual(a![2]!);
  expect(c![1]! - b![1]!).toBeCloseTo(b![1]! - a![1]!, 6);
});

test('a selected helix is pink with a red rim around it', () => {
  const d = draw(design, [1]);
  expect(colorsOf(d, 'circles')).toEqual([GOLDENROD, HOT_PINK, GOLDENROD]);
  const [rim] = items(d, 'rims'), pink = items(d, 'circles')[1]!;
  expect(items(d, 'rims')).toHaveLength(1);
  expect(rim!.slice(0, 2)).toEqual(pink.slice(0, 2));
  expect(rim![2]).toBeGreaterThan(pink[2]!);
});

test('only the helices of the shown group are drawn', () => {
  const twoGroups = createDesign({
    helices: [
      { idx: 0, gridPosition: { h: 0, v: 0 }, maxOffset: 20 },
      { idx: 1, gridPosition: { h: 0, v: 1 }, maxOffset: 20 },
      { idx: 2, gridPosition: { h: 0, v: 0 }, maxOffset: 20, group: 'other' },
    ],
    groups: new Map([
      [DEFAULT_GROUP_NAME, createGroup({ grid: 'square', helicesViewOrder: [0, 1] })],
      ['other', createGroup({ grid: 'square', helicesViewOrder: [2], position: { x: 0, y: 10, z: 0 } })],
    ]),
  });
  expect(lettersOf(draw(twoGroups, []), 'idxs')).toBe('01');
  expect(lettersOf(draw(twoGroups, [], {}, 'other'), 'idxs')).toBe('2');
  expect(items(draw(twoGroups, [], {}, 'missing'), 'circles')).toEqual([]);
});

test('grid coordinates are written under each circle only when the setting is on', () => {
  expect(lettersOf(draw(design, []), 'gridPositions')).toBe('');
  expect(lettersOf(draw(design, [], { showGridCoordinatesSideView: true }), 'gridPositions')).toBe('0,00,10,2');
});

test('rotation arrows are drawn only with the slice bar, in the color of the strand there or black', () => {
  expect(items(draw(design, []), 'rotations')).toEqual([]);
  // two arrows of three lines for each helix
  const d = draw(design, [], { showSliceBar: true, sliceBarOffset: 3 });
  expect(items(d, 'rotations')).toHaveLength(3 * 6);
  const colors = colorsOf(d, 'rotations');
  // helix 0: the forward arrow is in the strand's color, the reverse one black, as are those of the empty helices
  expect(colors.slice(0, 3)).toEqual([rgb(RED_STRAND), rgb(RED_STRAND), rgb(RED_STRAND)]);
  expect(colors.slice(3)).toEqual(Array(15).fill(BLACK));
  // at 8, just past the strand's 3' end, all arrows are black
  expect(new Set(colorsOf(draw(design, [], { showSliceBar: true, sliceBarOffset: 8 }), 'rotations').map(String))).toEqual(new Set([String(BLACK)]));
});

test('inverting the y-axis turns the side view by 180 degrees, with its arrows', () => {
  const settings = { showSliceBar: true, sliceBarOffset: 3 }, d = draw(design, []), plain = draw(design, [], settings);
  const inverted = draw(design, [], { ...settings, invertY: true });
  const mirrored = (rows: readonly (readonly number[])[], n: number) => rows.map((row) => row.slice(0, n).map((v) => -v));
  for (const [i, [x, y]] of mirrored(items(d, 'circles'), 2).entries()) {
    expect(items(inverted, 'circles')[i]![0]).toBeCloseTo(x!, 6);
    expect(items(inverted, 'circles')[i]![1]).toBeCloseTo(y!, 6);
  }
  expect(items(plain, 'rotations').length).toBeGreaterThan(0);
  mirrored(items(plain, 'rotations'), 4).forEach((row, i) => row.forEach((v, j) => expect(items(inverted, 'rotations')[i]![j]).toBeCloseTo(v, 4)));
});

test('with an inverted y-axis, the pencil finds the place under the pointer on every grid', () => {
  for (const grid of ['square', 'hex', 'honeycomb'] as const) {
    for (let h = -3; h <= 3; h++) {
      for (let v = -3; v <= 3; v++) {
        const one = createDesign({ grid, helices: [{ idx: 0, gridPosition: { h, v }, maxOffset: 20 }] });
        const { cx, cy } = sideCircles(one, DEFAULT_GROUP_NAME, true)[0]!;
        expect(sideCircleAt(one, DEFAULT_GROUP_NAME, [cx, cy], 0, true)?.helix.idx).toBe(0);
        // the same place in a design whose helix is far away
        const far = createDesign({ grid, helices: [{ idx: 0, gridPosition: { h: 40, v: 40 }, maxOffset: 20 }] });
        const spot = newHelixSpot(far, DEFAULT_GROUP_NAME, [cx + 3, cy - 4], true);
        expect(spot?.gridPosition, `${grid} ${h},${v}`).toEqual({ h, v });
        expect([spot!.cx, spot!.cy].map((n) => +n.toFixed(6) + 0)).toEqual([cx, cy].map((n) => +n.toFixed(6) + 0));
      }
    }
  }
  const free = createDesign({ grid: 'none', helices: [{ idx: 0, position: { x: 50, y: 50, z: 0 }, maxOffset: 20 }] });
  const spot = newHelixSpot(free, DEFAULT_GROUP_NAME, [30.12, 60.24], true)!;
  expect(spot).toMatchObject({ cx: 30.12, cy: 60.24 });
  expect([spot.position!.x, spot.position!.y].map((n) => +n.toFixed(6))).toEqual([-1, -2]);
});
