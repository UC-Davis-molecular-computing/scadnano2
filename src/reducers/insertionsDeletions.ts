// Adding, changing and removing insertions and deletions.

import { WILDCARD, type Design, type Domain, type Insertion, type ModificationInternal, type Strand } from '../state/design.ts';
import { joinPieces, toPieces, type Piece } from '../state/pieces.ts';
import { domainsBetween, helixIdxsByGroup, mapStrands, type Address } from '../state/queries.ts';

/** The insertions and deletions of a domain, or only those of the two that change. */
export type InsertionsDeletions = Partial<Pick<Domain, 'insertions' | 'deletions'>>;

/** Says how to change the insertions and deletions at some offsets of a domain. Undefined if they stay as they are. */
type Change = (domain: Domain, offsets: ReadonlySet<number>) => InsertionsDeletions | undefined;

/**
 * Adds an insertion of 1 base, or a deletion, also in the other direction, so that the two strands still match. With
 * `allHelices`, also on all other helices in the group. Leaves out domains that end there, or that already have an
 * insertion or deletion there. Does nothing if the domain at the given address ends there, or already has the other kind.
 */
export function addInsertionOrDeletion(
  design: Design, kind: 'insertion' | 'deletion', { helix, forward, offset }: Address, allHelices: boolean,
): Design {
  const isInside = ({ start, end }: Domain): boolean => start < offset && offset < end - 1;
  const hasInsertion = ({ insertions }: Domain): boolean => insertions.some((insertion) => insertion.offset === offset);
  const hasDeletion = ({ deletions }: Domain): boolean => deletions.includes(offset);
  const clicked = domainsBetween(design, helix, forward, offset, offset + 1)[0]?.domain;
  if (!clicked || !isInside(clicked) || (kind === 'insertion' ? hasDeletion : hasInsertion)(clicked)) return design;
  const group = design.helices.get(helix)!.group;
  const helices = allHelices ? helixIdxsByGroup(design).get(group)! : [helix];
  return changeAt(design, helices.flatMap((idx) => bothDirections({ helix: idx, forward, offset })), (domain) => {
    const { insertions, deletions } = domain;
    if (!isInside(domain) || hasDeletion(domain) || hasInsertion(domain)) return undefined;
    return kind === 'insertion'
      ? { insertions: [...insertions, { offset, length: 1 }].sort((a, b) => a.offset - b.offset) }
      : { deletions: [...deletions, offset].sort((a, b) => a - b) };
  });
}

/** Removes an insertion or deletion, also in the other direction. */
export const removeInsertionOrDeletion = (design: Design, kind: 'insertion' | 'deletion', address: Address): Design =>
  changeAt(design, bothDirections(address), (domain, offsets) => without(domain, kind, offsets));

/** `length` is the number of extra bases, at least 1. `alsoOpposite` also changes insertions in the other direction. */
export function setInsertionLengths(
  design: Design, addresses: readonly Address[], length: number, alsoOpposite: boolean,
): Design {
  if (length < 1) return design;
  return changeAt(design, alsoOpposite ? addresses.flatMap(bothDirections) : addresses, ({ insertions }, offsets) => {
    const isChanged = (insertion: Insertion): boolean => offsets.has(insertion.offset) && insertion.length !== length;
    if (!insertions.some(isChanged)) return undefined;
    return { insertions: insertions.map((insertion) => isChanged(insertion) ? { ...insertion, length } : insertion) };
  });
}

/** Undefined if the domain has no insertions, or no deletions, at these offsets. */
export function without(
  { insertions, deletions }: Domain, kind: 'insertion' | 'deletion', offsets: ReadonlySet<number>,
): InsertionsDeletions | undefined {
  if (kind === 'insertion') {
    const kept = insertions.filter(({ offset }) => !offsets.has(offset));
    return kept.length < insertions.length ? { insertions: kept } : undefined;
  }
  const kept = deletions.filter((offset) => !offsets.has(offset));
  return kept.length < deletions.length ? { deletions: kept } : undefined;
}

const bothDirections = (address: Address): Address[] => [address, { ...address, forward: !address.forward }];

function changeAt(design: Design, addresses: readonly Address[], change: Change): Design {
  const offsetsByDomain = new Map<Domain, Set<number>>();
  const changedStrands = new Set<Strand>();
  for (const { helix, forward, offset } of addresses) {
    for (const { domain, strand } of domainsBetween(design, helix, forward, offset, offset + 1)) {
      if (!offsetsByDomain.has(domain)) offsetsByDomain.set(domain, new Set());
      offsetsByDomain.get(domain)!.add(offset);
      changedStrands.add(strand);
    }
  }
  return mapStrands(design, (strand) => !changedStrands.has(strand) ? strand : changeInStrand(strand, (domain) => {
    const offsets = offsetsByDomain.get(domain);
    return offsets && change(domain, offsets);
  }));
}

/** Changes insertions and deletions of domains of one strand. Returns the same strand if there is nothing to change. */
export function changeInStrand(
  strand: Strand, change: (domain: Domain, substrandIdx: number) => InsertionsDeletions | undefined,
): Strand {
  let isChanged = false;
  const pieces = toPieces(strand).map((piece, i) => {
    const { substrand } = piece;
    const changed = substrand.type === 'domain' ? change(substrand, i) : undefined;
    if (substrand.type !== 'domain' || !changed) return piece;
    isChanged = true;
    return changeInPiece({ ...piece, substrand }, changed);
  });
  return isChanged ? { ...strand, ...joinPieces(pieces) } : strand;
}

/**
 * The DNA and internal modifications of the other bases stay where they are. New bases get wildcards. At the changed
 * offset, the leftmost bases on the helix stay, in both directions. Otherwise two strands with complementary DNA would
 * keep bases that were not paired with each other.
 */
function changeInPiece(
  { substrand: domain, modifications }: Piece & { readonly substrand: Domain }, changed: InsertionsDeletions,
): Piece {
  const newDomain = { ...domain, ...changed };
  const [oldCount, newCount] = [baseCounter(domain), baseCounter(newDomain)];
  const newModifications = new Map<number, ModificationInternal>();
  let sequence = '';
  let [oldIdx, newIdx] = [0, 0];
  for (let i = 0; i < domain.end - domain.start; i++) {
    const offset = domain.forward ? domain.start + i : domain.end - 1 - i;
    const [before, after] = [oldCount(offset), newCount(offset)];
    const kept = Math.min(before, after);
    // the leftmost bases come last in a domain that goes left
    const [oldStart, newStart] = domain.forward ? [oldIdx, newIdx] : [oldIdx + before - kept, newIdx + after - kept];
    if (domain.dnaSequence !== undefined) {
      const [keptDna, added] = [domain.dnaSequence.slice(oldStart, oldStart + kept), WILDCARD.repeat(after - kept)];
      sequence += domain.forward ? keptDna + added : added + keptDna;
    }
    for (let n = 0; n < kept && modifications.size > 0; n++) {
      const modification = modifications.get(oldStart + n);
      if (modification) newModifications.set(newStart + n, modification);
    }
    oldIdx += before;
    newIdx += after;
  }
  return {
    substrand: domain.dnaSequence === undefined ? newDomain : { ...newDomain, dnaSequence: sequence },
    modifications: newModifications,
  };
}

/** Says how many bases the domain has at an offset. */
export function baseCounter({ deletions, insertions }: Domain): (offset: number) => number {
  const lengths = new Map(insertions.map(({ offset, length }) => [offset, length]));
  const deleted = new Set(deletions);
  return (offset) => (deleted.has(offset) ? 0 : 1) + (lengths.get(offset) ?? 0); // both can be at the same offset
}
