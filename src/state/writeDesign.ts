// Writes .sc files, in the format of scadnano's file version 0.22.0.

import {
  DEFAULT_CONNECTOR_LENGTH, DEFAULT_DISPLAY_ANGLE, DEFAULT_DISPLAY_LENGTH, DEFAULT_GEOMETRY, DEFAULT_GROUP_NAME,
  type Design, type Geometry, type Helix, type HelixGroup, type Modification, type Position3D, type Strand,
  type Substrand, type VendorFields,
} from './design.ts';
import { defaultMaxOffset, defaultMinOffsets, helixIdxsByGroup, onlyDefaultGroup, strandDnaSequence } from './queries.ts';
import { isClose } from './readDesign.ts';

export const FILE_VERSION = '0.22.0';

/** A field that is undefined is not written. */
type Json = Record<string, unknown>;

/** The text of a .sc file. */
export function writeDesign(design: Design): string {
  const defaultGroup = onlyDefaultGroup(design);
  const maxOffset = defaultMaxOffset(design.strands);
  const minOffsets = defaultMinOffsets(design.strands);
  const helices = [...design.helices.values()];
  const idxsAreDefault = helices.every((helix, i) => helix.idx === i);
  return stringify({
    version: FILE_VERSION,
    ...design.unknownFields,
    grid: defaultGroup?.grid,
    geometry: isDefault(design.geometry) ? undefined : geometryJson(design.geometry),
    groups: defaultGroup ? undefined : Object.fromEntries([...design.groups].map(([name, group]) =>
      [name, groupJson(group, helixIdxsByGroup(design).get(name)!)])),
    helices: helices.map((helix) => helixJson(helix, {
      ...(idxsAreDefault ? {} : { idx: helix.idx }),
      max_offset: helix.maxOffset === maxOffset ? undefined : helix.maxOffset,
      min_offset: helix.minOffset === (minOffsets.get(helix.idx) ?? 0) ? undefined : helix.minOffset,
    })),
    helices_view_order: defaultGroup && viewOrderJson(defaultGroup, [...design.helices.keys()]),
    ...modificationListsJson(design.strands),
    strands: design.strands.map(strandJson),
  });
}

const positionJson = ({ x, y, z }: Position3D): Json => ({ x, y, z });

const GEOMETRY_KEYS = {
  rise_per_base_pair: 'risePerBasePair',
  helix_radius: 'helixRadius',
  inter_helix_gap: 'interHelixGap',
  bases_per_turn: 'basesPerTurn',
  minor_groove_angle: 'minorGrooveAngle',
} as const;

const isDefault = (geometry: Geometry): boolean =>
  Object.values(GEOMETRY_KEYS).every((key) => isClose(geometry[key], DEFAULT_GEOMETRY[key])) &&
  Object.keys(geometry.unknownFields).length === 0;

function geometryJson(geometry: Geometry): Json {
  const json: Json = {};
  for (const [name, key] of Object.entries(GEOMETRY_KEYS)) {
    if (!isClose(geometry[key], DEFAULT_GEOMETRY[key])) json[name] = geometry[key];
  }
  return { ...json, ...geometry.unknownFields };
}

const unlessZero = (value: number): number | undefined => isClose(value, 0) ? undefined : value;

const groupJson = (group: HelixGroup, helixIdxs: readonly number[]): Json => ({
  position: new OneLine(positionJson(group.position)),
  pitch: unlessZero(group.pitch),
  roll: unlessZero(group.roll),
  yaw: unlessZero(group.yaw),
  grid: group.grid,
  helices_view_order: viewOrderJson(group, helixIdxs),
  geometry: group.geometry && geometryJson(group.geometry),
});

/** Undefined for the default order, which is increasing. */
function viewOrderJson(group: HelixGroup, helixIdxs: readonly number[]): OneLine | undefined {
  const increasing = [...helixIdxs].sort((a, b) => a - b);
  return group.helicesViewOrder.every((idx, i) => idx === increasing[i]) ? undefined : new OneLine(group.helicesViewOrder);
}

function helixJson(helix: Helix, offsets: Json): Json | OneLine {
  // a helix goes on one line unless it would be too long
  const oneLine = !helix.majorTicks && !helix.position;
  const inner = (value: unknown): unknown => oneLine ? value : new OneLine(value);
  const distances = helix.majorTickPeriodicDistances;
  const roundedRoll = Math.round(helix.roll);
  const json: Json = {
    roll: unlessZero(isClose(helix.roll, roundedRoll) ? roundedRoll : helix.roll),
    grid_position: helix.gridPosition && inner([helix.gridPosition.h, helix.gridPosition.v]),
    position: helix.position && inner(positionJson(helix.position)),
    major_tick_distance: distances.length === 1 ? distances[0] : undefined,
    major_tick_start: helix.majorTickStart === helix.minOffset ? undefined : helix.majorTickStart,
    group: helix.group === DEFAULT_GROUP_NAME ? undefined : helix.group,
    major_tick_periodic_distances: distances.length >= 2 ? inner(distances) : undefined,
    ...helix.unknownFields,
    major_ticks: helix.majorTicks && inner(helix.majorTicks),
    ...offsets,
  };
  return oneLine ? new OneLine(json) : json;
}

