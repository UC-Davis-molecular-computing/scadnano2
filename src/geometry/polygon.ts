// Polygons drawn by hand, given by their corners in order; the last one is joined to the first.

import type { Point } from './layout.ts';

/** Positive if a → b → c turns one way, negative if the other way, 0 if they are on one line. */
const turn = (a: Point, b: Point, c: Point): number => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));

/** Whether `p`, on the line through a and b, is between them, or is one of them. */
const isBetween = (a: Point, b: Point, p: Point): boolean =>
  Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);

/** Whether the segments a-b and c-d have a point in common. */
export function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  const abc = turn(a, b, c), abd = turn(a, b, d), cda = turn(c, d, a), cdb = turn(c, d, b);
  if (abc !== abd && cda !== cdb) return true;
  return (abc === 0 && isBetween(a, b, c)) || (abd === 0 && isBetween(a, b, d))
    || (cda === 0 && isBetween(c, d, a)) || (cdb === 0 && isBetween(c, d, b));
}

/** Whether b → c goes back over a → b. Also if c is b. */
const doublesBack = (a: Point, b: Point, c: Point): boolean =>
  turn(a, b, c) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) <= 0;

/**
 * Whether a polygon that doesn't cross itself still doesn't with `p` as another corner after the last one: the new edges,
 * from the last corner to `p` and from `p` to the first one, meet the others only at those corners.
 */
export function canAddCorner(corners: readonly Point[], p: Point): boolean {
  const n = corners.length;
  if (n === 0) return true;
  const first = corners[0]!, last = corners[n - 1]!;
  if (n === 1) return p[0] !== first[0] || p[1] !== first[1];
  if (doublesBack(corners[n - 2]!, last, p) || doublesBack(corners[1]!, first, p)) return false;
  for (let k = 0; k + 1 < n; k++) {
    const a = corners[k]!, b = corners[k + 1]!;
    if (k + 2 < n && segmentsMeet(a, b, last, p)) return false;
    if (k > 0 && segmentsMeet(a, b, p, first)) return false;
  }
  return true;
}

export function polygonContains(corners: readonly Point[], [x, y]: Point): boolean {
  let inside = false;
  corners.forEach(([ax, ay], k) => {
    const [bx, by] = corners[(k + 1) % corners.length]!;
    // each edge without its lower end, so that a corner at the height of the point is counted once
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
  });
  return inside;
}

/** Whether a line through `points` crosses or touches the edge of a polygon. */
const meetsEdge = (corners: readonly Point[], points: readonly Point[]): boolean =>
  corners.some((a, k) => {
    const b = corners[(k + 1) % corners.length]!;
    return points.some((p, i) => i > 0 && segmentsMeet(a, b, points[i - 1]!, p));
  });

/** Whether a line through `points` is entirely inside a polygon. */
export const polygonContainsLine = (corners: readonly Point[], points: readonly Point[]): boolean =>
  points.every((p) => polygonContains(corners, p)) && !meetsEdge(corners, points);

/** Whether some of a line through `points` is inside a polygon or on its edge. */
export const polygonMeetsLine = (corners: readonly Point[], points: readonly Point[]): boolean =>
  points.some((p) => polygonContains(corners, p)) || meetsEdge(corners, points);
