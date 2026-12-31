// Adding, editing and removing modifications of strands.

import type { Design, Modification, Strand } from '../state/design.ts';
import { domainsBetween, mapStrands, strandDnaLength, type Address } from '../state/queries.ts';

/** A strand, given by any of its bases, and for an internal modification, the index of its base from the 5' end. */
export interface ModificationTarget {
  readonly strand: Address;
  readonly baseIdx?: number | undefined;
}

/**
 * Puts the modification on each strand: at its 5' or 3' end, or for an internal one at the base `baseIdx`, replacing
 * the modification that is there. Leaves out an internal modification without a base index, or past the end of its
 * strand. Other modifications at the same kind of place with the same vendor code become this one too, because a file
 * has one modification for each vendor code.
 */
export function setModifications(design: Design, targets: readonly ModificationTarget[], modification: Modification): Design {
  const changed = changeStrands(design, targets, (strand, baseIdxs) => {
    switch (modification.location) {
      case "5'": return { ...strand, modification5p: modification };
      case "3'": return { ...strand, modification3p: modification };
      case 'internal': {
        const length = strandDnaLength(strand);
        const valid = baseIdxs.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < length);
        if (valid.length === 0) return strand;
        const modificationsInt = new Map(strand.modificationsInt);
        for (const idx of valid) modificationsInt.set(idx, modification);
        return { ...strand, modificationsInt: new Map([...modificationsInt].sort(([a], [b]) => a - b)) };
      }
    }
  });
  return changed === design ? design : withSameCode(changed, modification);
}

/** Changes the modifications at the same kind of place with the same vendor code into `modification`. */
function withSameCode(design: Design, modification: Modification): Design {
  const isOther = (other: Modification | undefined): boolean => other !== undefined && other !== modification &&
    other.location === modification.location && other.vendorCode === modification.vendorCode && !isSameModification(other, modification);
  return mapStrands(design, (strand) => {
    switch (modification.location) {
      case "5'": return isOther(strand.modification5p) ? { ...strand, modification5p: modification } : strand;
      case "3'": return isOther(strand.modification3p) ? { ...strand, modification3p: modification } : strand;
      case 'internal': {
        if (![...strand.modificationsInt.values()].some(isOther)) return strand;
        return { ...strand, modificationsInt: new Map([...strand.modificationsInt].map(([idx, mod]) => [idx, isOther(mod) ? modification : mod])) };
      }
    }
  });
}

/** The first modification of the design of each kind with each vendor code, by `codeOf`. */
function modificationsByCode(design: Design): ReadonlyMap<string, Modification> {
  const byCode = new Map<string, Modification>();
  for (const strand of design.strands) {
    for (const mod of [strand.modification5p, strand.modification3p, ...strand.modificationsInt.values()]) {
      if (mod && !byCode.has(codeOf(mod))) byCode.set(codeOf(mod), mod);
    }
  }
  return byCode;
}
const codeOf = (mod: Modification): string => `${mod.location} ${mod.vendorCode}`;

/** The design's modification of the same kind with the same vendor code, or `modification` itself if there is none. */
export const currentModification = (design: Design, modification: Modification): Modification =>
  modificationsByCode(design).get(codeOf(modification)) ?? modification;

/**
 * The strands with each modification replaced by the design's modification of the same kind with the same vendor code,
 * if it has one, as saving and loading would do. For strands added to the design, such as pasted ones.
 */
export function withModificationsOf(design: Design, strands: readonly Strand[]): readonly Strand[] {
  const byCode = modificationsByCode(design);
  const own = <M extends Modification>(mod: M | undefined): M | undefined =>
    mod && (byCode.get(codeOf(mod)) as M | undefined) || mod;
  return strands.map((strand) => {
    const changed: Strand = {
      ...strand, modification5p: own(strand.modification5p), modification3p: own(strand.modification3p),
      modificationsInt: new Map([...strand.modificationsInt].map(([idx, mod]) => [idx, own(mod)!])),
    };
    return isSameModifications(strand, changed) ? strand : changed;
  });
}

/** Removes the modifications at the 5' or 3' ends of the strands, or internal ones at their bases `baseIdx`. */
export const removeModifications = (
  design: Design, targets: readonly ModificationTarget[], location: Modification['location'],
): Design => changeStrands(design, targets, (strand, baseIdxs) => {
  switch (location) {
    case "5'": return strand.modification5p ? { ...strand, modification5p: undefined } : strand;
    case "3'": return strand.modification3p ? { ...strand, modification3p: undefined } : strand;
    case 'internal': {
      if (!baseIdxs.some((idx) => strand.modificationsInt.has(idx))) return strand;
      return { ...strand, modificationsInt: new Map([...strand.modificationsInt].filter(([idx]) => !baseIdxs.includes(idx))) };
    }
  }
});

function changeStrands(
  design: Design, targets: readonly ModificationTarget[], change: (strand: Strand, baseIdxs: number[]) => Strand,
): Design {
  const baseIdxsByStrand = new Map<Strand, number[]>();
  for (const { strand: { helix, forward, offset }, baseIdx } of targets) {
    const strand = domainsBetween(design, helix, forward, offset, offset + 1)[0]?.strand;
    if (!strand) continue;
    if (!baseIdxsByStrand.has(strand)) baseIdxsByStrand.set(strand, []);
    if (baseIdx !== undefined) baseIdxsByStrand.get(strand)!.push(baseIdx);
  }
  const changed = new Map<Strand, Strand>();
  for (const [strand, baseIdxs] of baseIdxsByStrand) {
    const newStrand = change(strand, baseIdxs);
    if (!isSameModifications(strand, newStrand)) changed.set(strand, newStrand);
  }
  return changed.size === 0 ? design : mapStrands(design, (strand) => changed.get(strand) ?? strand);
}

/** Whether the modifications are equal, so that changing one into the other would not change anything. */
export function isSameModification(x: Modification | undefined, y: Modification | undefined): boolean {
  if (x === y) return true;
  if (!x || !y) return false;
  const bases = (mod: Modification): string | undefined =>
    mod.location === 'internal' && mod.allowedBases ? [...new Set(mod.allowedBases)].sort().join() : undefined;
  return x.location === y.location && x.displayText === y.displayText && x.vendorCode === y.vendorCode &&
    x.connectorLength === y.connectorLength && bases(x) === bases(y) && JSON.stringify(x.unknownFields) === JSON.stringify(y.unknownFields);
}

/** Whether the strands have equal modifications. */
function isSameModifications(a: Strand, b: Strand): boolean {
  const same = isSameModification;
  return same(a.modification5p, b.modification5p) && same(a.modification3p, b.modification3p) &&
    a.modificationsInt.size === b.modificationsInt.size &&
    [...a.modificationsInt].every(([idx, mod]) => b.modificationsInt.has(idx) && same(mod, b.modificationsInt.get(idx)));
}
