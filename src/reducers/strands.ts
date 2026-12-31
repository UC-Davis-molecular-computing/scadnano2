// Deleting, cutting and joining strands.

import { assignSequence, createStrand } from '../state/createDesign.ts';
import { WILDCARD, type Color, type Design, type Domain, type ModificationInternal, type Strand, type Substrand } from '../state/design.ts';
import {
  dnaLength, domainAt, domainsBetween, domainWithEnd, domainWithStrandEnd, hasCrossover, startOfCircle, strandDnaLength, strandDnaSequence, totalLength, unreachable,
  strandsAt, type Address, type DomainEnd,
} from '../state/queries.ts';
import { joinPieces, toPieces } from '../state/pieces.ts';
import { removeSubstrands } from './removeSubstrands.ts';

/** Deletes the strands that have a base at one of these addresses. */
export function deleteStrands(design: Design, addresses: readonly Address[]): Design {
  const deleted = strandsAt(design, addresses);
  if (deleted.size === 0) return design;
  return { ...design, strands: design.strands.filter((strand) => !deleted.has(strand)) };
}

/**
 * Cuts a domain between `offset - 1` and `offset`. This splits a linear strand in two, and makes a circular strand
 * linear. Does nothing if no domain has bases on both sides of the cut, not counting deleted ones.
 * If a staple is split, the new strand on the 3' side gets the next staple color.
 */
export function nick(design: Design, { helix, forward, offset }: Address, nextStapleColor: () => Color): Design {
  const found = domainAt(design, { helix, forward, offset });
  if (!found || found.domain.start === offset) return design;
  const { domain, strand, substrandIdx } = found;
  const left = createDomain(domain, {
    end: offset,
    deletions: domain.deletions.filter((deletion) => deletion < offset),
    insertions: domain.insertions.filter((insertion) => insertion.offset < offset),
  });
  const right = createDomain(domain, {
    start: offset,
    deletions: domain.deletions.filter((deletion) => deletion >= offset),
    insertions: domain.insertions.filter((insertion) => insertion.offset >= offset),
  });
  if (dnaLength(left) === 0 || dnaLength(right) === 0) return design;
  const [before, after] = forward ? [left, right] : [right, left];
  const substrands5p = [...strand.substrands.slice(0, substrandIdx), before];
  const substrands3p = [after, ...strand.substrands.slice(substrandIdx + 1)];
  const length5p = totalLength(substrands5p);

  if (strand.circular) {
    const linear = rotate({ ...strand, circular: false }, [...substrands3p, ...substrands5p], length5p);
    return { ...design, strands: design.strands.map((other) => other === strand ? linear : other) };
  }

  const sequence = strandDnaSequence(strand);
  const modifications = [...strand.modificationsInt];
  const { name, isScaffold } = strand;
  const strand5p = createStrand({
    substrands: substrands5p, name, isScaffold, color: strand.color, vendorFields: strand.vendorFields,
    modification5p: strand.modification5p,
    modificationsInt: new Map(modifications.filter(([idx]) => idx < length5p)),
  }, sequence?.slice(0, length5p));
  const strand3p = createStrand({
    substrands: substrands3p, name, isScaffold, color: isScaffold ? strand.color : nextStapleColor(),
    modification3p: strand.modification3p,
    modificationsInt: new Map(modifications.filter(([idx]) => idx >= length5p).map(([idx, mod]) => [idx - length5p, mod])),
  }, sequence?.slice(length5p));
  return replaceStrands(design, [strand], [strand5p, strand3p]);
}

/**
 * Joins the strand with this end to the strand that ends right next to it, merging the two domains into one.
 * If both ends are of the same strand, it becomes circular, unless it would have no crossover.
 * Does nothing if there is no such strand.
 */
export function ligate(design: Design, end: DomainEnd): Design {
  const adjacent: DomainEnd = { ...end, is5p: !end.is5p, offset: end.offset + (end.forward === end.is5p ? -1 : 1) };
  const clicked = domainWithStrandEnd(design, end);
  const other = domainWithStrandEnd(design, adjacent);
  if (!clicked || !other) return design;
  // the 3' end of the first strand is joined to the 5' end of the second
  const [first, second] = end.is5p ? [other, clicked] : [clicked, other];
  const [left, right] = end.forward ? [first.domain, second.domain] : [second.domain, first.domain];
  const merged = createDomain(left, {
    end: right.end,
    deletions: [...left.deletions, ...right.deletions],
    insertions: [...left.insertions, ...right.insertions],
  });

  if (first.strand === second.strand) {
    const { strand } = first;
    if (first.domain === second.domain || !hasCrossover(strand)) return design;
    const circle: Substrand[] = [merged, ...strand.substrands.slice(1, -1)];
    let start = strandDnaLength(strand) - dnaLength(first.domain);
    const idx = startOfCircle(circle);
    if (idx === undefined) return design;
    const moved = circle.splice(0, idx);
    circle.push(...moved);
    start += totalLength(moved);
    const circular = rotate({ ...strand, circular: true }, circle, start % strandDnaLength(strand));
    return { ...design, strands: design.strands.map((s) => s === strand ? circular : s) };
  }

  const substrands = [...first.strand.substrands.slice(0, -1), merged, ...second.strand.substrands.slice(1)];
  const joined = joinStrands(first.strand, second.strand, substrands, !end.is5p);
  return replaceStrands(design, [first.strand, second.strand], [joined]);
}

