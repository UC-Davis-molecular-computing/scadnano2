import type { ModificationInternal, Strand, Substrand } from '../state/design.ts';
import { dnaLength } from '../state/queries.ts';

/** A substrand, with its internal modifications. Their keys are indexes of bases counted from its own 5' end. */
export interface Piece {
  readonly substrand: Substrand;
  readonly modifications: ReadonlyMap<number, ModificationInternal>;
}

/** Takes a strand apart, so that its substrands can be split up or reordered with their modifications. */
export function toPieces(strand: Strand): Piece[] {
  const allModifications = [...strand.modificationsInt].sort(([a], [b]) => a - b);
  let next = 0;
  let start = 0;
  return strand.substrands.map((substrand) => {
    const end = start + dnaLength(substrand);
    const modifications = new Map<number, ModificationInternal>();
    for (; next < allModifications.length && allModifications[next]![0] < end; next++) {
      const [idx, modification] = allModifications[next]!;
      modifications.set(idx - start, modification);
    }
    start = end;
    return { substrand, modifications };
  });
}

/** The fields of a strand made of these pieces. */
export function joinPieces(pieces: readonly Piece[]): Pick<Strand, 'substrands' | 'modificationsInt'> {
  const modificationsInt = new Map<number, ModificationInternal>();
  let start = 0;
  for (const { substrand, modifications } of pieces) {
    for (const [idx, modification] of modifications) modificationsInt.set(start + idx, modification);
    start += dnaLength(substrand);
  }
  return { substrands: pieces.map((piece) => piece.substrand), modificationsInt };
}
