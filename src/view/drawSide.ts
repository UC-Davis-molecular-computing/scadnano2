// The side view: a circle for each helix of the shown group, at its place across the helices, as in the Dart version.

import { geometryOfGroup, NM_TO_SVG, sizesOf } from '../geometry/layout.ts';
import type { Design } from '../state/design.ts';
import { helixIdxsByGroup, helixPosition } from '../state/queries.ts';
import type { Drawing } from './canvas.svelte.ts';
import type { SideLayer } from './style.ts';
import { text } from './text.ts';

export function drawSide(d: Drawing<SideLayer>, design: Design, groupName: string) {
  const group = design.groups.get(groupName);
  if (!group) return;
  const geometry = geometryOfGroup(design, group), { helixRadius } = sizesOf(geometry);
  for (const idx of helixIdxsByGroup(design).get(groupName) ?? []) {
    const helix = design.helices.get(idx)!, { x, y } = helixPosition(helix, group.grid, geometry);
    const cx = x * NM_TO_SVG, cy = y * NM_TO_SVG;
    d.items('circles').push(cx, cy, 2 * helixRadius, 2 * helixRadius, 0, helixRadius);
    text(d.items('idxs'), String(idx), cx, cy, { font: 'helvetica', size: 32 * 4 / 3, baseline: 'central' });
  }
}