/**
 * Joins the 3' end of one strand to the 5' end of another by a crossover, or makes a strand circular if both ends
 * are its own. Does nothing if one of these is not the end of a strand, or if both are 5' or both are 3' ends.
 */
export function joinStrandsByCrossover(design: Design, firstEnd: DomainEnd, secondEnd: DomainEnd): Design {
  if (firstEnd.is5p === secondEnd.is5p) return design;
  const [end3p, end5p] = firstEnd.is5p ? [secondEnd, firstEnd] : [firstEnd, secondEnd];
  const first = domainWithStrandEnd(design, end3p)?.strand;
  const second = domainWithStrandEnd(design, end5p)?.strand;
  if (!first || !second) return design;
  if (first === second) {
    return { ...design, strands: design.strands.map((s) => s === first ? { ...s, circular: true } : s) };
  }
  const joined = joinStrands(first, second, [...first.substrands, ...second.substrands], !firstEnd.is5p);
  return replaceStrands(design, [first, second], [joined]);
}

/**
 * Joins strand ends by crossovers, in pairs: in each group, a 5' end and a 3' end at the same offset, on helices in
 * opposite directions, as https://github.com/UC-Davis-molecular-computing/scadnano/issues/581 describes. Ends are taken
 * in the order of helices in the group, then forward before reverse; each pairs with the first later end that fits.
 * Ends that are not the end of a strand, or find no pair, are left alone.
 */
export function joinEndsByCrossovers(design: Design, given: readonly DomainEnd[]): Design {
  // strand ends only, each once
  const byKey = new Map(given.filter((end) => domainWithStrandEnd(design, end))
    .map((end) => [`${end.helix} ${end.forward} ${end.offset} ${end.is5p}`, end]));
  const ends = [...byKey.values()];
  const pairs: [DomainEnd, DomainEnd][] = [];
  for (const [name, group] of design.groups) {
    const row = (end: DomainEnd): number => group.helicesViewOrder.indexOf(end.helix);
    const inGroup = ends.filter((end) => design.helices.get(end.helix)?.group === name)
      .sort((a, b) => row(a) - row(b) || Number(b.forward) - Number(a.forward) || a.offset - b.offset);
    const byOffset = new Map<number, DomainEnd[]>();
    for (const end of inGroup) byOffset.set(end.offset, [...byOffset.get(end.offset) ?? [], end]);
    for (const atOffset of byOffset.values()) {
      const chosen = new Set<DomainEnd>();
      atOffset.forEach((end, i) => {
        if (chosen.has(end)) return;
        const other = atOffset.slice(i + 1).find((o) => !chosen.has(o) && o.is5p !== end.is5p && o.forward !== end.forward && o.helix !== end.helix);
        if (!other) return;
        pairs.push([end, other]);
        chosen.add(end).add(other);
      });
    }
  }
  // the 3' end first, so that the joined strand keeps the fields of the strand with the 3' end, as in the Dart version
  return pairs.reduce((d, [a, b]) => a.is5p ? joinStrandsByCrossover(d, b, a) : joinStrandsByCrossover(d, a, b), design);
}

/** Joins the 3' end of `first` to the 5' end of `second`. `substrands` are those of the new strand. */
function joinStrands(
  first: Strand, second: Strand, substrands: readonly Substrand[], preferFirst: boolean,
): Strand {
  const main = first.isScaffold !== second.isScaffold
    ? (first.isScaffold ? first : second)
    : (preferFirst ? first : second);
  const length = strandDnaLength(first);
  const sequences = [first, second].map(strandDnaSequence);
  const sequence = sequences.every((s) => s === undefined) ? undefined :
    (sequences[0] ?? WILDCARD.repeat(length)) + (sequences[1] ?? WILDCARD.repeat(strandDnaLength(second)));
  return createStrand({
    substrands,
    name: main.name ?? first.name ?? second.name,
    color: main.color,
    vendorFields: main.vendorFields,
    isScaffold: main.isScaffold,
    modification5p: first.modification5p,
    modification3p: second.modification3p,
    modificationsInt: new Map([
      ...first.modificationsInt,
      ...[...second.modificationsInt].map(([idx, mod]): [number, ModificationInternal] => [length + idx, mod]),
    ]),
  }, sequence);
}

