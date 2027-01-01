// Differences from the Dart version that are on purpose, because the Dart version has a bug.
//
// The example designs and random edits do not reach these other ones, each filed against the Dart version:
// - Dart does not let a helix take a grid position used by a helix of another group (1211).
// - Dart drops the geometry of a group when its position, rotation or order of helices is adjusted (1210).
// - Dart leaves helices selected by idx when their idxs change, so another helix becomes selected (1212).
// - Dart ligates through an extension, which deletes it and leaves a domain twice (1299), and adds a helix where there
//   already is one (1300). Both make designs that cannot be opened again.
// - Dart accepts domains with start >= end, circular strands with extensions, and extensions with a negative length (1301).
// - Dart keeps internal modifications beyond the end of their strand (1302).
// - Dart ignores modifications of strands if the design has no list of modifications (1303). This refuses the file instead.
//
// Dart read no vendor fields written by the Python package (v0.19.0 to v0.22.0, which wrote the key "vendor"), which was
// fixed in its dev branch on 2026-12-30 (1169). Builds older than that still lose them.

type Json = Record<string, any>;

export interface EarlierEdits {
  /** Made a strand circular, or a circular strand linear. Only then can DNA sequences differ. */
  readonly circleEdit: boolean;
  /** Changed the direction of strands. After either of these, internal modifications can differ. */
  readonly reversal: boolean;
  /** Changed insertions, deletions, or the length of extensions. After this, DNA and internal modifications can differ. */
  readonly insertionDeletionEdit: boolean;
  /** Changed or moved loopouts, or added or deleted extensions. After this, internal modifications can differ. */
  readonly lengthEdit: boolean;
  /** Moved helices to a group with another grid. */
  readonly staleHelixGrid: boolean;
  /** Relaxed rolls or unstrained a crossover. */
  readonly rollEdit: boolean;
  /** Inlined insertions and deletions. */
  readonly inlined: boolean;
  /** The helices where the two directions had different insertions and deletions when they were inlined. */
  readonly unevenHelices: ReadonlySet<number>;
}

