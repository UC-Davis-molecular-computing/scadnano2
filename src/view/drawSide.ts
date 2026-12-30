// The side view: a circle for each helix of the shown group, at its place across the helices, as in the Dart version.

import { geometryOfGroup, NM_TO_SVG, sizesOf, sliceBarOffset } from '../geometry/layout.ts';
import { rotationForward } from '../reducers/rolls.ts';
import type { Design, GridPosition, Position3D } from '../state/design.ts';
import { domainsByHelix, helixIdxsByGroup, helixPosition, nearestGridPosition } from '../state/queries.ts';
import type { Drawing } from './canvas.svelte.ts';
import type { RGB } from './gpu.ts';
import type { ViewSettings } from './settings.svelte.ts';
import { BLACK, GOLDENROD, HOT_PINK, rgb, type SideLayer } from './style.ts';
import { text } from './text.ts';

/** The circles of the helices of a group in the side view, which is turned by 180 degrees with `invertY`. */
export function sideCircles(design: Design, groupName: string, invertY = false) {
  const group = design.groups.get(groupName);
  if (!group) return [];
  const geometry = geometryOfGroup(design, group), { helixRadius: r } = sizesOf(geometry), scale = invertY ? -NM_TO_SVG : NM_TO_SVG;
  return (helixIdxsByGroup(design).get(groupName) ?? []).map((idx) => {
    const helix = design.helices.get(idx)!, position = helixPosition(helix, group.grid, geometry);
    return { helix, position, cx: position.x * scale, cy: position.y * scale, r };
  });
}

export function drawSide(d: Drawing<SideLayer>, design: Design, groupName: string, selected: ReadonlySet<number>, settings: ViewSettings) {
  const group = design.groups.get(groupName);
  if (!group) return;
  const geometry = geometryOfGroup(design, group);
  const offset = settings.showSliceBar ? sliceBarOffset(design, groupName, settings.sliceBarOffset) : undefined;
  for (const { helix, position, cx, cy, r } of sideCircles(design, groupName, settings.invertY)) {
    const idx = helix.idx;
    if (selected.has(idx)) {
      // pink with a red outline of 1 unit, half outside the circle
      d.items('rims').push(cx, cy, 2 * r + 1, 2 * r + 1, 0, r + 0.5);
      d.add('circles', HOT_PINK, (out) => out.push(cx, cy, 2 * r - 1, 2 * r - 1, 0, r - 0.5));
    } else {
      d.add('circles', GOLDENROD, (out) => out.push(cx, cy, 2 * r, 2 * r, 0, r));
    }
    text(d.items('idxs'), String(idx), cx, cy, { font: 'helvetica', size: 32 * 4 / 3, baseline: 'central' });
    if (settings.showGridCoordinatesSideView) {
      const label = helix.gridPosition && group.grid !== 'none'
        ? `${helix.gridPosition.h},${helix.gridPosition.v}` : `${position.x.toFixed(1)},${position.y.toFixed(1)}`;
      text(d.items('gridPositions'), label, cx, cy + r / 2, { font: 'sans', size: 10, baseline: 'text-before-edge' });
    }
    if (offset === undefined || offset < helix.minOffset || offset >= helix.maxOffset) continue;
    // The backbone angles at the slice bar, as arrows in the colors of the strands there, or black if there are none.
    let forwardColor = BLACK, reverseColor = BLACK;
    for (const { domain, strand } of domainsByHelix(design).get(idx) ?? []) {
      if (domain.start <= offset && offset < domain.end) {
        if (domain.forward) forwardColor = rgb(domain.color ?? strand.color);
        else reverseColor = rgb(domain.color ?? strand.color);
      }
    }
    const forward = rotationForward(design, helix, offset);
    const turn = settings.invertY ? 180 : 0;
    arrow(d, cx, cy, 0.93 * r, forward + turn, forwardColor);
    arrow(d, cx, cy, 0.93 * r, forward + turn + geometry.minorGrooveAngle, reverseColor);
  }
}

/** An arrow of length `length` from (cx, cy), pointing up turned clockwise by `degrees`. */
function arrow(d: Drawing<SideLayer>, cx: number, cy: number, length: number, degrees: number, color: RGB) {
  const a = degrees * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const at = (x: number, y: number) => [cx + x * cos - y * sin, cy + x * sin + y * cos];
  const tip = at(0, -length);
  d.add('rotations', color, (out) => out.push(cx, cy, ...tip, ...at(length / 6, -0.75 * length), ...tip, ...at(-length / 6, -0.75 * length), ...tip));
}

