import { ShapeUtils, Vector2 } from 'three';
import type { Point } from '../geometry/layout.ts';
import { canAddCorner } from '../geometry/polygon.ts';
import type { Drawing } from './canvas.svelte.ts';
import type { RGB } from './gpu.ts';
import { RED, type MainLayer } from './style.ts';

const GRAY: RGB = [128, 128, 128], DIM_GRAY: RGB = [105, 105, 105], DARK_RED: RGB = [139, 0, 0];

/**
 * The rope of the rope select mode, as the Dart version draws it: the polygon through its corners, and a fainter one with
 * the pointer as another corner, red if it would cross itself, where a press adds no corner.
 */
export function drawRope(d: Drawing<MainLayer>, corners: readonly Point[], pointer: Point | undefined) {
  if (corners.length === 0) return;
  polygon(d, corners, 'rope', GRAY, DIM_GRAY);
  // right after a press the pointer is at the last corner, where there is nothing more to show
  const last = corners.at(-1)!;
  if (!pointer || (pointer[0] === last[0] && pointer[1] === last[1])) return;
  const allowed = canAddCorner(corners, pointer);
  polygon(d, [...corners, pointer], 'nextRope', allowed ? GRAY : RED, allowed ? DIM_GRAY : DARK_RED);
}

function polygon(d: Drawing<MainLayer>, corners: readonly Point[], fill: MainLayer, color: RGB, edge: RGB) {
  const points = corners.map(([x, y]) => new Vector2(x, y));
  d.add(fill, color, (out) => {
    for (const [a, b, c] of ShapeUtils.triangulateShape([...points], []) as [number, number, number][]) {
      out.push(...corners[a]!, ...corners[b]!, ...corners[c]!);
    }
  });
  d.add('ropeEdges', edge, (out) => corners.forEach((p, k) => out.push(...p, ...corners[(k + 1) % corners.length]!)));
}
