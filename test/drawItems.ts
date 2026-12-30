// Helpers for the drawing tests: reading back the items, colors and letters that the draw functions append to a Drawing.

import { expect } from 'vitest';
import type { Point } from '../src/geometry/layout.ts';
import type { Drawing } from '../src/view/canvas.svelte.ts';
import { ITEM_SIZE, type RGB, type Style } from '../src/view/gpu.ts';

/** The items of a layer, each as its numbers. */
export function itemsOf<L extends string>(d: Drawing<L>, styles: Record<L, Style>, layer: L): number[][] {
  const items = d.layers.get(layer)?.items ?? [], size = ITEM_SIZE[styles[layer].kind], result: number[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

/** The color of each item of a layer without one color. */
export function colorsOf<L extends string>(d: Drawing<L>, layer: L): RGB[] {
  const colors = d.layers.get(layer)?.colors ?? [], result: RGB[] = [];
  for (let i = 0; i < colors.length; i += 4) result.push([colors[i]!, colors[i + 1]!, colors[i + 2]!]);
  return result;
}

/** The letters of a glyph layer, in the order they were drawn. Spaces are not drawn. */
export function lettersOf<L extends string>(d: Drawing<L>, layer: L): string {
  const items = d.layers.get(layer)?.items ?? [];
  let s = '';
  for (let i = 0; i < items.length; i += 6) s += String.fromCharCode(items[i + 4]!);
  return s;
}

/** The point at index `k` of an item whose numbers are points (lines, curves, triangles). */
export const pointOf = (item: readonly number[], k: number): Point => [item[2 * k]!, item[2 * k + 1]!];

/** Expects two points to be the same, up to rounding. */
export function expectNear(a: Point, b: Point) {
  expect(a[0]).toBeCloseTo(b[0], 6);
  expect(a[1]).toBeCloseTo(b[1], 6);
}
