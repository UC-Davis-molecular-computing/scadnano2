// Creates strands and designs, filling in what is not specified.

import { checkDesign, checkStrand } from './checkDesign.ts';
import {
  DEFAULT_GEOMETRY, DEFAULT_GROUP_NAME, DEFAULT_STRAND_COLOR, IllegalDesignError, ORIGIN,
  type Design, type Geometry, type Grid, type Helix, type HelixGroup, type Strand, type Substrand, type UnknownFields,
} from './design.ts';
import { defaultMaxOffset, defaultMinOffsets, dnaLength, fitSequence } from './queries.ts';

/**
 * Gives every substrand its part of the strand's DNA sequence, cut or filled with wildcards at the 3' end
 * so that it has the right length.
 */
export function assignSequence(substrands: readonly Substrand[], sequence: string): Substrand[] {
  let start = 0;
  return substrands.map((ss) => {
    const end = start + dnaLength(ss);
    const dnaSequence = fitSequence(sequence.slice(start, end), end - start);
    start = end;
    return { ...ss, dnaSequence };
  });
}

/** If any substrand has a DNA sequence, gives all of them one with the right length. */
function completeSequences(substrands: readonly Substrand[]): readonly Substrand[] {
  if (substrands.every((ss) => ss.dnaSequence === undefined)) return substrands;
  return substrands.map((ss) => {
    const dnaSequence = fitSequence(ss.dnaSequence ?? '', dnaLength(ss));
    return dnaSequence === ss.dnaSequence ? ss : { ...ss, dnaSequence };
  });
}

/** `sequence` is the DNA sequence of the whole strand, used instead of those of the substrands. */
export function createStrand(
  fields: Partial<Omit<Strand, 'substrands'>> & { readonly substrands: readonly Substrand[] },
  sequence?: string,
): Strand {
  const strand: Strand = {
    ...fields,
    circular: fields.circular ?? false,
    isScaffold: fields.isScaffold ?? false,
    color: fields.color ?? DEFAULT_STRAND_COLOR,
    modificationsInt: fields.modificationsInt ?? new Map(),
    unknownFields: fields.unknownFields ?? {},
    substrands: sequence === undefined
      ? completeSequences(fields.substrands)
      : assignSequence(fields.substrands, sequence),
  };
  checkStrand(strand);
  return strand;
}

/** A helix that may leave out anything with a default. Its offsets can depend on the strands. */
export type HelixFields = Partial<Omit<Helix, 'idx'>> & { readonly idx: number };

export interface DesignFields {
  readonly helices?: readonly HelixFields[];
  readonly strands?: readonly Strand[];
  readonly geometry?: Geometry;
  /** Without groups, all helices are in the default group, in increasing order. */
  readonly groups?: ReadonlyMap<string, HelixGroup>;
  /** The grid of the default group, if there are no groups. */
  readonly grid?: Grid;
  readonly unknownFields?: UnknownFields;
}

/** Throws an IllegalDesignError if the design breaks a rule. */
export function createDesign(fields: DesignFields): Design {
  const { helices: helixFields = [], strands = [], geometry = DEFAULT_GEOMETRY, unknownFields = {} } = fields;
  const maxOffset = defaultMaxOffset(strands);
  const minOffsets = defaultMinOffsets(strands);
  const helices = new Map<number, Helix>();
  for (const helix of helixFields) {
    if (helices.has(helix.idx)) throw new IllegalDesignError(`Two helices have the same idx: ${helix.idx}`);
    if (!helix.gridPosition === !helix.position) {
      throw new IllegalDesignError(`Helix ${helix.idx} must have either a grid_position or a position, ` +
        `but it has ${helix.position ? 'both' : 'neither'}`);
    }
    const minOffset = helix.minOffset ?? minOffsets.get(helix.idx) ?? 0;
    helices.set(helix.idx, {
      ...helix,
      group: helix.group ?? DEFAULT_GROUP_NAME,
      roll: helix.roll ?? 0,
      minOffset,
      maxOffset: helix.maxOffset ?? maxOffset,
      majorTickStart: helix.majorTickStart ?? minOffset,
      majorTickPeriodicDistances: helix.majorTickPeriodicDistances ?? [],
      unknownFields: helix.unknownFields ?? {},
    });
  }
  const groups = fields.groups ?? new Map([[
    DEFAULT_GROUP_NAME,
    createGroup({ grid: fields.grid ?? 'none', helicesViewOrder: [...helices.keys()].sort((a, b) => a - b) }),
  ]]);
  const design: Design = { geometry, groups, helices, strands, unknownFields };
  checkDesign(design);
  return design;
}

export const createGroup = (fields: Partial<HelixGroup>): HelixGroup =>
  ({ grid: 'none', helicesViewOrder: [], position: ORIGIN, pitch: 0, yaw: 0, roll: 0, ...fields });

/** Helices 0, 1, 2, … from top to bottom, in the default group. */
export function createHelices(count: number, grid: Grid, geometry: Geometry = DEFAULT_GEOMETRY): HelixFields[] {
  const distance = 2 * geometry.helixRadius + geometry.interHelixGap;
  return Array.from({ length: count }, (_, idx) => grid === 'none'
    ? { idx, position: { x: 0, y: idx * distance, z: 0 } }
    : { idx, gridPosition: { h: 0, v: idx } });
}
