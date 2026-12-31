import { expect, test } from 'vitest';
import { baseCenter, placeHelices, Placement } from '../src/geometry/layout.ts';
import { createDesign, createGroup } from '../src/state/createDesign.ts';
import type { Domain, Helix } from '../src/state/design.ts';
import { majorTicks, offsetOfDnaIndex } from '../src/state/queries.ts';

const helix = (fields: Partial<Helix>): Helix => ({
  idx: 0, group: 'default_group', gridPosition: { h: 0, v: 0 }, roll: 0, minOffset: 0, maxOffset: 20,
  majorTickStart: 0, majorTickPeriodicDistances: [], unknownFields: {}, ...fields,
});

test('major ticks use the grid default for one distance that is not positive, as the Dart version does', () => {
  expect(majorTicks(helix({ majorTickPeriodicDistances: [0] }), 'square')).toEqual([0, 8, 16]);
  expect(majorTicks(helix({ majorTickPeriodicDistances: [-3] }), 'hex')).toEqual([0, 7, 14]);
  expect(majorTicks(helix({ majorTickPeriodicDistances: [5] }), 'square')).toEqual([0, 5, 10, 15, 20]);
  expect(majorTicks(helix({ majorTickPeriodicDistances: [2, 3] }), 'square')).toEqual([0, 2, 5, 7, 10, 12, 15, 17, 20]);
  expect(majorTicks(helix({ majorTickPeriodicDistances: [2, 0] }), 'square')).toEqual([]);
  expect(majorTicks(helix({ majorTicks: [9, 3] }), 'square')).toEqual([3, 9]);
});

const domain = (fields: Partial<Domain>): Domain => ({
  type: 'domain', helix: 0, forward: true, start: 0, end: 10, deletions: [], insertions: [], unknownFields: {}, ...fields,
});

test('offsetOfDnaIndex counts the letters of an insertion toward the next offset, as the Dart version does', () => {
  const forward = domain({ insertions: [{ offset: 3, length: 2 }], deletions: [6] });
  // Worked through by hand from the Dart loop: indexes 4 and 5 (the inserted letters) and 6 all give offset 4, and the
  // deleted offset 6 is skipped.
  expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((idx) => offsetOfDnaIndex(forward, idx))).toEqual([0, 1, 2, 3, 4, 4, 4, 5, 6, 8]);
  const reverse = domain({ forward: false, insertions: [{ offset: 7, length: 1 }] });
  expect([0, 1, 2, 3, 4].map((idx) => offsetOfDnaIndex(reverse, idx))).toEqual([9, 8, 7, 6, 6]);
  // there is no next offset at the 3' end
  const atEnd = domain({ forward: false, insertions: [{ offset: 0, length: 2 }] });
  expect([8, 9, 10, 11].map((idx) => offsetOfDnaIndex(atEnd, idx))).toEqual([1, 0, 0, 0]);
});

test('helices are placed below each other in view order, closing the gaps of helices not shown', () => {
  const design = createDesign({
    groups: new Map([['default_group', createGroup({ grid: 'square', helicesViewOrder: [2, 0, 1] })]]),
    helices: [0, 1, 2].map((idx) => ({ idx, gridPosition: { h: 0, v: idx } })),
  });
  const ys = (shown?: ReadonlySet<number>) => Object.fromEntries([...placeHelices(design, shown)].map(([idx, p]) => [idx, +p.y.toFixed(2)]));
  // the first in view order is at its own y; the next ones follow at their distance from the one before
  expect(ys()).toEqual({ 2: 180.72, 0: 361.44, 1: 451.8 });
  expect(ys(new Set([2, 1]))).toEqual({ 2: 180.72, 1: 271.08 });
  expect(ys(new Set())).toEqual({});
});

test('a group is turned by its pitch about its origin and moved by its position', () => {
  const placement = new Placement({ position: { x: 5, y: 1, z: 2 }, pitch: 90 });
  const [x, y] = placement.apply(10, 0);
  expect([x, y].map((n) => +n.toFixed(6))).toEqual([60.24, 40.12]);
  expect(baseCenter(0, 10, 3, false)).toEqual([35, 15]);
});

test('Placement.unapply undoes apply', () => {
  const placement = new Placement({ position: { x: 0, y: 2, z: -3 }, pitch: 37 });
  const [x, y] = placement.unapply(...placement.apply(12.5, -7));
  expect(x).toBeCloseTo(12.5, 10);
  expect(y).toBeCloseTo(-7, 10);
});

test('with an inverted y-axis, helices go up, and so do the positions and pitches of groups', () => {
  const design = createDesign({
    groups: new Map([['default_group', createGroup({ grid: 'square', helicesViewOrder: [2, 0, 1], position: { x: 0, y: 3, z: 1 }, pitch: 30 })]]),
    helices: [0, 1, 2].map((idx) => ({ idx, gridPosition: { h: 0, v: idx } })),
  });
  const down = placeHelices(design), up = placeHelices(design, undefined, true);
  for (const idx of [0, 1, 2]) {
    expect(up.get(idx)!.y).toBeCloseTo(-down.get(idx)!.y, 10);
    // the corner at offset 0 is mirrored on the page
    const [x, y] = down.get(idx)!.placement.apply(0, down.get(idx)!.y), [ux, uy] = up.get(idx)!.placement.apply(0, up.get(idx)!.y);
    expect(ux).toBeCloseTo(x, 8);
    expect(uy).toBeCloseTo(-y, 8);
  }
});
