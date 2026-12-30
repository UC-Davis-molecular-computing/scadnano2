import {
  DEFAULT_MAX_OFFSET, IllegalDesignError,
  type Design, type GridPosition, type Helix, type Position3D, type Strand,
} from '../state/design.ts';
import { domainsByHelix } from '../state/queries.ts';
import { removeDomains } from './removeDomains.ts';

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

export function removeHelix(design: Design, idx: number): Design {
  const helix = design.helices.get(idx);
  if (!helix) return design;
  const toRemove = new Map<Strand, Set<number>>();
  for (const { strand, substrandIdx } of domainsByHelix(design).get(idx)!) {
    if (!toRemove.has(strand)) toRemove.set(strand, new Set());
    toRemove.get(strand)!.add(substrandIdx);
  }
  const helices = new Map(design.helices);
  helices.delete(idx);
  const group = design.groups.get(helix.group)!;
  const helicesViewOrder = group.helicesViewOrder.filter((other) => other !== idx);
  return {
    ...design,
    helices,
    groups: new Map(design.groups).set(helix.group, { ...group, helicesViewOrder }),
    strands: removeDomains(design.strands, toRemove),
  };
}