/** The circle of a helix under a point of the side view, within `slop`; the top one if they overlap. */
export function sideCircleAt(design: Design, groupName: string, [x, y]: readonly [number, number], slop: number, invertY = false) {
  return sideCircles(design, groupName, invertY).findLast(({ cx, cy, r }) => Math.hypot(x - cx, y - cy) <= r + slop);
}

/**
 * The grid position of a group whose place is nearest to a point of the side view, and that place; undefined in a group
 * without a grid. Unlike the Dart version, which rounds to a neighbor for some points of a honeycomb cell, it is always
 * the nearest.
 */
function nearestCell(design: Design, groupName: string, p: readonly [number, number], invertY: boolean) {
  const group = design.groups.get(groupName);
  if (!group || group.grid === 'none') return undefined;
  const geometry = geometryOfGroup(design, group), scale = invertY ? -NM_TO_SVG : NM_TO_SVG;
  const [x, y] = [p[0] / scale, p[1] / scale];
  // the nearest of the grid position that nearestGridPosition gives and its neighbors
  const guess = nearestGridPosition({ x, y, z: 0 }, group.grid, geometry);
  let best: { gridPosition: GridPosition; cx: number; cy: number; distance: number } | undefined;
  for (let dh = -1; dh <= 1; dh++) {
    for (let dv = -1; dv <= 1; dv++) {
      const gridPosition = { h: guess.h + dh, v: guess.v + dv };
      const at = helixPosition({ gridPosition, minOffset: 0 }, group.grid, geometry);
      const distance = Math.hypot(at.x - x, at.y - y);
      if (!best || distance < best.distance) best = { gridPosition, cx: at.x * scale, cy: at.y * scale, distance };
    }
  }
  return best!;
}

/**
 * The helix that the pencil shows as removable: the one whose circle is under the point, or in a group with a grid, the
 * one at the grid position nearest to the point, as in the Dart version. A click removes it only on its circle.
 */
export function helixUnderPencil(design: Design, groupName: string, p: readonly [number, number], invertY = false) {
  const circle = sideCircleAt(design, groupName, p, 0, invertY);
  if (circle) return circle;
  const cell = nearestCell(design, groupName, p, invertY)?.gridPosition;
  return cell && sideCircles(design, groupName, invertY).find(({ helix }) => helix.gridPosition?.h === cell.h && helix.gridPosition.v === cell.v);
}

/**
 * Where the pencil would add a helix to a group, for a point of the side view: in a group with a grid, the grid position
 * nearest to the point; without one, at the point. Undefined where a click would remove a helix.
 */
export function newHelixSpot(design: Design, groupName: string, p: readonly [number, number], invertY = false):
  { readonly cx: number; readonly cy: number; readonly r: number; readonly gridPosition?: GridPosition; readonly position?: Position3D } | undefined {
  const group = design.groups.get(groupName);
  if (!group || helixUnderPencil(design, groupName, p, invertY)) return undefined;
  const { helixRadius: r } = sizesOf(geometryOfGroup(design, group));
  const cell = nearestCell(design, groupName, p, invertY);
  const scale = invertY ? -NM_TO_SVG : NM_TO_SVG;
  if (!cell) return { cx: p[0], cy: p[1], r, position: { x: p[0] / scale, y: p[1] / scale, z: 0 } };
  return { cx: cell.cx, cy: cell.cy, r, gridPosition: cell.gridPosition };
}

/**
 * What the pencil shows at a point of the side view: over a helix, that a click would remove it (light gray, as in the
 * Dart version); elsewhere, where a click would add one (pale goldenrod).
 */
export function drawSidePencil(
  d: Drawing<SideLayer>, design: Design, groupName: string, p: readonly [number, number], invertY = false,
) {
  const over = helixUnderPencil(design, groupName, p, invertY);
  if (over) {
    d.items('removable').push(over.cx, over.cy, 2 * over.r, 2 * over.r, 0, over.r);
    return;
  }
  const spot = newHelixSpot(design, groupName, p, invertY);
  if (!spot) return;
  const { cx, cy, r } = spot;
  d.items('newHelixRim').push(cx, cy, 2 * r + 1, 2 * r + 1, 0, r + 0.5);
  d.items('newHelix').push(cx, cy, 2 * r - 1, 2 * r - 1, 0, r - 0.5);
}
