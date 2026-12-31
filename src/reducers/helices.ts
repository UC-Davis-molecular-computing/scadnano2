import { createGroup } from '../state/createDesign.ts';
import {
  DEFAULT_MAX_OFFSET, IllegalDesignError,
  type Design, type Geometry, type Grid, type GridPosition, type Helix, type HelixGroup, type Position3D, type Strand,
} from '../state/design.ts';
import { domainsByHelix, helixPosition, nearestGridPosition } from '../state/queries.ts';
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

/** Which helices to change: some, by idx, or all of them. */
export type Helices = readonly number[] | 'all';

const helicesOf = (design: Design, which: Helices): Helix[] =>
  which === 'all' ? [...design.helices.values()] : which.flatMap((idx) => design.helices.get(idx) ?? []);

/** The design with these helices changed; the same design if none of them changes. */
function withHelices(design: Design, changed: readonly Helix[]): Design {
  const helices = changed.filter((helix) => helix !== design.helices.get(helix.idx));
  return helices.length === 0 ? design : { ...design, helices: new Map([...design.helices, ...helices.map((h) => [h.idx, h] as const)]) };
}

/** The smallest start and largest end of the domains on a helix, if it has any. */
function domainBounds(design: Design, idx: number): { readonly min: number; readonly max: number } | undefined {
  const domains = domainsByHelix(design).get(idx) ?? [];
  if (domains.length === 0) return undefined;
  return { min: Math.min(...domains.map(({ domain }) => domain.start)), max: Math.max(...domains.map(({ domain }) => domain.end)) };
}

/** Sets the smallest offset or one more than the largest. Does nothing if a domain would not fit on one of the helices. */
export function setHelixOffsets(
  design: Design, which: Helices, { minOffset, maxOffset }: { readonly minOffset?: number; readonly maxOffset?: number },
): Design {
  const changed = helicesOf(design, which).map((helix) =>
    ({ ...helix, minOffset: minOffset ?? helix.minOffset, maxOffset: maxOffset ?? helix.maxOffset }));
  const fits = changed.every((helix) => {
    const bounds = domainBounds(design, helix.idx);
    return helix.minOffset < helix.maxOffset && (!bounds || (helix.minOffset <= bounds.min && bounds.max <= helix.maxOffset));
  });
  return fits ? withHelices(design, changed.map((h) => isSameHelix(h, design.helices.get(h.idx)!) ? design.helices.get(h.idx)! : h)) : design;
}

/**
 * Makes the helices just long enough for their domains on one side: the smallest offset becomes the smallest start of
 * a domain, or one more than the largest offset becomes the largest end. With `sameMax`, every helix gets the largest
 * end of the domains on all helices, not only on these. Helices without domains stay as they are.
 */
export function fitHelicesToDomains(design: Design, which: Helices, side: 'min' | 'max', sameMax = false): Design {
  sameMax &&= side === 'max';
  const helices = helicesOf(design, sameMax ? 'all' : which);
  const bounds = new Map(helices.map((helix) => [helix.idx, domainBounds(design, helix.idx)]));
  const allMax = Math.max(...[...bounds.values()].map((b) => b?.max ?? -Infinity));
  return withHelices(design, helices.map((helix) => {
    const own = bounds.get(helix.idx);
    if (side === 'min') return own && own.min !== helix.minOffset && own.min < helix.maxOffset ? { ...helix, minOffset: own.min } : helix;
    const max = sameMax ? allMax : own?.max;
    return max !== undefined && max > helix.minOffset && max !== -Infinity && max !== helix.maxOffset ? { ...helix, maxOffset: max } : helix;
  }));
}

export interface MajorTicksChange {
  readonly start?: number;
  /** One distance between major ticks, repeated. */
  readonly distance?: number;
  /** Distances between major ticks, repeated in turn. */
  readonly periodicDistances?: readonly number[];
  /** The exact offsets of the major ticks. */
  readonly ticks?: readonly number[];
}

/** Changes where the major ticks of the helices are. Distances replace exact ticks, and the other way round. */
export function setMajorTicks(design: Design, which: Helices, change: MajorTicksChange): Design {
  const periodic = change.distance !== undefined ? [change.distance] : change.periodicDistances;
  return withHelices(design, helicesOf(design, which).map((helix) => {
    let changed: Helix = change.start === undefined ? helix : { ...helix, majorTickStart: change.start };
    if (periodic) changed = { ...changed, majorTickPeriodicDistances: periodic, majorTicks: undefined };
    if (change.ticks) changed = { ...changed, majorTicks: change.ticks, majorTickPeriodicDistances: [] };
    return isSameHelix(changed, helix) ? helix : changed;
  }));
}

