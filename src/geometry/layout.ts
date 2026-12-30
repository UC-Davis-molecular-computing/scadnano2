// Where things are in the main view, in the same units as the Dart version's SVG: about 10 per base, y pointing down.
// Plain functions of the design, without the DOM or three.js, so that picking and SVG export can use them too.

import type { Design, Geometry, Helix, HelixGroup } from '../state/design.ts';
import { helixPosition } from '../state/queries.ts';

/** SVG units per nanometer. The Dart version computes it as base width / rise, which is always this. */
export const NM_TO_SVG = 30.12;

/** Sizes in SVG units that follow from a geometry. */
export interface Sizes {
  /** Width and height of one base. */
  readonly base: number;
  /** From one helix to the next in the side view, and in the main view on a grid. */
  readonly helixDistance: number;
  readonly helixRadius: number;
}

export const sizesOf = (geometry: Geometry): Sizes => ({
  base: geometry.risePerBasePair * NM_TO_SVG,
  helixDistance: (2 * geometry.helixRadius + geometry.interHelixGap) * NM_TO_SVG,
  helixRadius: geometry.helixRadius * NM_TO_SVG,
});

export const geometryOfGroup = (design: Design, group: HelixGroup): Geometry => group.geometry ?? design.geometry;

export type Point = readonly [number, number];

/** Moves points from a group's own coordinates to the page: turned by its pitch about its origin, then moved. */
export class Placement {
  readonly cos: number;
  readonly sin: number;
  /** Radians, clockwise on screen. */
  readonly angle: number;
  readonly dx: number;
  readonly dy: number;
  constructor(group: Pick<HelixGroup, 'position' | 'pitch'>, invertY = false) {
    const up = invertY ? -1 : 1;
    this.angle = up * group.pitch * Math.PI / 180;
    this.cos = Math.cos(this.angle);
    this.sin = Math.sin(this.angle);
    // The main view shows z across, and y down, or up if inverted. The Dart version inverts y only inside each group, and
    // leaves the position and pitch of the group as they are.
    this.dx = group.position.z * NM_TO_SVG;
    this.dy = up * group.position.y * NM_TO_SVG;
  }
  apply(x: number, y: number): Point {
    return [this.dx + x * this.cos - y * this.sin, this.dy + x * this.sin + y * this.cos];
  }
  /** From the page back to the group's own coordinates. */
  unapply(x: number, y: number): Point {
    const u = x - this.dx, v = y - this.dy;
    return [u * this.cos + v * this.sin, -u * this.sin + v * this.cos];
  }
}

/** Where one helix is drawn in the main view. */
export interface HelixPlace {
  readonly helix: Helix;
  readonly group: HelixGroup;
  readonly placement: Placement;
  /** Of the helix's group, for its own size and spacing. */
  readonly sizes: Sizes;
  /** Top edge of the helix, in its group's coordinates. Its left edge is at offset 0, not at its smallest offset. */
  readonly y: number;
  /** As in the Dart version, used only for the widths between major ticks: z of its position, in SVG units. */
  readonly x: number;
}

/**
 * The places of the helices, by idx. In each group the helices are below each other in its view order: the first at the
 * y of its position, each next one lower by its distance from the one before in the side view. With `shown`, only those
 * helices are placed, and the gaps that the others leave are closed. With `invertY`, y points up, and each next one is
 * higher.
 */
export function placeHelices(design: Design, shown?: ReadonlySet<number>, invertY = false): ReadonlyMap<number, HelixPlace> {
  const places = new Map<number, HelixPlace>();
  for (const group of design.groups.values()) {
    const geometry = geometryOfGroup(design, group), sizes = sizesOf(geometry), placement = new Placement(group, invertY);
    let previous: { readonly helix: Helix; readonly y: number } | undefined;
    for (const idx of group.helicesViewOrder) {
      const helix = design.helices.get(idx);
      if (!helix || (shown && !shown.has(idx))) continue;
      const position = helixPosition(helix, group.grid, geometry);
      let y = position.y * NM_TO_SVG;
      if (previous) {
        const before = helixPosition(previous.helix, group.grid, geometry);
        y = previous.y + Math.hypot(position.x - before.x, position.y - before.y) * NM_TO_SVG;
      }
      previous = { helix, y };
      places.set(idx, { helix, group, placement, sizes, y: invertY ? -y : y, x: position.z * NM_TO_SVG });
    }
  }
  return places;
}

/**
 * Center of a base in its group's coordinates, as `svg_base_pos` in the Dart version. `base` is the base width of the
 * geometry that the Dart version uses for this part, which is not always that of the group.
 */
export const baseCenter = (y: number, base: number, offset: number, forward: boolean, rowHeight = base): Point =>
  [base / 2 + offset * base, y + rowHeight / 2 + (forward ? 0 : rowHeight)];

/**
 * Where the slice bar of a group is: at `offset`, moved into the offsets of the group's helices, or at the smallest one
 * if undefined. Undefined if the group has no helices.
 */
export function sliceBarOffset(design: Design, groupName: string, offset: number | undefined): number | undefined {
  const helices = [...design.helices.values()].filter((h) => h.group === groupName);
  if (helices.length === 0) return undefined;
  const min = Math.min(...helices.map((h) => h.minOffset)), max = Math.max(...helices.map((h) => h.maxOffset)) - 1;
  return offset === undefined ? min : Math.min(max, Math.max(offset, min));
}
