import {
  DEFAULT_MAX_OFFSET, IllegalDesignError,
  type Design, type GridPosition, type Helix, type Position3D, type Strand,
} from '../state/design.ts';
import { domainsByHelix } from '../state/queries.ts';
import { removeSubstrands } from './removeSubstrands.ts';

/** Adds a helix at the bottom of the group, as long as the others. */
export function addHelix(
  design: Design,
  { group: groupName, ...place }: { readonly group: string } &
    ({ readonly gridPosition: GridPosition } | { readonly position: Position3D }),
): Design {
  const group = design.groups.get(groupName);
  if (!group) throw new IllegalDesignError(`There is no group "${groupName}"`);
  const gridPosition = 'gridPosition' in place ? place.gridPosition : undefined;
  const position = 'position' in place ? place.position : undefined;
  if ((group.grid === 'none') !== (position !== undefined)) {
    throw new IllegalDesignError(`A helix in group "${groupName}" needs a ${group.grid === 'none' ? 'position' : 'grid position'}`);
  }
  const helices = [...design.helices.values()];
  const occupied = gridPosition && helices.some((helix) => helix.group === groupName &&
    helix.gridPosition?.h === gridPosition.h && helix.gridPosition.v === gridPosition.v);
  if (occupied) return design;

  const idx = Math.max(-1, ...design.helices.keys()) + 1;
  const minOffset = helices.length === 0 ? 0 : Math.min(...helices.map((helix) => helix.minOffset));
  const maxOffset = helices.length === 0 ? DEFAULT_MAX_OFFSET : Math.max(...helices.map((helix) => helix.maxOffset));
  const helix: Helix = {
    idx, group: groupName, gridPosition, position, roll: 0, minOffset, maxOffset,
    majorTickStart: minOffset, majorTickPeriodicDistances: [], unknownFields: {},
  };
  return {
    ...design,
    helices: new Map(design.helices).set(idx, helix),
    groups: new Map(design.groups).set(groupName, { ...group, helicesViewOrder: [...group.helicesViewOrder, idx] }),
  };
}

/** Also deletes the domains on these helices. */
export function removeHelices(design: Design, idxs: Iterable<number>): Design {
  const removed = new Set([...idxs].filter((idx) => design.helices.has(idx)));
  if (removed.size === 0) return design;
  const toRemove = new Map<Strand, { readonly substrands: Set<number> }>();
  for (const idx of removed) {
    for (const { strand, substrandIdx } of domainsByHelix(design).get(idx)!) {
      if (!toRemove.has(strand)) toRemove.set(strand, { substrands: new Set() });
      toRemove.get(strand)!.substrands.add(substrandIdx);
    }
  }
  const groups = new Map(design.groups);
  for (const name of new Set([...removed].map((idx) => design.helices.get(idx)!.group))) {
    const group = groups.get(name)!;
    groups.set(name, { ...group, helicesViewOrder: group.helicesViewOrder.filter((idx) => !removed.has(idx)) });
  }
  return {
    ...design,
    helices: new Map([...design.helices].filter(([idx]) => !removed.has(idx))),
    groups,
    strands: removeSubstrands(design.strands, toRemove),
  };
}