/** Returns copies of both saved designs without the intended differences, and reports the ones it finds. */
export function ignoreIntendedDifferences(
  ours: Json, theirs: Json, had: EarlierEdits, found: (what: string) => void,
): [Json, Json] {
  [ours, theirs] = [structuredClone(ours), structuredClone(theirs)];
  const groupNames = Object.keys(ours.groups ?? {});
  if (!theirs.groups && groupNames.length === 1 && groupNames[0] === 'default_group') {
    const { grid, helices_view_order } = ours.groups.default_group;
    delete ours.groups;
    Object.assign(ours, { grid, ...(helices_view_order && { helices_view_order }) });
    for (const helix of ours.helices) delete helix.group;
    found('Dart loses the position, rotation and geometry of a group named "default_group" if there are no other groups');
  }
  // the order of helices in the file does not matter; Dart puts helices with a new idx last
  for (const design of [ours, theirs]) {
    design.helices = design.helices.map((helix: Json, i: number) => ({ idx: i, ...helix }))
      .sort((a: Json, b: Json) => a.idx - b.idx);
  }
  for (const [i, helix] of ours.helices.entries()) {
    const other = theirs.helices[i];
    const [a, b] = [helix.roll ?? 0, other?.roll ?? 0];
    if (had.rollEdit && other && a !== b && Math.abs((((a - b) % 360) + 540) % 360 - 180) < 1e-6) {
      helix.roll = other.roll;
      found('Dart lets a relaxed roll go past 360 degrees, or rounds it differently in the last digits');
    }
  }
  if (!ours.geometry && theirs.geometry && isDefaultGeometry(theirs.geometry)) {
    delete theirs.geometry;
    found('Dart keeps writing a geometry with only default values');
  }
  for (const [name, group] of Object.entries(ours.groups ?? {}) as [string, Json][]) {
    const other = theirs.groups?.[name];
    // the group keeps that geometry if the design's changes later
    if (!group.geometry && other?.geometry && (JSON.stringify(other.geometry) === JSON.stringify(ours.geometry ?? {}) || isDefaultGeometry(other.geometry))) {
      delete other.geometry;
      found("Dart writes the design's geometry again in the group of a converted extension");
    }
    for (const axis of ['x', 'y', 'z']) {
      const [here, there] = [group.position?.[axis], other?.position?.[axis]];
      if (here !== there && Math.abs(here - there) < 1e-9) {
        group.position[axis] = there;
        found('the place of the group of a converted extension is rounded differently in the last digits');
      }
    }
  }
  if (had.inlined) {
    for (const [i, helix] of ours.helices.entries()) {
      const other = theirs.helices[i];
      if (!helix.major_ticks && other?.major_ticks) {
        delete other.major_ticks;
        found('Dart also writes the major ticks of helices without insertions and deletions when inlining them');
      }
      if (other && had.unevenHelices.has(helix.idx ?? i) && JSON.stringify(helix.major_ticks) !== JSON.stringify(other.major_ticks)) {
        delete helix.major_ticks;
        delete other.major_ticks;
        found('Dart moves major ticks by only one of two different insertions at the same offset when inlining them');
      }
      if (other && had.staleHelixGrid && JSON.stringify(helix.major_ticks) !== JSON.stringify(other.major_ticks)) {
        delete helix.major_ticks;
        delete other.major_ticks;
        found('Dart spaces major ticks by the old grid of a helix moved to a group with another grid when inlining');
      }
      if (other && helix.max_offset !== other.max_offset) {
        delete helix.max_offset;
        delete other.max_offset;
        found('Dart counts insertions and deletions twice for the length of a helix when inlining them');
      }
    }
  }
  for (const [i, strand] of ours.strands.entries()) {
    const other = theirs.strands[i];
    if (!other) continue;
    if (strand.label !== undefined && other.label === undefined) {
      delete strand.label;
      found('Dart loses the labels of strands');
    }
    if (strand.sequence === undefined && other.sequence === '') {
      delete other.sequence;
      found('Dart writes an empty DNA sequence for a strand whose bases are all deleted');
    }
    if (strand.sequence === undefined && typeof other.sequence === 'string' && /^\?+$/.test(other.sequence)) {
      delete other.sequence;
      found('Dart gives wildcards to a strand without DNA when it moves a crossover or loopout onto it');
    }
    if (had.insertionDeletionEdit && strand.sequence !== other.sequence && strand.sequence?.length === other.sequence?.length) {
      delete strand.sequence;
      delete other.sequence;
      found('Dart moves DNA to other bases when an insertion or deletion changes, or the length of an extension');
    }
    // later edits can then put the modification on another strand, or delete it; basesStayInPlace.test.ts checks these
    if ((had.circleEdit || had.reversal || had.insertionDeletionEdit || had.lengthEdit) && firstDifference(strand.internal_modifications, other.internal_modifications)) {
      delete strand.internal_modifications;
      delete other.internal_modifications;
      delete ours.modifications_int_in_design;
      delete theirs.modifications_int_in_design;
      found('Dart leaves internal modifications on the wrong bases, or loses them, when a circle is made or opened, a strand reversed, a loopout moved, or the number of bases changes');
    }
    if (!had.circleEdit) continue;
    if (!strand.circular && other.circular) {
      delete other.circular;
      found('Dart still writes "circular" for a strand that was made linear');
    }
    if (strand.sequence !== other.sequence && onlyWildcardsDiffer(strand.sequence, other.sequence)) {
      strand.sequence = other.sequence;
      found('Dart loses DNA when making a strand circular or linear');
    }
  }
  return [ours, theirs];
}

const DEFAULTS: Json = {
  rise_per_base_pair: 0.332, helix_radius: 1, inter_helix_gap: 1, bases_per_turn: 10.5, minor_groove_angle: 150,
};
const isDefaultGeometry = (geometry: Json): boolean =>
  Object.entries(geometry).every(([key, value]) => DEFAULTS[key] === value);

/** Dart writes no sequence at all if every base was lost. */
const onlyWildcardsDiffer = (ours: unknown, theirs: unknown): boolean =>
  typeof ours === 'string' && (theirs === undefined ||
    (typeof theirs === 'string' && ours.length === theirs.length &&
      [...theirs].every((base, i) => base === '?' || base === ours[i])));

/** Describes the first place where two JSON values differ. The order of the fields of an object does not matter. */
export function firstDifference(ours: unknown, theirs: unknown, path = ''): string | undefined {
  if (ours === theirs) return undefined;
  if (typeof ours === 'object' && typeof theirs === 'object' && ours && theirs && Array.isArray(ours) === Array.isArray(theirs)) {
    for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
      const difference = firstDifference((ours as Json)[key], (theirs as Json)[key], `${path}/${key}`);
      if (difference) return difference;
    }
    return undefined;
  }
  return `${path}: TypeScript has ${JSON.stringify(ours)}, Dart has ${JSON.stringify(theirs)}`;
}
