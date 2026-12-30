// Moving strands, and pasting copies of them.

import type { Color, Design, Domain, Helix, Strand } from '../state/design.ts';
import { domainsBetween, domainsOf, strandsAt, type Address } from '../state/queries.ts';
import { joinPieces, toPieces } from '../state/pieces.ts';

/** Strands that go to another place, all in the same way. */
export interface StrandsMove {
  readonly strands: readonly Strand[];
  /** The order of the helices in the group that the strands come from, which can be in another design. */
  readonly helicesViewOrder: readonly number[];
  /** The strands go as many helices down and offsets to the right as `to` is from `from`. */
  readonly from: Address;
  /** If this has the other direction than `from`, every domain changes direction. */
  readonly to: Address;
  /** Whether helices that are too short are made longer. If not, the strands cannot go there. */
  readonly extendHelices: boolean;
}

export interface MovedStrands { readonly strands: readonly Strand[]; readonly helices: ReadonlyMap<number, Helix> }

/**
 * Moves strands in one group, or from one group to another. Does nothing if they are in several groups, or do not fit
 * in the new place.
 */
export function moveStrands(
  design: Design,
  { strands: addresses, from, to, extendHelices }: Pick<StrandsMove, 'from' | 'to' | 'extendHelices'> & { readonly strands: readonly Address[] },
): Design {
  const groupName = design.helices.get(from.helix)?.group;
  if (groupName === undefined || isSameAddress(from, to)) return design;
  const moving = strandsAt(design, addresses);
  const strands = [...moving];
  const { helicesViewOrder } = design.groups.get(groupName)!;
  const moved = placeStrands(design, { strands, helicesViewOrder, from, to, extendHelices }, moving);
  if (!moved) return design;
  const newStrands = new Map(strands.map((strand, i) => [strand, moved.strands[i]!]));
  return { ...design, helices: moved.helices, strands: design.strands.map((strand) => newStrands.get(strand) ?? strand) };
}

/** Adds copies of the strands. Without `nextStapleColor`, they keep their color. Does nothing if they do not fit. */
export function pasteStrands(design: Design, move: StrandsMove, nextStapleColor?: () => Color): Design {
  const pasted = placeStrands(design, move);
  if (!pasted) return design;
  const strands = nextStapleColor
    ? pasted.strands.map((strand) => strand.isScaffold ? strand : { ...strand, color: nextStapleColor() })
    : pasted.strands;
  return { ...design, helices: pasted.helices, strands: [...design.strands, ...strands] };
}

export const isSameAddress = (a: Address, b: Address): boolean =>
  a.helix === b.helix && a.offset === b.offset && a.forward === b.forward;

/**
 * The strands in their new place, with the helices of the design, some of which may be longer. Undefined if there is
 * no helix, a helix is too short, or a strand of the design is in the way, except those in `ignored`.
 */
/** The domain on another helix, maybe in the other direction, and `offsetsRight` further right. */
export const shiftedDomain = (domain: Domain, helix: number, flip: boolean, offsetsRight: number): Domain => ({
  ...domain, helix, forward: domain.forward !== flip, start: domain.start + offsetsRight, end: domain.end + offsetsRight,
  deletions: domain.deletions.map((offset) => offset + offsetsRight),
  insertions: domain.insertions.map(({ offset, length }) => ({ offset: offset + offsetsRight, length })),
});

export function placeStrands(
  design: Design, { strands, helicesViewOrder, from, to, extendHelices }: StrandsMove,
  ignored: ReadonlySet<Strand> = new Set(),
): MovedStrands | undefined {
  const groupName = design.helices.get(to.helix)?.group;
  if (groupName === undefined || strands.length === 0) return undefined;
  const newOrder = design.groups.get(groupName)!.helicesViewOrder;
  const position = new Map(helicesViewOrder.map((idx, i) => [idx, i]));
  const rowsDown = newOrder.indexOf(to.helix) - (position.get(from.helix) ?? NaN);
  const offsetsRight = to.offset - from.offset;
  const flip = to.forward !== from.forward;

  const longerHelices = new Map<number, Helix>();
  const moveDomain = (domain: Domain): Domain | undefined => {
    const idx = newOrder[position.get(domain.helix)! + rowsDown]!;
    const helix = longerHelices.get(idx) ?? design.helices.get(idx);
    if (!helix) return undefined;
    const forward = domain.forward !== flip;
    const [start, end] = [domain.start + offsetsRight, domain.end + offsetsRight];
    if (start < helix.minOffset || end > helix.maxOffset) {
      if (!extendHelices) return undefined;
      longerHelices.set(idx, {
        ...helix, minOffset: Math.min(helix.minOffset, start), maxOffset: Math.max(helix.maxOffset, end),
      });
    }
    if (domainsBetween(design, idx, forward, start, end).some(({ strand }) => !ignored.has(strand))) return undefined;
    return shiftedDomain(domain, idx, flip, offsetsRight);
  };

  const placed: Strand[] = [];
  for (const strand of strands) {
    const newDomains = new Map<Domain, Domain>();
    for (const domain of domainsOf(strand)) {
      const newDomain = moveDomain(domain);
      if (!newDomain) return undefined;
      newDomains.set(domain, newDomain);
    }
    const pieces = toPieces(strand).map(({ substrand, modifications }) =>
      ({ substrand: substrand.type === 'domain' ? newDomains.get(substrand)! : substrand, modifications }));
    // a domain that changes direction has its 5' end on the other side, so the strand goes through them backwards
    placed.push({ ...strand, ...joinPieces(flip ? pieces.reverse() : pieces) });
  }
  const helices = longerHelices.size === 0 ? design.helices : new Map([...design.helices, ...longerHelices]);
  return { strands: placed, helices };
}
