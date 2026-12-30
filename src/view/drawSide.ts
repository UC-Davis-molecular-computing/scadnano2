// The side view: a circle for each helix of the shown group, at its place across the helices, as in the Dart version.

import { geometryOfGroup, NM_TO_SVG, sizesOf, sliceBarOffset } from '../geometry/layout.ts';
import { rotationForward } from '../reducers/rolls.ts';
import type { Design } from '../state/design.ts';
import { domainsByHelix, helixIdxsByGroup, helixPosition } from '../state/queries.ts';
import type { Drawing } from './canvas.svelte.ts';
import type { RGB } from './gpu.ts';
import type { ViewSettings } from './settings.svelte.ts';
import { BLACK, GOLDENROD, HOT_PINK, rgb, type SideLayer } from './style.ts';
import { text } from './text.ts';

/** The circles of the helices of a group in the side view. */
export function sideCircles(design: Design, groupName: string) {
  const group = design.groups.get(groupName);
  if (!group) return [];
  const geometry = geometryOfGroup(design, group), { helixRadius: r } = sizesOf(geometry);
  return (helixIdxsByGroup(design).get(groupName) ?? []).map((idx) => {
    const helix = design.helices.get(idx)!, position = helixPosition(helix, group.grid, geometry);
    return { helix, position, cx: position.x * NM_TO_SVG, cy: position.y * NM_TO_SVG, r };
  });
}

export function drawSide(d: Drawing<SideLayer>, design: Design, groupName: string, selected: ReadonlySet<number>, settings: ViewSettings) {
  const group = design.groups.get(groupName);
  if (!group) return;
  const geometry = geometryOfGroup(design, group);
  const offset = settings.showSliceBar ? sliceBarOffset(design, groupName, settings.sliceBarOffset) : undefined;
  for (const { helix, position, cx, cy, r } of sideCircles(design, groupName)) {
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
    arrow(d, cx, cy, 0.93 * r, forward, forwardColor);
    arrow(d, cx, cy, 0.93 * r, forward + geometry.minorGrooveAngle, reverseColor);
  }
}

/** An arrow of length `length` from (cx, cy), pointing up turned clockwise by `degrees`. */
function arrow(d: Drawing<SideLayer>, cx: number, cy: number, length: number, degrees: number, color: RGB) {
  const a = degrees * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const at = (x: number, y: number) => [cx + x * cos - y * sin, cy + x * sin + y * cos];
  const tip = at(0, -length);
  d.add('rotations', color, (out) => out.push(cx, cy, ...tip, ...at(length / 6, -0.75 * length), ...tip, ...at(-length / 6, -0.75 * length), ...tip));
}