/** Degrees. */
export const setHelixRoll = (design: Design, idx: number, roll: number): Design => {
  const helix = design.helices.get(idx);
  return helix && helix.roll !== roll ? withHelices(design, [{ ...helix, roll }]) : design;
};

/**
 * Gives helices new idxs, also in their domains and in the order of their groups. A group whose helices were in order
 * of idx stays so. Does nothing if two helices would get the same idx.
 */
export function changeHelixIdxs(design: Design, replacements: ReadonlyMap<number, number>): Design {
  const changes = [...replacements].filter(([old, idx]) => design.helices.has(old) && old !== idx);
  if (changes.length === 0) return design;
  const newIdx = (idx: number): number => replacements.has(idx) && design.helices.has(idx) ? replacements.get(idx)! : idx;
  const idxs = [...design.helices.keys()].map(newIdx);
  if (new Set(idxs).size !== idxs.length) return design;

  const groups = new Map([...design.groups].map(([name, group]) => {
    const inOrder = group.helicesViewOrder.every((idx, i, order) => i === 0 || order[i - 1]! < idx);
    const order = group.helicesViewOrder.map(newIdx);
    return [name, { ...group, helicesViewOrder: inOrder ? order.sort((a, b) => a - b) : order }] as const;
  }));
  return {
    ...design,
    helices: new Map([...design.helices.values()].map((helix) => [newIdx(helix.idx), { ...helix, idx: newIdx(helix.idx) }] as const)),
    groups,
    strands: design.strands.map((strand) => strand.substrands.some((ss) => ss.type === 'domain' && newIdx(ss.helix) !== ss.helix)
      ? { ...strand, substrands: strand.substrands.map((ss) => ss.type === 'domain' ? { ...ss, helix: newIdx(ss.helix) } : ss) }
      : strand),
  };
}

/**
 * Moves a helix to a grid position, in a group with a grid, or to a position, in a group without one. Does nothing if
 * it is the wrong kind of place for the group, or another helix of the group is at that grid position.
 */
export function setHelixPosition(
  design: Design, idx: number, place: { readonly gridPosition: GridPosition } | { readonly position: Position3D },
): Design {
  const helix = design.helices.get(idx);
  if (!helix) return design;
  const { grid } = design.groups.get(helix.group)!;
  if ((grid === 'none') !== ('position' in place)) return design;
  if ('gridPosition' in place) {
    const { h, v } = place.gridPosition;
    if ([...design.helices.values()].some((other) => other.group === helix.group && other.gridPosition?.h === h && other.gridPosition.v === v)) {
      return design;
    }
    return withHelices(design, [{ ...helix, gridPosition: { h, v }, position: undefined }]);
  }
  const { x, y, z } = place.position;
  const old = helix.position;
  return old && old.x === x && old.y === y && old.z === z ? design : withHelices(design, [{ ...helix, position: { x, y, z } }]);
}

const isSameHelix = (a: Helix, b: Helix): boolean => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------------------------------------------------
// groups

/** Adds a group without helices. Does nothing if the name is taken. */
export const addGroup = (design: Design, name: string, fields: Partial<Omit<HelixGroup, 'helicesViewOrder'>>): Design =>
  design.groups.has(name) ? design : { ...design, groups: new Map(design.groups).set(name, createGroup({ ...fields, helicesViewOrder: [] })) };

/** Removes a group, with its helices and the domains on them. Does nothing if it is the only group. */
export function removeGroup(design: Design, name: string): Design {
  if (!design.groups.has(name) || design.groups.size === 1) return design;
  const withoutHelices = removeHelices(design, [...design.helices.values()].filter((h) => h.group === name).map((h) => h.idx));
  return { ...withoutHelices, groups: new Map([...withoutHelices.groups].filter(([n]) => n !== name)) };
}

export type GroupFields = Partial<Pick<HelixGroup, 'position' | 'pitch' | 'yaw' | 'roll' | 'helicesViewOrder'>>;

/**
 * Renames a group, or changes its place, angles, order of helices or geometry (`null` for the design's). Does nothing if
 * the new name is taken, or the order does not have each helix of the group once.
 */
