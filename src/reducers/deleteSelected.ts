import type { Design, Strand } from '../state/design.ts';
import { findParts, type Part, type PartOfStrand } from '../state/parts.ts';
import { changeInsertionsDeletions } from './insertionsDeletions.ts';
import { joinPieces, toPieces } from '../state/pieces.ts';
import { removeSubstrands, type Removal } from './removeSubstrands.ts';

/**
 * Deletes strands, or parts of strands. The select modes make sure that these are all of about the same kind.
 * Deleting an end deletes its domain, or its extension if it is the free end of one.
 */
export function deleteParts(design: Design, parts: Iterable<Part>): Design {
  const found = findParts(design, parts);
  if (found.size === 0) return design;
  const removals = new Map<Strand, Removal>();
  const strands = design.strands.flatMap((strand) => {
    const inStrand = found.get(strand);
    if (!inStrand) return [strand];
    if (inStrand.some(({ part }) => part.kind === 'strand')) return [];
    const changed = deleteInsertionsDeletions(deleteModifications(strand, inStrand), inStrand);
    const removal = findRemoval(inStrand);
    if (removal) removals.set(changed, removal);
    return [changed];
  });
  return { ...design, strands: removeSubstrands(strands, removals) };
}

function deleteModifications(strand: Strand, parts: readonly PartOfStrand[]): Strand {
  const kinds = new Set(parts.map(({ part }) => part.kind));
  const baseIdxs = new Set(parts.map(({ part }) => part.baseIdx));
  return {
    ...strand,
    modification5p: kinds.has('modification5p') ? undefined : strand.modification5p,
    modification3p: kinds.has('modification3p') ? undefined : strand.modification3p,
    modificationsInt: kinds.has('modificationInt')
      ? new Map([...strand.modificationsInt].filter(([idx]) => !baseIdxs.has(idx)))
      : strand.modificationsInt,
  };
}

function deleteInsertionsDeletions(strand: Strand, parts: readonly PartOfStrand[]): Strand {
  const offsets = (kind: 'insertion' | 'deletion'): ReadonlyMap<number, ReadonlySet<number>> => new Map(
    [...Map.groupBy(parts.filter(({ part }) => part.kind === kind), ({ substrandIdx }) => substrandIdx)]
      .map(([idx, inDomain]) => [idx, new Set(inDomain.map(({ part }) => part.offset))]));
  const [insertions, deletions] = [offsets('insertion'), offsets('deletion')];
  if (insertions.size === 0 && deletions.size === 0) return strand;
  return {
    ...strand,
    ...joinPieces(toPieces(strand).map((piece, i) => {
      const { substrand } = piece;
      if (substrand.type !== 'domain' || (!insertions.has(i) && !deletions.has(i))) return piece;
      return changeInsertionsDeletions({ ...piece, substrand }, {
        insertions: substrand.insertions.filter(({ offset }) => !insertions.get(i)?.has(offset)),
        deletions: substrand.deletions.filter((offset) => !deletions.get(i)?.has(offset)),
      });
    })),
  };
}

/** Undefined if no whole substrands or crossovers are removed. */
function findRemoval(parts: readonly PartOfStrand[]): Removal | undefined {
  const substrands = new Set<number>();
  const crossoversAfter = new Set<number>();
  for (const { part: { kind }, substrandIdx } of parts) {
    switch (kind) {
      case 'crossover': crossoversAfter.add(substrandIdx); break;
      case 'domain': case 'loopout': case 'extension5p': case 'extension3p':
      case 'strandEnd5p': case 'strandEnd3p': case 'domainEnd5p': case 'domainEnd3p': substrands.add(substrandIdx);
    }
  }
  return substrands.size + crossoversAfter.size > 0 ? { substrands, crossoversAfter } : undefined;
}
