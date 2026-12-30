// Polygons drawn by hand: whether segments meet, which corners can be added, and what is inside.

import { describe, expect, test } from 'vitest';
import type { Point } from '../src/geometry/layout.ts';
import { canAddCorner, polygonContains, polygonContainsLine, polygonMeetsLine, segmentsMeet } from '../src/geometry/polygon.ts';

/** Checks every way to give the same two segments: either one first, each from either end. */
function expectMeet(a: Point, b: Point, c: Point, d: Point, meet: boolean): void {
  for (const [p, q] of [[a, b], [b, a]] as const) {
    for (const [r, s] of [[c, d], [d, c]] as const) {
      expect(segmentsMeet(p, q, r, s), `${p} to ${q} and ${r} to ${s}`).toBe(meet);
      expect(segmentsMeet(r, s, p, q), `${r} to ${s} and ${p} to ${q}`).toBe(meet);
    }
  }
}

describe('segmentsMeet', () => {
  test.each<[string, Point, Point, Point, Point, boolean]>([
    ['they cross', [0, 0], [4, 4], [0, 4], [4, 0], true],
    ['their lines cross, but beyond the end of one', [0, 0], [4, 0], [2, 1], [2, 5], false],
    ['their lines cross, but beyond the ends of both', [0, 0], [1, 1], [5, 0], [4, 1], false],
    ['they share an end', [0, 0], [4, 0], [4, 0], [6, 3], true],
    ['an end of one is on the other', [0, 0], [4, 0], [2, 0], [2, 3], true],
    ['they are parallel', [0, 0], [4, 0], [0, 1], [4, 1], false],
    ['on one line, overlapping', [0, 0], [4, 0], [2, 0], [6, 0], true],
    ['on one line, one within the other', [0, 0], [6, 0], [2, 0], [4, 0], true],
    ['on one line, sharing only an end', [0, 0], [2, 0], [2, 0], [4, 0], true],
    ['on one line, apart', [0, 0], [2, 0], [3, 0], [5, 0], false],
    ['on one upright line, overlapping', [1, 0], [1, 4], [1, 3], [1, 7], true],
    ['on one upright line, apart', [1, 0], [1, 2], [1, 3], [1, 7], false],
    ['on one sloping line, overlapping', [0, 0], [4, 2], [2, 1], [6, 3], true],
    ['on one sloping line, apart', [0, 0], [2, 1], [4, 2], [6, 3], false],
    ['one end is on the line of the other, beyond it', [0, 0], [2, 0], [4, 0], [4, 3], false],
    ['the same segment', [0, 0], [4, 1], [0, 0], [4, 1], true],
    ['one is a single point on the other', [0, 0], [4, 2], [2, 1], [2, 1], true],
    ['one is a single point beside the other', [0, 0], [4, 2], [2, 2], [2, 2], false],
    ['one is a single point on the line of the other, beyond it', [0, 0], [4, 2], [6, 3], [6, 3], false],
    ['both are the same point', [1, 1], [1, 1], [1, 1], [1, 1], true],
    ['both are points, apart', [1, 1], [1, 1], [2, 2], [2, 2], false],
  ])('%s', (_, a, b, c, d, meet) => expectMeet(a, b, c, d, meet));
});

/** A square with a notch from the top, down to (5, 4). */
const notched: Point[] = [[0, 0], [4, 0], [5, 4], [6, 0], [10, 0], [10, 10], [0, 10]];

