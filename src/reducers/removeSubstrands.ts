import { createStrand } from '../state/createDesign.ts';
import type { Strand } from '../state/design.ts';
import { joinPieces, toPieces, type Piece } from '../state/pieces.ts';

/** What to remove from a strand, as indexes in its `substrands`. */
export interface Removal {
  readonly substrands: ReadonlySet<number>;
  /** Removes the crossovers right after these domains. */
  readonly crossoversAfter?: ReadonlySet<number>;
}

/**
 * Removes substrands and crossovers. Removing a domain also removes the loopouts and extensions next to it. The parts
 * of a strand that are no longer joined become separate strands, in its place in the list.
 */
export function removeSubstrands(strands: readonly Strand[], toRemove: ReadonlyMap<Strand, Removal>): readonly Strand[] {
  if (toRemove.size === 0) return strands;
  return strands.flatMap((strand) => {
    const removal = toRemove.get(strand);
    return removal ? removeFromStrand(strand, removal) : [strand];
  });
}

function removeFromStrand(strand: Strand, { substrands: removed, crossoversAfter = new Set() }: Removal): Strand[] {
  const { substrands } = strand;
  const pieces = toPieces(strand);
  const isRemovedDomain = (i: number): boolean => removed.has(i) && substrands[i]?.type === 'domain';
  const isKept = (i: number): boolean => !removed.has(i) &&
    (substrands[i]!.type === 'domain' || (!isRemovedDomain(i - 1) && !isRemovedDomain(i + 1)));
  if (crossoversAfter.size === 0 && [...removed].every((i) => substrands[i]!.type === 'extension')) {
    return [{ ...strand, ...joinPieces(pieces.filter((_, i) => isKept(i))) }]; // it is still the same strand
  }

  const parts: Piece[][] = [];
  pieces.forEach((piece, i) => {
    if (!isKept(i)) return;
    if (i > 0 && isKept(i - 1) && !crossoversAfter.has(i - 1)) parts.at(-1)!.push(piece);
    else parts.push([piece]);
  });
  const last = substrands.length - 1;
  if (strand.circular && parts.length > 1 && isKept(0) && isKept(last) && !crossoversAfter.has(last)) {
    parts[0] = [...parts.pop()!, ...parts[0]!]; // these are joined by the crossover that closes the circle
  }
  // an end of the strand stays its end if only the extension there was removed
  const isRemovedExtension = (i: number): boolean => removed.has(i) && substrands[i]!.type === 'extension';
  const start = substrands[isRemovedExtension(0) ? 1 : 0];
  const end = substrands[isRemovedExtension(last) ? last - 1 : last];
  const isOneOpenedCircle = strand.circular && parts.length === 1 && [...removed].every((i) => substrands[i]!.type === 'loopout'); // so it is still the same strand
  return parts.map((pieces, i) => createStrand({
    ...(isOneOpenedCircle && { ...strand, circular: false }),
    ...joinPieces(pieces),
    name: strand.name,
    color: strand.color,
    isScaffold: strand.isScaffold,
    vendorFields: i === 0 ? strand.vendorFields : undefined,
    modification5p: pieces[0]!.substrand === start ? strand.modification5p : undefined,
    modification3p: pieces.at(-1)!.substrand === end ? strand.modification3p : undefined,
  }));
}
