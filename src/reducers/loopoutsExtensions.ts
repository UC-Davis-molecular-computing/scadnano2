// Adding and changing loopouts and extensions.

import { createStrand } from '../state/createDesign.ts';
import {
  DEFAULT_DISPLAY_ANGLE, DEFAULT_DISPLAY_LENGTH, WILDCARD, type Design, type Extension, type Loopout, type Strand,
} from '../state/design.ts';
import { findParts, type Part, type PartOfStrand } from '../state/parts.ts';
import { joinPieces, toPieces, type Piece } from '../state/pieces.ts';
import { domainWithStrandEnd, mapStrands, startOfCircle, type Address, type DomainEnd } from '../state/queries.ts';

/**
 * Sets the length of loopouts and crossovers, where a crossover is the same as a loopout of length 0. Each is given by
 * the 3' end of the domain before it. Does not change a circular strand that would have no crossover left, because the
 * list of its substrands has to start right after one.
 */
export function setLoopoutLengths(design: Design, addresses: readonly Address[], length: number): Design {
  if (length < 0) return design;
  const parts = addresses.flatMap(({ helix, forward, offset }): Part[] =>
    [{ kind: 'crossover', helix, forward, offset }, { kind: 'loopout', helix, forward, offset }]);
  return changeStrands(design, parts, (strand, found) => {
    const changed = new Set(found.map(({ substrandIdx }) => substrandIdx)); // of loopouts, and of domains before crossovers
    const pieces = toPieces(strand).flatMap((piece, i): Piece[] => {
      const { substrand } = piece;
      if (!changed.has(i)) return [piece];
      if (substrand.type === 'loopout') return length === 0 ? [] : [resize({ ...piece, substrand }, length, "5'")];
      return length > 0 ? [piece, newPiece({ type: 'loopout', numBases: length, unknownFields: {} })] : [piece];
    });
    const start = startOfCircle(pieces.map(({ substrand }) => substrand));
    return start === undefined ? undefined : [...pieces.slice(start), ...pieces.slice(0, start)];
  });
}

/** Adds an extension to this end of a strand. Does nothing if there already is one. */
export function addExtension(design: Design, end: DomainEnd, numBases: number): Design {
  const strand = domainWithStrandEnd(design, end)?.strand;
  if (!strand || numBases < 1) return design;
  const extension = newPiece({
    type: 'extension', numBases, displayLength: DEFAULT_DISPLAY_LENGTH, displayAngle: DEFAULT_DISPLAY_ANGLE, unknownFields: {},
  });
  const pieces = end.is5p ? [extension, ...toPieces(strand)] : [...toPieces(strand), extension];
  const extended = createStrand({ ...strand, ...joinPieces(pieces) });
  return { ...design, strands: design.strands.map((other) => other === strand ? extended : other) };
}

/** What can change about an extension. */
export type ExtensionFields = Partial<Pick<Extension, 'numBases' | 'displayLength' | 'displayAngle'>>;

/** Changes extensions, each given by the end of the domain next to it. Bases are added and removed at the free end. */
export function changeExtensions(design: Design, ends: readonly DomainEnd[], fields: ExtensionFields): Design {
  if ((fields.numBases ?? 1) < 1 || (fields.displayLength ?? 1) <= 0) return design;
  const parts = ends.map(({ is5p, helix, forward, offset }): Part =>
    ({ kind: is5p ? 'extension5p' : 'extension3p', helix, forward, offset }));
  return changeStrands(design, parts, (strand, found) => {
    const changed = new Set(found.map(({ substrandIdx }) => substrandIdx));
    return toPieces(strand).map((piece, i) => {
      const { substrand } = piece;
      if (substrand.type !== 'extension' || !changed.has(i)) return piece;
      const resized = resize({ ...piece, substrand }, fields.numBases ?? substrand.numBases, i === 0 ? "3'" : "5'");
      const isSame = Object.entries(fields).every(([key, value]) => substrand[key as keyof ExtensionFields] === value);
      return isSame ? piece : { ...resized, substrand: { ...resized.substrand, ...fields } as Extension };
    });
  });
}

/** Changes the strands with these parts. `change` returns the new pieces, or undefined to leave the strand as it is. */
function changeStrands(
  design: Design, parts: readonly Part[],
  change: (strand: Strand, found: readonly PartOfStrand[]) => readonly Piece[] | undefined,
): Design {
  const found = findParts(design, parts);
  return mapStrands(design, (strand) => {
    const inStrand = found.get(strand);
    const pieces = inStrand && change(strand, inStrand);
    if (!pieces) return strand;
    const isSame = pieces.length === strand.substrands.length && pieces.every((piece, i) => piece.substrand === strand.substrands[i]);
    return isSame ? strand : createStrand({ ...strand, ...joinPieces(pieces) });
  });
}

const newPiece = (substrand: Loopout | Extension): Piece => ({ substrand, modifications: new Map() });

/** Adds bases with wildcards, or removes bases, at the end that is not `fixedEnd`. */
function resize({ substrand, modifications }: Piece & { readonly substrand: Loopout | Extension }, numBases: number, fixedEnd: "5'" | "3'"): Piece {
  const added = numBases - substrand.numBases;
  if (added === 0) return { substrand, modifications };
  const shift = fixedEnd === "3'" ? added : 0;
  const { dnaSequence } = substrand;
  const resized = { ...substrand, numBases };
  return {
    substrand: dnaSequence === undefined ? resized : {
      ...resized,
      dnaSequence: fixedEnd === "3'"
        ? WILDCARD.repeat(Math.max(0, added)) + dnaSequence.slice(Math.max(0, -added))
        : dnaSequence.slice(0, numBases) + WILDCARD.repeat(Math.max(0, added)),
    },
    modifications: new Map([...modifications]
      .map(([idx, modification]) => [idx + shift, modification] as const)
      .filter(([idx]) => 0 <= idx && idx < numBases)),
  };
}