describe('canAddCorner', () => {
  test('any first corner, and any second one but the first again', () => {
    expect(canAddCorner([], [3, 3])).toBe(true);
    expect(canAddCorner([[3, 3]], [4, 3])).toBe(true);
    expect(canAddCorner([[3, 3]], [3, 4])).toBe(true);
    expect(canAddCorner([[3, 3]], [3, 3])).toBe(false);
  });

  test('the third corner is not on the line of the first two', () => {
    const two: Point[] = [[0, 0], [4, 0]];
    for (const x of [-2, 0, 2, 4, 6]) expect(canAddCorner(two, [x, 0]), `x = ${x}`).toBe(false);
    expect(canAddCorner(two, [2, 3])).toBe(true);
    expect(canAddCorner(two, [2, -3])).toBe(true);
  });

  const three: Point[] = [[0, 0], [10, 0], [10, 10]];
  test.each<[string, Point, boolean]>([
    ['outside, making a square', [0, 10], true],
    ['inside, making it concave', [7, 3], true],
    ['where the edge from the last corner crosses the first edge', [5, -5], false],
    ['where the edge to the first corner crosses the second edge', [15, 5], false],
    ['on the first edge', [5, 0], false],
    ['on the second edge, going back', [10, 5], false],
    ['straight on from the last edge', [10, 15], true],
    ['on the edge that closes the polygon', [5, 5], true],
    ['on the line of that edge, beyond the first corner', [-5, -5], false],
    ['on the line of that edge, beyond the last corner', [15, 15], false],
    ['on the line of the first edge, before the first corner', [-5, 0], true],
    ['on the line of the first edge, after the second corner', [15, 0], false],
    ['on the first corner', [0, 0], false],
    ['on the second corner', [10, 0], false],
    ['on the last corner', [10, 10], false],
  ])('a fourth corner %s', (_, p, allowed) => expect(canAddCorner(three, p)).toBe(allowed));

  test('does not change the corners', () => {
    const corners = structuredClone(three);
    canAddCorner(corners, [0, 10]);
    expect(corners).toEqual(three);
  });

  /** Whether segments with whole coordinates have a common point, worked out from where along each they cross. */
  function common([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point, [dx, dy]: Point): boolean {
    const ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy, wx = cx - ax, wy = cy - ay;
    const det = ux * vy - uy * vx;
    if (det !== 0) {
      const s = (wx * vy - wy * vx) * Math.sign(det), t = (wx * uy - wy * ux) * Math.sign(det), size = Math.abs(det);
      return 0 <= s && s <= size && 0 <= t && t <= size;
    }
    if (wx * uy !== wy * ux) return false;
    // on one line: compare how far along it they are
    const along = (x: number, y: number) => (x - ax) * ux + (y - ay) * uy, length = along(bx, by);
    const c = along(cx, cy), d = along(dx, dy);
    return Math.max(c, d) >= 0 && Math.min(c, d) <= length;
  }

  /** Whether the edges of a polygon with at least 3 corners meet only at the corner between two neighbors. */
  function isSimple(corners: readonly Point[]): boolean {
    const n = corners.length, corner = (k: number) => corners[k % n]!;
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      if ((a[0] === b[0] && a[1] === b[1])) return false;
      // neighbors on one line have to go the same way
      const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
      if (ux * vy === uy * vx && ux * vx + uy * vy <= 0) return false;
      for (let j = i + 2; j < n; j++) if ((j + 1) % n !== i && common(a, b, corner(j), corner(j + 1))) return false;
    }
    return true;
  }

  test('random corners: one is allowed exactly if the polygon with it does not cross or touch itself', () => {
    let seed = 12345;
    const random = (below: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return Math.floor(seed / 2 ** 32 * below);
    };
    let largest = 0, refused = 0;
    for (let round = 0; round < 400; round++) {
      // on a small grid, so that corners often repeat and are often on the lines of edges
      const size = 4 + random(10);
      let corners: Point[] = [];
      for (let tries = 0; tries < 40; tries++) {
        const p: Point = [random(size), random(size)], allowed = canAddCorner(corners, p), longer = [...corners, p];
        if (longer.length >= 3 && allowed !== isSimple(longer)) {
          expect.fail(`${JSON.stringify(corners)} and ${JSON.stringify(p)}: canAddCorner says ${allowed}`);
        }
        if (allowed) corners = longer;
        else refused++;
      }
      largest = Math.max(largest, corners.length);
    }
    // the check was of more than triangles
    expect(largest).toBeGreaterThan(8);
    expect(refused).toBeGreaterThan(1000);
  });
});

/** The same polygon starting from each of its corners, both ways around. */
const orders = (corners: readonly Point[]): Point[][] => corners.flatMap((_, k) => {
  const turned = [...corners.slice(k), ...corners.slice(0, k)];
  return [turned, turned.toReversed()];
});