export function changeGroup(
  design: Design, name: string, { newName = name, geometry, ...fields }: GroupFields & { readonly newName?: string; readonly geometry?: Geometry | null },
): Design {
  const group = design.groups.get(name);
  if (!group || (newName !== name && design.groups.has(newName))) return design;
  if (fields.helicesViewOrder) {
    const order = [...fields.helicesViewOrder].sort((a, b) => a - b);
    const own = [...group.helicesViewOrder].sort((a, b) => a - b);
    if (order.length !== own.length || order.some((idx, i) => idx !== own[i])) return design;
  }
  const changed: HelixGroup = { ...group, ...fields, ...(geometry !== undefined && { geometry: geometry ?? undefined }) };
  if (newName === name && JSON.stringify(changed) === JSON.stringify(group)) return design;
  return {
    ...design,
    groups: new Map([...design.groups].map(([n, g]) => n === name ? [newName, changed] : [n, g])),
    helices: newName === name ? design.helices
      : new Map([...design.helices].map(([idx, helix]) => [idx, helix.group === name ? { ...helix, group: newName } : helix])),
  };
}

/**
 * Changes the grid of a group. Helices keep their grid positions between grids; going to no grid or from no grid, each
 * gets the position of its grid position, or the grid position nearest to its position. Does nothing if two helices
 * would get the same grid position.
 */
export function setGrid(design: Design, name: string, grid: Grid): Design {
  const group = design.groups.get(name);
  if (!group || group.grid === grid || gridConflict(design, name, grid)) return design;
  return { ...withHelices(design, helicesOnGrid(design, name, grid)), groups: new Map(design.groups).set(name, { ...group, grid }) };
}

function helicesOnGrid(design: Design, name: string, grid: Grid): Helix[] {
  const group = design.groups.get(name)!, geometry = group.geometry ?? design.geometry;
  return [...design.helices.values()].filter((helix) => helix.group === name).map((helix): Helix => {
    if (grid === 'none') return helix.position ? helix : { ...helix, gridPosition: undefined, position: { ...helixPosition(helix, group.grid, geometry), z: 0 } };
    return helix.gridPosition ? helix : { ...helix, position: undefined, gridPosition: nearestGridPosition(helix.position!, grid, geometry) };
  });
}

/** Two helices of a group without a grid that would get the same grid position if it got this grid. */
export function gridConflict(design: Design, name: string, grid: Grid): { readonly helices: readonly [number, number]; readonly gridPosition: GridPosition } | undefined {
  if (grid === 'none' || design.groups.get(name)?.grid !== 'none') return undefined;
  const byPlace = new Map<string, number>();
  for (const { idx, gridPosition } of helicesOnGrid(design, name, grid)) {
    const place = `${gridPosition!.h} ${gridPosition!.v}`, other = byPlace.get(place);
    if (other !== undefined) return { helices: [other, idx], gridPosition: gridPosition! };
    byPlace.set(place, idx);
  }
  return undefined;
}

/**
 * Moves helices to another group, after the helices there, in the order they had within each group. Does nothing if one group has a grid
 * and the other does not, or a helix would be at the same grid position as another.
 */
export function moveHelicesToGroup(design: Design, idxs: readonly number[], name: string): Design {
  const to = design.groups.get(name);
  const moving = new Set(idxs.filter((idx) => design.helices.has(idx) && design.helices.get(idx)!.group !== name));
  if (!to || moving.size === 0) return design;
  if ([...moving].some((idx) => (design.groups.get(design.helices.get(idx)!.group)!.grid === 'none') !== (to.grid === 'none'))) return design;
  const after = [...design.helices.values()].filter((helix) => helix.group === name || moving.has(helix.idx));
  const places = after.flatMap((helix) => helix.gridPosition ? [`${helix.gridPosition.h} ${helix.gridPosition.v}`] : []);
  if (new Set(places).size < places.length) return design;

  const groups = new Map([...design.groups].map(([n, group]) => [n, n === name
    ? group
    : { ...group, helicesViewOrder: group.helicesViewOrder.filter((idx) => !moving.has(idx)) }] as const));
  // group by group, in the order of the groups of `idxs`, and within each group in its order, as the Dart version does
  const fromGroups = [...new Set([...moving].map((idx) => design.helices.get(idx)!.group))];
  const movedInOrder = fromGroups.flatMap((g) => design.groups.get(g)!.helicesViewOrder.filter((idx) => moving.has(idx)));
  groups.set(name, { ...to, helicesViewOrder: [...to.helicesViewOrder, ...movedInOrder] });
  return {
    ...withHelices(design, [...moving].map((idx) => ({ ...design.helices.get(idx)!, group: name }))),
    groups,
  };
}

/** The geometry of the design, used by the groups without their own. */
export const setGeometry = (design: Design, geometry: Geometry): Design =>
  JSON.stringify(geometry) === JSON.stringify(design.geometry) ? design : { ...design, geometry };
