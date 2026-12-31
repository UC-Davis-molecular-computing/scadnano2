// Reads .sc files, including those written by older versions of scadnano and of its Python package.

import { createDesign, createGroup, createStrand, type HelixFields } from './createDesign.ts';
import {
  DEFAULT_CONNECTOR_LENGTH, DEFAULT_DISPLAY_ANGLE, DEFAULT_DISPLAY_LENGTH, DEFAULT_GEOMETRY, DEFAULT_GROUP_NAME,
  IllegalDesignError,
  type Design, type Domain, type Extension, type Geometry, type Grid, type GridPosition, type HelixGroup,
  type Insertion, type Loopout, type Modification, type Modification3Prime, type Modification5Prime,
  type ModificationInternal, type Position3D, type Strand, type Substrand, type VendorFields,
} from './design.ts';
import { totalLength } from './queries.ts';
import { asObject, Fields, type Json } from './readFields.ts';

/** Throws an IllegalDesignError if the text is not a legal design. */
export function readDesign(text: string): Design {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new IllegalDesignError(`This is not a scadnano file: ${(error as Error).message}`);
  }
  const fields = new Fields(json, 'the design');
  for (const key of ['grid', 'helices_view_order']) {
    if (fields.has(key) && fields.has('groups')) {
      throw new IllegalDesignError(`A design cannot have both "${key}" and "groups"`);
    }
  }
  const version = fields.string('version');
  fields.has('potential_helices'); // written by old versions, and no longer used
  const geometryJson = fields.object('geometry', 'parameters');
  const geometry = geometryJson ? readGeometry(geometryJson) : DEFAULT_GEOMETRY;

  let { helices, groups } = readHelicesAndGroups(fields, version);
  if (version !== undefined && isBefore(version, 0, 13)) ({ helices, groups } = swapXAndZ(helices, groups));

  const modifications = readModifications(fields);
  const strands = fields.required('strands', fields.list('strands'))
    .map((strand, i) => readStrand(strand, `strand ${i}`, modifications));

  return createDesign({ geometry, groups, helices, strands, unknownFields: fields.unknown() });
}

function isBefore(version: string, major: number, minor: number): boolean {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) throw new IllegalDesignError(`"${version}" is not a version number`);
  const [, fileMajor, fileMinor] = match.map(Number) as [number, number, number];
  return fileMajor < major || (fileMajor === major && fileMinor < minor);
}