/**
 * Gives the strand these substrands, which start `start` bases after the strand's current 5' end and go around.
 * The DNA sequence and internal modifications stay on the same bases.
 */
function rotate(strand: Strand, substrands: readonly Substrand[], start: number): Strand {
  const length = strandDnaLength(strand);
  if (totalLength(substrands) !== length) unreachable('rotating a strand changed its length');
  const sequence = strandDnaSequence(strand);
  return {
    ...strand,
    substrands: sequence === undefined
      ? substrands
      : assignSequence(substrands, sequence.slice(start) + sequence.slice(0, start)),
    modificationsInt: new Map([...strand.modificationsInt]
      .map(([idx, mod]): [number, ModificationInternal] => [(idx - start + length) % length, mod])
      .sort(([a], [b]) => a - b)),
  };
}

/** A new domain on the same helix. It does not keep the name, label or color, nor the DNA sequence. */
const createDomain = ({ helix, forward, start, end }: Domain, fields: Partial<Domain>): Domain =>
  ({ type: 'domain', helix, forward, start, end, deletions: [], insertions: [], unknownFields: {}, ...fields });

/** The new strands go at the end of the list, so that they are drawn on top. */
const replaceStrands = (design: Design, oldStrands: readonly Strand[], newStrands: readonly Strand[]): Design =>
  ({ ...design, strands: [...design.strands.filter((strand) => !oldStrands.includes(strand)), ...newStrands] });

/**
 * Moves the crossover or loopout at `fixedEnd` so that it joins `fixedEnd` to `to`, the end of another strand: the
 * strand is cut at that crossover or loopout, and the part with `fixedEnd` is joined to the other strand, which gets
 * the loopout if it was one. The joined strand takes the place of the cut strand in the list, and the part left over
 * takes the place of the other strand. Does nothing if there is no crossover or loopout at `fixedEnd`, the strand is
 * circular, `to` is not the end of another strand, or both ends are 5' or both 3' ends.
 */
export function moveLinker(design: Design, fixedEnd: DomainEnd, to: DomainEnd): Design {
  const fixed = domainWithEnd(design, fixedEnd);
  const target = domainWithStrandEnd(design, to)?.strand;
  if (!fixed || !target || fixed.strand === target || fixed.strand.circular || fixedEnd.is5p === to.is5p) return design;
  const { strand, substrandIdx } = fixed;
  const next = fixedEnd.is5p ? substrandIdx - 1 : substrandIdx + 1;
  const linker = strand.substrands[next];
  if (!linker || linker.type === 'extension') return design;

  const cut = removeSubstrands([strand], new Map([[strand, linker.type === 'loopout'
    ? { substrands: new Set([next]) }
    : { substrands: new Set<number>(), crossoversAfter: new Set([Math.min(substrandIdx, next)]) }]]));
  const [kept, leftOver] = fixedEnd.is5p ? [cut[1]!, cut[0]!] : [cut[0]!, cut[1]!];
  const [first, second] = fixedEnd.is5p ? [target, kept] : [kept, target];
  let joined = joinStrands(first, second, [...first.substrands, ...second.substrands], !fixedEnd.is5p);
  if (linker.type === 'loopout') {
    const pieces = toPieces(joined);
    pieces.splice(first.substrands.length, 0, toPieces(strand)[next]!);
    joined = createStrand({ ...joined, ...joinPieces(pieces) }); // which fills in wildcards if the loopout has no DNA
  }
  return { ...design, strands: design.strands.map((s) => s === strand ? joined : s === target ? leftOver : s) };
}

/**
 * Adds a staple strand with one domain from `start` to `end` (exclusive), with the next staple color. Does nothing if
 * it would not be within the helix, or would overlap a domain going the same way.
 */
export function addStrand(
  design: Design, { helix, forward, start, end }: Pick<Domain, 'helix' | 'forward' | 'start' | 'end'>, nextStapleColor: () => Color,
): Design {
  const { minOffset, maxOffset } = design.helices.get(helix) ?? { minOffset: 0, maxOffset: -1 };
  if (start >= end || start < minOffset || end > maxOffset || domainsBetween(design, helix, forward, start, end).length > 0) return design;
  const domain = createDomain({ helix, forward, start, end } as Domain, {});
  return { ...design, strands: [...design.strands, createStrand({ substrands: [domain], color: nextStapleColor() })] };
}
