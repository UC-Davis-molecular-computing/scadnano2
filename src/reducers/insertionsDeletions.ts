import { WILDCARD, type Domain, type ModificationInternal } from '../state/design.ts';
import type { Piece } from '../state/pieces.ts';

/**
 * Gives a domain other insertions and deletions. The DNA and internal modifications of the other bases stay where they
 * are. New bases get wildcards. If an insertion gets shorter, its bases farthest from the 5' end are removed.
 */
export function changeInsertionsDeletions(
  { substrand: domain, modifications }: Piece & { readonly substrand: Domain },
  changed: Partial<Pick<Domain, 'deletions' | 'insertions'>>,
): Piece {
  const newDomain = { ...domain, ...changed };
  const [oldCount, newCount] = [baseCounter(domain), baseCounter(newDomain)];
  const newModifications = new Map<number, ModificationInternal>();
  let sequence = '';
  let [oldIdx, newIdx] = [0, 0];
  for (let i = 0; i < domain.end - domain.start; i++) {
    const offset = domain.forward ? domain.start + i : domain.end - 1 - i;
    const [before, after] = [oldCount(offset), newCount(offset)];
    if (domain.dnaSequence !== undefined) {
      sequence += domain.dnaSequence.slice(oldIdx, oldIdx + Math.min(before, after)) + WILDCARD.repeat(Math.max(0, after - before));
    }
    for (let n = 0; n < Math.min(before, after) && modifications.size > 0; n++) {
      const modification = modifications.get(oldIdx + n);
      if (modification) newModifications.set(newIdx + n, modification);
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
function baseCounter({ deletions, insertions }: Domain): (offset: number) => number {
  const lengths = new Map(insertions.map(({ offset, length }) => [offset, length]));
  const deleted = new Set(deletions);
  return (offset) => (deleted.has(offset) ? 0 : 1) + (lengths.get(offset) ?? 0); // both can be at the same offset
}