describe('polygonContains', () => {
  test('a concave polygon does not contain what is in its notch', () => {
    for (const corners of orders(notched)) {
      for (const p of [[2, 1], [8, 1], [5, 5], [1, 9]] as Point[]) expect(polygonContains(corners, p), `${p}`).toBe(true);
      for (const p of [[5, 1], [5, 3], [5, -1], [-1, 5], [11, 5], [5, 11]] as Point[]) expect(polygonContains(corners, p), `${p}`).toBe(false);
    }
  });

  test('points level with corners', () => {
    // corners at the left, right, top and bottom, all level with the middle or straight above or below it
    const diamond: Point[] = [[0, 5], [5, 0], [10, 5], [5, 10]];
    for (const corners of orders(diamond)) {
      expect(polygonContains(corners, [5, 5])).toBe(true);
      for (const p of [[-1, 5], [11, 5], [-1, 0], [11, 0], [-1, 10], [11, 10]] as Point[]) expect(polygonContains(corners, p), `${p}`).toBe(false);
    }
    for (const corners of orders(notched)) {
      // level with the tip of the notch
      for (const x of [1, 4, 6, 9]) expect(polygonContains(corners, [x, 4]), `x = ${x}`).toBe(true);
      for (const x of [-1, 11]) expect(polygonContains(corners, [x, 4]), `x = ${x}`).toBe(false);
      // level with the edges along the top and the bottom
      for (const x of [-1, 5, 11]) expect(polygonContains(corners, [x, 0]), `x = ${x}`).toBe(false);
      for (const x of [-1, 11]) expect(polygonContains(corners, [x, 10]), `x = ${x}`).toBe(false);
    }
  });

  test('polygons without area contain nothing', () => {
    expect(polygonContains([], [0, 0])).toBe(false);
    expect(polygonContains([[1, 1]], [0, 1])).toBe(false);
    expect(polygonContains([[0, 0], [4, 4]], [1, 2])).toBe(false);
  });
});

describe('lines and polygons', () => {
  test.each<[string, Point[], boolean, boolean]>([
    // line, contained, met
    ['inside', [[1, 6], [9, 6], [9, 9]], true, true],
    ['inside, around the notch', [[2, 1], [2, 6], [8, 6], [8, 1]], true, true],
    ['with both ends inside, across the notch', [[2, 1], [8, 1]], false, true],
    ['with only its middle point in the notch', [[2, 6], [5, 2], [8, 6]], false, true],
    ['in the notch', [[5, 1], [5, 3]], false, false],
    ['through the whole polygon, with no point inside', [[-1, 7], [11, 7]], false, true],
    ['from inside to outside', [[5, 7], [5, 12]], false, true],
    ['outside', [[-3, -3], [-3, 12]], false, false],
    ['on an edge', [[0, 2], [0, 8]], false, true],
    ['touching a corner from outside', [[-2, 2], [2, -2]], false, true],
    ['touching the tip of the notch from inside', [[3, 4], [7, 4]], false, true],
    ['ending on an edge from inside', [[5, 7], [5, 10]], false, true],
    ['ending on an edge from outside', [[5, 13], [5, 10]], false, true],
    ['a single point inside', [[5, 7]], true, true],
    ['a single point outside', [[5, 1]], false, false],
  ])('a line %s', (_, line, contained, met) => {
    for (const corners of orders(notched)) {
      for (const points of [line, line.toReversed()]) {
        expect(polygonContainsLine(corners, points)).toBe(contained);
        expect(polygonMeetsLine(corners, points)).toBe(met);
      }
    }
  });

  test('a line is not closed: only a polygon that meets one of its segments meets it', () => {
    // a small polygon between the ends of the line
    const small: Point[] = [[4, 4], [6, 4], [5, 6]];
    expect(polygonMeetsLine(small, [[0, 5], [0, 0], [10, 0], [10, 5]])).toBe(false);
    expect(polygonMeetsLine(small, [[0, 5], [0, 0], [10, 0], [10, 5], [0, 5]])).toBe(true);
  });
});
