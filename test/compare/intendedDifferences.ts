// Differences from the Dart version that are on purpose, because the Dart version has a bug.
//
// The example designs and random edits do not reach these other ones:
// - Dart loses the position, rotation and geometry of a group named "default_group" if there are no other groups.
// - Dart does not read vendor fields written by the Python package.
// - Dart ligates through an extension, and adds a helix where there already is one. These make illegal designs.
// - Dart accepts domains with start >= end, circular strands with extensions, and extensions with a negative length.
// - Dart keeps internal modifications beyond the end of their strand.
// - Dart ignores modifications of strands if the design has no list of modifications. This refuses the file instead.

type Json = Record<string, any>;

/**
 * Returns copies of both saved designs without the intended differences, and reports the ones it finds.
 * `hadCircleEdit` says whether an earlier edit made a strand circular, or a circular strand linear.
 * Only then can DNA sequences and internal modifications differ.
 */
export function ignoreIntendedDifferences(
  ours: Json, theirs: Json, hadCircleEdit: boolean, found: (what: string) => void,
): [Json, Json] {
  [ours, theirs] = [structuredClone(ours), structuredClone(theirs)];
  if (!ours.geometry && theirs.geometry && isDefaultGeometry(theirs.geometry)) {
    delete theirs.geometry;
    found('Dart keeps writing a geometry with only default values');
  }
  for (const [i, strand] of ours.strands.entries()) {
    const other = theirs.strands[i];
    if (!other) continue;
    if (strand.label !== undefined && other.label === undefined) {
      delete strand.label;
      found('Dart loses the labels of strands');
    }
    if (!hadCircleEdit) continue;
    if (!strand.circular && other.circular) {
      delete other.circular;
      found('Dart still writes "circular" for a strand that was made linear');
    }
    if (strand.sequence !== other.sequence && onlyWildcardsDiffer(strand.sequence, other.sequence)) {
      strand.sequence = other.sequence;
      found('Dart loses DNA when making a strand circular or linear');
    }
    // later edits can then put the modification on another strand, or delete it; basesStayInPlace.test.ts checks these
    if (firstDifference(strand.internal_modifications, other.internal_modifications)) {
      delete strand.internal_modifications;
      delete other.internal_modifications;
      delete ours.modifications_int_in_design;
      delete theirs.modifications_int_in_design;
      found('Dart leaves internal modifications on the wrong bases when making a strand circular or linear');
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
