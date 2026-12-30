// The design: helices, groups of helices, strands, and everything else saved in a .sc file.
//
// These are plain objects that never change. To edit one, copy it with the changed fields: `{ ...helix, roll: 30 }`.
// Anything that can be computed from a design is not stored in it; see queries.ts.

export type Grid = 'square' | 'hex' | 'honeycomb' | 'none';

export interface GridPosition { readonly h: number; readonly v: number }

/** In nanometers. */
export interface Position3D { readonly x: number; readonly y: number; readonly z: number }

/** Fields of a .sc file that scadnano does not know. They are kept, and written back when saving. */
export type UnknownFields = Readonly<Record<string, unknown>>;

export interface Geometry {
  /** Nanometers between two adjacent base pairs along a helix. */
  readonly risePerBasePair: number;
  /** Nanometers. */
  readonly helixRadius: number;
  /** Nanometers between the surfaces of two adjacent helices, which repel each other. */
  readonly interHelixGap: number;
  readonly basesPerTurn: number;
  /** Degrees. */
  readonly minorGrooveAngle: number;
  readonly unknownFields: UnknownFields;
}

export interface HelixGroup {
  readonly grid: Grid;
  /** The idx of every helix in this group, from top to bottom of the main view. */
  readonly helicesViewOrder: readonly number[];
  readonly position: Position3D;
  /** Degrees. */
  readonly pitch: number;
  readonly yaw: number;
  readonly roll: number;
  /** Used instead of the design's geometry, if present. */
  readonly geometry?: Geometry | undefined;
}

export interface Helix {
  readonly idx: number;
  /** Name of the group containing this helix. The group determines the grid. */
  readonly group: string;
  /** Exactly one of `gridPosition` and `position` is present: `position` if the group's grid is 'none'. */
  readonly gridPosition?: GridPosition | undefined;
  readonly position?: Position3D | undefined;
  /** Degrees. */
  readonly roll: number;
  readonly minOffset: number;
  /** Exclusive: one more than the largest offset a domain can use. */
  readonly maxOffset: number;
  readonly majorTickStart: number;
  /** Distances between major ticks, repeated along the helix. Empty means the grid's default distance. */
  readonly majorTickPeriodicDistances: readonly number[];
  /** Exact offsets of the major ticks, used instead of the distances if present. */
  readonly majorTicks?: readonly number[] | undefined;
  readonly unknownFields: UnknownFields;
}

export interface Insertion { readonly offset: number; /** Number of extra bases. */ readonly length: number }

interface SubstrandBase {
  readonly name?: string | undefined;
  readonly label?: string | undefined;
  /** Used instead of the strand's color, if present. */
  readonly color?: Color | undefined;
  /** Either every substrand of a strand has a DNA sequence, or none does. */
  readonly dnaSequence?: string | undefined;
  readonly unknownFields: UnknownFields;
}

/** Part of a strand that lies on a helix. */
export interface Domain extends SubstrandBase {
  readonly type: 'domain';
  readonly helix: number;
  /** Whether the 5' end is on the left. */
  readonly forward: boolean;
  /** Left end, inclusive. */
  readonly start: number;
  /** Right end, exclusive. */
  readonly end: number;
  readonly deletions: readonly number[];
  readonly insertions: readonly Insertion[];
}

/** Single-stranded part of a strand between two domains. */
export interface Loopout extends SubstrandBase {
  readonly type: 'loopout';
  readonly numBases: number;
}

/** Single-stranded part of a strand at its 5' or 3' end. */
export interface Extension extends SubstrandBase {
  readonly type: 'extension';
  readonly numBases: number;
  /** Nanometers. */
  readonly displayLength: number;
  /** Degrees. */
  readonly displayAngle: number;
}

export type Substrand = Domain | Loopout | Extension;

/** Written as '#rrggbb', in lower case. */
export type Color = string;

interface ModificationBase {
  readonly displayText: string;
  readonly vendorCode: string;
  readonly connectorLength: number;
  readonly unknownFields: UnknownFields;
}

export interface Modification5Prime extends ModificationBase { readonly location: "5'" }
export interface Modification3Prime extends ModificationBase { readonly location: "3'" }
export interface ModificationInternal extends ModificationBase {
  readonly location: 'internal';
  /** If present, the modification replaces one of these bases; otherwise it goes between two bases. */
  readonly allowedBases?: readonly string[] | undefined;
}

export type Modification = Modification5Prime | Modification3Prime | ModificationInternal;

export interface VendorFields {
  readonly scale: string;
  readonly purification: string;
  /** `plate` and `well` are both present or both absent. */
  readonly plate?: string | undefined;
  readonly well?: string | undefined;
  readonly unknownFields: UnknownFields;
}

export interface Strand {
  /** From 5' to 3'. Two consecutive domains are joined by a crossover. */
  readonly substrands: readonly Substrand[];
  /** Whether the last domain is also joined to the first by a crossover. */
  readonly circular: boolean;
  readonly color: Color;
  readonly isScaffold: boolean;
  readonly name?: string | undefined;
  readonly label?: string | undefined;
  readonly vendorFields?: VendorFields | undefined;
  readonly modification5p?: Modification5Prime | undefined;
  readonly modification3p?: Modification3Prime | undefined;
  /** Keys are indexes of bases, counted from the strand's 5' end. */
  readonly modificationsInt: ReadonlyMap<number, ModificationInternal>;
  readonly unknownFields: UnknownFields;
}

export interface Design {
  readonly geometry: Geometry;
  /** Keys are names. */
  readonly groups: ReadonlyMap<string, HelixGroup>;
  /** Keys are each helix's `idx`. */
  readonly helices: ReadonlyMap<number, Helix>;
  readonly strands: readonly Strand[];
  readonly unknownFields: UnknownFields;
}

/** Thrown for a design that breaks scadnano's rules, with a message meant for the user. */
export class IllegalDesignError extends Error {
  override name = 'IllegalDesignError';
}

export const DEFAULT_GROUP_NAME = 'default_group';
export const DEFAULT_MAX_OFFSET = 64;
export const DEFAULT_DISPLAY_LENGTH = 1.5;
export const DEFAULT_DISPLAY_ANGLE = 35;
export const DEFAULT_CONNECTOR_LENGTH = 4;
export const DEFAULT_STRAND_COLOR: Color = '#000000';
export const SCAFFOLD_COLOR: Color = '#0066cc';

/** Stands for an unknown base in a DNA sequence. */
export const WILDCARD = '?';

export const DEFAULT_GEOMETRY: Geometry = {
  risePerBasePair: 0.332, helixRadius: 1, interHelixGap: 1, basesPerTurn: 10.5, minorGrooveAngle: 150,
  unknownFields: {},
};

export const ORIGIN: Position3D = { x: 0, y: 0, z: 0 };

/** Given in turn to new staple strands. */
export const STAPLE_COLORS: readonly Color[] = [
  '#cc0000', '#32b86c', '#f74308', '#57bb00', '#007200', '#aaaa00', '#03b6a2', '#f7931e', '#320096', '#b8056c',
  '#333333', '#7300de', '#888888',
];
