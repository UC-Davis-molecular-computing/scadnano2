// Bézier curves: as control points for the GPU, which evaluates them, and as points along them, for text on a path.

import type { Point } from './layout.ts';

/** A cubic Bézier curve: start, two control points, end. */
export type Cubic = readonly [Point, Point, Point, Point];

/** The same curve as a quadratic one with this control point. */
export const fromQuadratic = (p0: Point, [cx, cy]: Point, p2: Point): Cubic => [
  p0, [p0[0] + 2 / 3 * (cx - p0[0]), p0[1] + 2 / 3 * (cy - p0[1])], [p2[0] + 2 / 3 * (cx - p2[0]), p2[1] + 2 / 3 * (cy - p2[1])], p2,
];

/** A curve item for the GPU: the 8 coordinates of its control points. */
export function pushCubic(out: number[], [p0, p1, p2, p3]: Cubic) {
  out.push(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
}

/** Appends `points` evenly spaced (in t) points of a curve, as x, y, x, y, ... */
export function sample(out: number[], [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Cubic, points: number) {
  for (let k = 0; k < points; k++) {
    const t = k / (points - 1), u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push(a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3);
  }
}

/** Points along curves joined end to end, without repeating the shared points. */
export function samplePath(curves: readonly Cubic[], pointsEach = 33): number[] {
  const out: number[] = [];
  curves.forEach((curve, i) => {
    const part: number[] = [];
    sample(part, curve, pointsEach);
    out.push(...(i === 0 ? part : part.slice(2)));
  });
  return out;
}

/** A path made of straight pieces between points (x, y, x, y, ...), measured along its length. */
export class Polyline {
  readonly points: readonly number[];
  /** Distance from the start to each point. */
  private readonly at: number[] = [0];
  constructor(points: readonly number[]) {
    this.points = points;
    for (let i = 2; i < points.length; i += 2) {
      this.at.push(this.at.at(-1)! + Math.hypot(points[i]! - points[i - 2]!, points[i + 1]! - points[i - 1]!));
    }
  }
  get length(): number { return this.at.at(-1)!; }
  /** The point at distance `s` from the start, and the direction of the path there in radians. */
  pointAt(s: number): { readonly x: number; readonly y: number; readonly angle: number } {
    let i = 1;
    while (i < this.at.length - 1 && this.at[i]! < s) i++;
    const p = this.points, s0 = this.at[i - 1]!, s1 = this.at[i]!;
    const x0 = p[2 * i - 2]!, y0 = p[2 * i - 1]!, x1 = p[2 * i]!, y1 = p[2 * i + 1]!;
    const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, angle: Math.atan2(y1 - y0, x1 - x0) };
  }
}
