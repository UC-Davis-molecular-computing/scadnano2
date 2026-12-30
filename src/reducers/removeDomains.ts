import { createStrand } from '../state/createDesign.ts';
import type { Strand } from '../state/design.ts';
import { joinPieces, toPieces, type Piece } from './pieces.ts';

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
    ...joinPieces(pieces),
    name: strand.name,
    color: strand.color,
    isScaffold: strand.isScaffold,
    vendorFields: i === 0 ? strand.vendorFields : undefined,
    modification5p: pieces[0]!.substrand === substrands[0] ? strand.modification5p : undefined,
    modification3p: pieces.at(-1)!.substrand === substrands[last] ? strand.modification3p : undefined,
  }));
}
