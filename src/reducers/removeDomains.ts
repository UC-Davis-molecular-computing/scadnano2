import { createStrand } from '../state/createDesign.ts';
import type { ModificationInternal, Strand, Substrand } from '../state/design.ts';
import { dnaLength } from '../state/queries.ts';

/**
 * Removes domains, given by their indexes in the `substrands` of each strand, with the loopouts and extensions next
 * to them. The parts of a strand between removed domains become separate strands, in its place in the list.
 */
export function removeDomains(
  strands: readonly Strand[], toRemove: ReadonlyMap<Strand, ReadonlySet<number>>,
): readonly Strand[] {
  if (toRemove.size === 0) return strands;
  return strands.flatMap((strand) => {
    const idxs = toRemove.get(strand);
    return idxs ? splitStrand(strand, idxs) : [strand];
  });
}

/** A substrand, with its internal modifications. Their keys are indexes of bases counted from its own 5' end. */
interface Piece { readonly substrand: Substrand; readonly modifications: ReadonlyMap<number, ModificationInternal> }

function toPieces(strand: Strand): Piece[] {
  let start = 0;
  return strand.substrands.map((substrand) => {
    const end = start + dnaLength(substrand);
    const modifications = new Map<number, ModificationInternal>();
    for (let idx = start; idx < end; idx++) {
      const modification = strand.modificationsInt.get(idx);
      if (modification) modifications.set(idx - start, modification);
    }
    start = end;
    return { substrand, modifications };
  });
}

function joinModifications(pieces: readonly Piece[]): ReadonlyMap<number, ModificationInternal> {
  const joined = new Map<number, ModificationInternal>();
  let start = 0;
  for (const { substrand, modifications } of pieces) {
    for (const [idx, mod] of modifications) joined.set(start + idx, mod);
    start += dnaLength(substrand);
  }
  return joined;
}

function splitStrand(strand: Strand, removed: ReadonlySet<number>): Strand[] {
  const { substrands } = strand;
  const isKept = (i: number): boolean => !removed.has(i) &&
    (substrands[i]!.type === 'domain' || (!removed.has(i - 1) && !removed.has(i + 1)));
  const parts: Piece[][] = [];
  toPieces(strand).forEach((piece, i) => {
    if (!isKept(i)) return;
    if (i > 0 && isKept(i - 1)) parts.at(-1)!.push(piece);
    else parts.push([piece]);
  });
  const last = substrands.length - 1;
  if (strand.circular && parts.length > 1 && isKept(0) && isKept(last)) {
    parts[0] = [...parts.pop()!, ...parts[0]!]; // these are joined by the crossover that closes the circle
  }
  return parts.map((pieces, i) => createStrand({
    substrands: pieces.map((piece) => piece.substrand),
    name: strand.name,
    color: strand.color,
    isScaffold: strand.isScaffold,
    vendorFields: i === 0 ? strand.vendorFields : undefined,
    modification5p: pieces[0]!.substrand === substrands[0] ? strand.modification5p : undefined,
    modification3p: pieces.at(-1)!.substrand === substrands[last] ? strand.modification3p : undefined,
    modificationsInt: joinModifications(pieces),
  }));
}