function readGeometry(json: Json): Geometry {
  const fields = new Fields(json, 'the geometry');
  const angleInRadians = fields.number('groove_angle');
  return {
    risePerBasePair: fields.number('rise_per_base_pair', 'z_step') ?? DEFAULT_GEOMETRY.risePerBasePair,
    helixRadius: fields.number('helix_radius') ?? DEFAULT_GEOMETRY.helixRadius,
    interHelixGap: fields.number('inter_helix_gap') ?? DEFAULT_GEOMETRY.interHelixGap,
    basesPerTurn: fields.number('bases_per_turn') ?? DEFAULT_GEOMETRY.basesPerTurn,
    minorGrooveAngle: fields.number('minor_groove_angle') ??
      (angleInRadians === undefined ? DEFAULT_GEOMETRY.minorGrooveAngle : angleInRadians * 360 / (2 * Math.PI)),
    unknownFields: fields.unknown(),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// helices and groups

type Groups = ReadonlyMap<string, HelixGroup>;
interface HelixInFile { readonly helix: HelixFields & { readonly group: string }; readonly pitch: number; readonly yaw: number }

function readHelicesAndGroups(fields: Fields, version: string | undefined): { helices: readonly HelixFields[]; groups: Groups } {
  const helicesInFile = fields.required('helices', fields.list('helices')).map(readHelix);
  const helices = helicesInFile.map(({ helix }) => helix);
  const groupsJson = fields.object('groups');
  // before version 0.7, files left out the square grid, which was the default
  const isSquare = version !== undefined && isBefore(version, 0, 7) && !fields.has('grid') && helices.some(({ gridPosition }) => gridPosition);
  const grid = isSquare ? 'square' : readGrid(fields);
  if (groupsJson) {
    const groups = new Map(Object.entries(groupsJson).map(([name, json]) => [name, readGroup(json, name, helices)]));
    return moveRotationsToGroups(helicesInFile, groups);
  }
  for (const { idx, position, gridPosition } of helices) {
    if (grid === 'none' && gridPosition) throw new IllegalDesignError(`Helix ${idx} has a grid_position, but the grid is none`);
    if (grid !== 'none' && position) throw new IllegalDesignError(`Helix ${idx} has a position, but the grid is not none`);
  }
  const inGroup = helices.filter((helix) => helix.group === DEFAULT_GROUP_NAME);
  const helicesViewOrder = readViewOrder(fields, inGroup, { refuseWrong: false });
  return moveRotationsToGroups(helicesInFile, new Map([[DEFAULT_GROUP_NAME, createGroup({ grid, helicesViewOrder })]]));
}

function readHelix(json: unknown, position: number): HelixInFile {
  const fields = new Fields(json, `helix ${position}`);
  const idx = fields.int('idx') ?? position;
  const distance = fields.int('major_tick_distance');
  const distances = fields.ints('major_tick_periodic_distances');
  if (distance !== undefined && distances) {
    throw new IllegalDesignError(`Helix ${idx} cannot have both major_tick_distance and major_tick_periodic_distances`);
  }
  fields.has('svg_position'); // written by old versions, and no longer used
  return {
    pitch: fields.number('pitch') ?? 0,
    yaw: fields.number('yaw') ?? 0,
    helix: {
      idx,
      group: fields.string('group') ?? DEFAULT_GROUP_NAME,
      gridPosition: readGridPosition(fields),
      position: readHelixPosition(fields),
      roll: fields.number('roll') ?? 0,
      minOffset: fields.int('min_offset'),
      maxOffset: fields.int('max_offset'),
      majorTickStart: fields.int('major_tick_start'),
      majorTickPeriodicDistances: distances ?? (distance === undefined ? [] : [distance]),
      majorTicks: fields.ints('major_ticks'),
      unknownFields: fields.unknown(),
    },
  };
}

function readGridPosition(fields: Fields): GridPosition | undefined {
  const position = fields.ints('grid_position');
  if (!position) return undefined;
  // some old versions wrote a third number, which was not used
  const [h, v] = position;
  if (h === undefined || v === undefined || position.length > 3) {
    throw new IllegalDesignError(`The grid_position of ${fields.what} must have two numbers, but it is [${position}]`);
  }
  return { h, v };
}

/** The position is in `position`, or in older files in `origin` or directly in the helix. */
function readHelixPosition(fields: Fields): Position3D | undefined {
  const json = fields.object('position');
  if (json) return readPosition(json, `the position of ${fields.what}`);
  const origin = fields.object('origin');
  if (origin) return readPosition(origin, `the position of ${fields.what}`);
  if (!fields.has('x') || !fields.has('y') || !fields.has('z')) return undefined;
  return { x: fields.number('x')!, y: fields.number('y')!, z: fields.number('z')! };
}

function readPosition(json: Json, what: string): Position3D {
  let fields = new Fields(json, what);
  if (!fields.has('x')) fields = new Fields(fields.object('origin') ?? json, what);
  return {
    x: fields.required('x', fields.number('x')),
    y: fields.required('y', fields.number('y')),
    z: fields.required('z', fields.number('z')),
  };
}

const GRIDS: readonly string[] = ['square', 'hex', 'honeycomb', 'none'] satisfies Grid[];

function readGrid(fields: Fields): Grid {
  const grid = fields.string('grid') ?? 'none';
  if (!GRIDS.includes(grid)) throw new IllegalDesignError(`"${grid}" is not a grid. The grids are: ${GRIDS.join(', ')}`);
  return grid as Grid;
}

function readGroup(json: unknown, name: string, helices: readonly HelixFields[]): HelixGroup {
  const fields = new Fields(json, `group "${name}"`);
  const geometry = fields.object('geometry');
  return {
    grid: readGrid(fields),
    helicesViewOrder: readViewOrder(fields, helices.filter((helix) => helix.group === name), { refuseWrong: true }),
    position: readPosition(fields.required('position', fields.object('position', 'origin')), `the position of ${fields.what}`),
    pitch: fields.number('pitch') ?? 0,
    yaw: fields.number('yaw') ?? 0,
    roll: fields.number('roll') ?? 0,
    geometry: geometry && readGeometry(geometry),
  };
}

/** If the order in the file is wrong, either refuses the file or uses the increasing order. */
function readViewOrder(
  fields: Fields, helices: readonly HelixFields[], { refuseWrong }: { readonly refuseWrong: boolean },
): readonly number[] {
  const increasing = helices.map((helix) => helix.idx).sort((a, b) => a - b);
  const order = fields.ints('helices_view_order');
  if (!order) return increasing;
  const sorted = [...order].sort((a, b) => a - b);
  if (sorted.length !== increasing.length || sorted.some((idx, i) => idx !== increasing[i])) {
    const message = `The helices_view_order of ${fields.what} must have the idx of every helix once.\n` +
      `The helices are:       ${increasing.join(', ')}\nhelices_view_order is: ${order.join(', ')}`;
    if (refuseWrong) throw new IllegalDesignError(message);
    console.warn(`${message}\nThe increasing order is used instead.`);
    return increasing;
  }
  return order;
}

/** Before version 0.16.0, each helix had its own pitch and yaw. Now only groups do. */
function moveRotationsToGroups(
  helicesInFile: readonly HelixInFile[], groups: Groups,
): { helices: readonly HelixFields[]; groups: Groups } {
  const helices = helicesInFile.map(({ helix }) => helix);
  if (helicesInFile.every(({ pitch, yaw }) => isClose(pitch, 0) && isClose(yaw, 0))) return { helices, groups };
  for (const { idx, group } of helices) {
    if (!groups.has(group)) throw new IllegalDesignError(`Helix ${idx} has group "${group}", which does not exist`);
  }
  const newGroups = new Map(groups);

  if (groups.size > 1) { // add the rotation of the helices, which must all be the same, to that of their group
    for (const [name, group] of groups) {
      const [first, ...others] = helicesInFile.filter(({ helix }) => helix.group === name);
      if (!first) continue;
      const different = others.find(({ pitch, yaw }) => !isClose(pitch, first.pitch) || !isClose(yaw, first.yaw));
      if (different) {
        throw new IllegalDesignError(`Helices ${first.helix.idx} and ${different.helix.idx} are both in group "${name}", ` +
          'but they have a different pitch or yaw. Put them in different groups.');
      }
      newGroups.set(name, { ...group, pitch: group.pitch + first.pitch, yaw: group.yaw + first.yaw });
    }
    return { helices, groups: newGroups };
  }

  // move the helices with each rotation to a new group
  const rotations: { readonly pitch: number; readonly yaw: number; readonly name: string }[] = [];
  const [oldName, oldGroup] = [...groups][0]!;
  const newHelices = helicesInFile.map(({ helix, pitch, yaw }) => {
    if (isClose(pitch, 0) && isClose(yaw, 0)) return helix;
    let rotation = rotations.find((r) => isClose(r.pitch, pitch) && isClose(r.yaw, yaw));
    if (!rotation) {
      const [newPitch, newYaw] = [oldGroup.pitch + pitch, oldGroup.yaw + yaw];
      rotation = { pitch, yaw, name: `pitch_${newPitch}_yaw_${newYaw}` };
      rotations.push(rotation);
      const { grid, position } = oldGroup;
      newGroups.set(rotation.name, createGroup({ grid, position, pitch: newPitch, yaw: newYaw }));
    }
    return { ...helix, group: rotation.name };
  });
  for (const [name, group] of newGroups) {
    const idxs = newHelices.filter((helix) => helix.group === name).map((helix) => helix.idx);
    const helicesViewOrder = name === oldName && idxs.length === oldGroup.helicesViewOrder.length
      ? oldGroup.helicesViewOrder
      : idxs.sort((a, b) => a - b);
    newGroups.set(name, { ...group, helicesViewOrder });
  }
  return { helices: newHelices, groups: newGroups };
}

export const isClose = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

/** Before version 0.13.0, x and z had each other's role. */
function swapXAndZ(helices: readonly HelixFields[], groups: Groups): { helices: readonly HelixFields[]; groups: Groups } {
  const swap = ({ x, y, z }: Position3D): Position3D => ({ x: z, y, z: x });
  return {
    helices: helices.map((helix) => helix.position ? { ...helix, position: swap(helix.position) } : helix),
    groups: new Map([...groups].map(([name, group]) => [name, { ...group, position: swap(group.position) }])),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// modifications

/** Every modification in the design's lists, by vendor code. */
export interface Modifications {
  readonly fivePrime: ReadonlyMap<string, Modification>;
  readonly threePrime: ReadonlyMap<string, Modification>;
  readonly internal: ReadonlyMap<string, Modification>;
}

function readModifications(fields: Fields): Modifications {
  const all = fields.object('modifications_in_design'); // older files have one list instead of three
  const lists = readModificationLists(fields);
  if (all && Object.keys(all).length > 0) {
    const map = readModificationList(all);
    if (map.size < Object.keys(all).length) throw new IllegalDesignError('Several modifications have the same vendor code');
    return { fivePrime: map, threePrime: map, internal: map };
  }
  return lists ?? { fivePrime: new Map(), threePrime: new Map(), internal: new Map() };
}

/** Undefined if there are none. */
export function readModificationLists(fields: Fields): Modifications | undefined {
  const [fivePrime, threePrime, internal] = [
    fields.object('modifications_5p_in_design'),
    fields.object('modifications_3p_in_design'),
    fields.object('modifications_int_in_design'),
  ];
  if (!fivePrime && !threePrime && !internal) return undefined;
  return {
    fivePrime: readModificationList(fivePrime ?? {}),
    threePrime: readModificationList(threePrime ?? {}),
    internal: readModificationList(internal ?? {}),
  };
}

export const readModificationList = (json: Json): ReadonlyMap<string, Modification> =>
  new Map(Object.entries(json).map(([key, value]) => {
    const modification = readModification(value, `modification "${key}"`);
    return [modification.vendorCode, modification];
  }));

function readModification(json: unknown, what: string): Modification {
  const fields = new Fields(json, what);
  const location = fields.required('location', fields.string('location'));
  const allowedBases = fields.strings('allowed_bases');
  const common = {
    displayText: fields.required('display_text', fields.string('display_text')),
    vendorCode: fields.required('vendor_code', fields.string('vendor_code', 'idt_text')),
    connectorLength: fields.int('connector_length') ?? DEFAULT_CONNECTOR_LENGTH,
    unknownFields: fields.unknown(),
  };
  if (location === "5'" || location === "3'") return { location, ...common };
  if (location === 'internal') {
    return { location, ...common, allowedBases: allowedBases && [...new Set(allowedBases)] };
  }
  throw new IllegalDesignError(`"${location}" is not a location of a modification`);
}

/** Older files have a prefix, such as "5'-", in one of the two places where the vendor code is written. */
function findModification<L extends Modification['location']>(
  modifications: ReadonlyMap<string, Modification>, key: string, location: L,
): Extract<Modification, { location: L }> {
  const prefix = `${location}-`;
  const modification = modifications.get(key) ??
    modifications.get(key.startsWith(prefix) ? key.slice(prefix.length) : prefix + key);
  if (!modification) throw new IllegalDesignError(`The modification "${key}" is not in the design's list of modifications`);
  if (modification.location !== location) {
    throw new IllegalDesignError(`The modification "${key}" is used at ${location}, but its location is ${modification.location}`);
  }
  return modification as Extract<Modification, { location: L }>;
}

// ---------------------------------------------------------------------------------------------------------------------
// strands

export function readStrand(json: unknown, what: string, modifications: Modifications): Strand {
  const fields = new Fields(json, what);
  const substrands = fields.required('domains', fields.list('domains', 'substrands'))
    .map((ss, i) => readSubstrand(ss, `domain ${i} of ${what}`));
  // the Python package writes 'vendor'
  const vendorJson = fields.object('vendor_fields', 'vendor', 'idt');
  const vendor = vendorJson && readVendorFields(vendorJson, `the vendor fields of ${what}`);
  const key5p = fields.string('5prime_modification');
  const key3p = fields.string('3prime_modification');
  const keysInt = Object.entries(fields.object('internal_modifications') ?? {});
  const modificationsInt = new Map<number, ModificationInternal>(keysInt.map(([idx, key]) => {
    if (!/^\d+$/.test(idx)) throw new IllegalDesignError(`"${idx}" is not the index of a base, in the internal modifications of ${what}`);
    if (typeof key !== 'string') throw new IllegalDesignError(`The internal modification at ${idx} of ${what} must be a string`);
    return [Number(idx), findModification(modifications.internal, key, 'internal')];
  }));
  const length = totalLength(substrands);
  for (const idx of modificationsInt.keys()) {
    if (idx < length) continue;
    console.warn(`The internal modification at base ${idx} of ${what} is left out, because the strand has only ${length} bases.`);
    modificationsInt.delete(idx);
  }
  const modification5p: Modification5Prime | undefined =
    key5p === undefined ? undefined : findModification(modifications.fivePrime, key5p, "5'");
  const modification3p: Modification3Prime | undefined =
    key3p === undefined ? undefined : findModification(modifications.threePrime, key3p, "3'");
  const sequence = fields.string('sequence', 'dna_sequence');
  return createStrand({
    substrands,
    circular: fields.boolean('circular') ?? false,
    color: fields.color('color'),
    isScaffold: fields.boolean('is_scaffold') ?? false,
    name: fields.string('name') ?? vendor?.strandName,
    label: fields.text('label'),
    vendorFields: vendor?.vendorFields,
    modification5p,
    modification3p,
    modificationsInt,
    unknownFields: fields.unknown(),
  }, sequence);
}

/** Older files have the strand's name in its vendor fields. */
function readVendorFields(json: Json, what: string): { vendorFields: VendorFields; strandName: string | undefined } {
  const fields = new Fields(json, what);
  const strandName = fields.string('name');
  const [plate, well] = [fields.string('plate'), fields.string('well')];
  if ((plate === undefined) !== (well === undefined)) {
    throw new IllegalDesignError(`${what} must have both a plate and a well, or neither`);
  }
  const scale = fields.required('scale', fields.string('scale'));
  const purification = fields.required('purification', fields.string('purification'));
  return { strandName, vendorFields: { scale, purification, plate, well, unknownFields: fields.unknown() } };
}

function readSubstrand(json: unknown, what: string): Substrand {
  const object = asObject(json, what);
  if ('loopout' in object) return readLoopout(object, what);
  if ('extension_num_bases' in object) return readExtension(object, what);
  if ('helix' in object) return readDomain(object, what);
  throw new IllegalDesignError(`${what} must have one of these: "helix" for a domain, "loopout" for a loopout, ` +
    `or "extension_num_bases" for an extension.\n${JSON.stringify(json)}`);
}

const readCommon = (fields: Fields) => ({
  name: fields.string('name'),
  label: fields.text('label'),
  color: fields.color('color'),
});

function readLoopout(json: Json, what: string): Loopout {
  const fields = new Fields(json, what);
  return {
    type: 'loopout',
    numBases: fields.required('loopout', fields.int('loopout')),
    ...readCommon(fields),
    unknownFields: fields.unknown(),
  };
}

function readExtension(json: Json, what: string): Extension {
  const fields = new Fields(json, what);
  fields.has('is_5p'); // known from the extension's place in the strand
  return {
    type: 'extension',
    numBases: fields.required('extension_num_bases', fields.int('extension_num_bases')),
    displayLength: fields.number('display_length') ?? DEFAULT_DISPLAY_LENGTH,
    displayAngle: fields.number('display_angle') ?? DEFAULT_DISPLAY_ANGLE,
    dnaSequence: fields.string('sequence'),
    ...readCommon(fields),
    unknownFields: fields.unknown(),
  };
}

function readDomain(json: Json, what: string): Domain {
  const fields = new Fields(json, what);
  const start = fields.required('start', fields.int('start'));
  const end = fields.required('end', fields.int('end'));
  if (start >= end) throw new IllegalDesignError(`${what} has start = ${start}, which must be less than its end = ${end}`);
  const deletions = [...new Set(fields.ints('deletions') ?? [])];
  const insertions = readInsertions(fields.list('insertions') ?? [], what);
  for (const [kind, offsets] of [['deletion', deletions], ['insertion', insertions.map((i) => i.offset)]] as const) {
    const outside = offsets.find((offset) => offset < start || offset >= end);
    if (outside !== undefined) {
      throw new IllegalDesignError(`${what} has ${kind === 'deletion' ? 'a deletion' : 'an insertion'} at offset ${outside}, ` +
        `which is not between its start = ${start} and end = ${end}`);
    }
  }
  return {
    type: 'domain',
    helix: fields.required('helix', fields.int('helix')),
    forward: fields.required('forward', fields.boolean('forward', 'right')),
    start, end, deletions, insertions,
    ...readCommon(fields),
    unknownFields: fields.unknown(),
  };
}

function readInsertions(json: readonly unknown[], what: string): readonly Insertion[] {
  const lengths = new Map<number, number>();
  for (const pair of json) {
    const [offset, length] = Array.isArray(pair) ? pair as unknown[] : [];
    if (!Number.isInteger(offset) || !Number.isInteger(length) || (length as number) <= 0) {
      throw new IllegalDesignError(`An insertion must have an offset and a positive length, ` +
        `but ${what} has the insertion ${JSON.stringify(pair)}`);
    }
    const other = lengths.get(offset as number);
    if (other !== undefined && other !== length) {
      throw new IllegalDesignError(`${what} has two insertions with different lengths at offset ${offset}: ${other} and ${length}`);
    }
    lengths.set(offset as number, length as number);
  }
  return [...lengths].map(([offset, length]) => ({ offset, length }));
}