export const modificationListsJson = (strands: readonly Strand[]): Json => ({
  modifications_5p_in_design: modificationsJson(strands.map((strand) => strand.modification5p)),
  modifications_3p_in_design: modificationsJson(strands.map((strand) => strand.modification3p)),
  modifications_int_in_design: modificationsJson(strands.flatMap((strand) => [...strand.modificationsInt.values()])),
});

/** One entry for each vendor code. Undefined if there are none. */
export function modificationsJson(modifications: readonly (Modification | undefined)[]): Json | undefined {
  const byCode = new Map<string, Json>();
  for (const mod of modifications) if (mod && !byCode.has(mod.vendorCode)) byCode.set(mod.vendorCode, modificationJson(mod));
  return byCode.size === 0 ? undefined : Object.fromEntries(byCode);
}

const modificationJson = (mod: Modification): Json => ({
  display_text: mod.displayText,
  vendor_code: mod.vendorCode,
  connector_length: mod.connectorLength === DEFAULT_CONNECTOR_LENGTH ? undefined : mod.connectorLength,
  ...mod.unknownFields,
  location: mod.location,
  allowed_bases: mod.location === 'internal' && mod.allowedBases ? new OneLine(mod.allowedBases) : undefined,
});

export const strandJson = (strand: Strand): Json => ({
  name: strand.name,
  circular: strand.circular || undefined,
  color: strand.color,
  sequence: strandDnaSequence(strand),
  vendor_fields: strand.vendorFields && new OneLine(vendorFieldsJson(strand.vendorFields)),
  is_scaffold: strand.isScaffold || undefined,
  domains: strand.substrands.map((ss) => new OneLine(substrandJson(ss))),
  '5prime_modification': strand.modification5p?.vendorCode,
  '3prime_modification': strand.modification3p?.vendorCode,
  internal_modifications: strand.modificationsInt.size === 0 ? undefined :
    new OneLine(Object.fromEntries([...strand.modificationsInt].map(([idx, mod]) => [idx, mod.vendorCode]))),
  label: strand.label,
  ...strand.unknownFields,
});

const vendorFieldsJson = ({ scale, purification, plate, well, unknownFields }: VendorFields): Json =>
  ({ scale, purification, plate, well, ...unknownFields });

function substrandJson(ss: Substrand): Json {
  const { name, color, label } = ss;
  switch (ss.type) {
    case 'domain': return {
      name,
      helix: ss.helix, forward: ss.forward, start: ss.start, end: ss.end,
      deletions: ss.deletions.length > 0 ? ss.deletions : undefined,
      insertions: ss.insertions.length > 0 ? ss.insertions.map((i) => [i.offset, i.length]) : undefined,
      color, label,
      ...ss.unknownFields,
    };
    case 'loopout': return { loopout: ss.numBases, name, color, label, ...ss.unknownFields };
    case 'extension': return {
      extension_num_bases: ss.numBases,
      display_length: ss.displayLength === DEFAULT_DISPLAY_LENGTH ? undefined : ss.displayLength,
      display_angle: ss.displayAngle === DEFAULT_DISPLAY_ANGLE ? undefined : ss.displayAngle,
      name, color, label,
      ...ss.unknownFields,
    };
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// JSON

/** Marks a value that is written on one line, to keep files short and easy to read. */
class OneLine {
  readonly value: unknown;
  constructor(value: unknown) { this.value = value; }
}

const isDefined = ([, value]: [string, unknown]): boolean => value !== undefined;

/** Like JSON.stringify with an indent of 2 spaces, except for values marked with OneLine. */
export function stringify(value: unknown, indent = ''): string {
  if (value instanceof OneLine) return stringifyOnOneLine(value.value);
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const inner = `${indent}  `;
  const [open, close] = Array.isArray(value) ? '[]' : '{}';
  const items = Array.isArray(value)
    ? value.map((item) => stringify(item, inner))
    : Object.entries(value).filter(isDefined).map(([key, item]) => `${JSON.stringify(key)}: ${stringify(item, inner)}`);
  return items.length === 0 ? `${open}${close}` : `${open}\n${inner}${items.join(`,\n${inner}`)}\n${indent}${close}`;
}

function stringifyOnOneLine(value: unknown): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stringifyOnOneLine).join(', ')}]`;
  return `{${Object.entries(value).filter(isDefined)
    .map(([key, item]) => `${JSON.stringify(key)}: ${stringifyOnOneLine(item)}`).join(', ')}}`;
}
