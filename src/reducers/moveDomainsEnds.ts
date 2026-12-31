// Moving domains, and moving the ends of domains to make them longer or shorter.

import type { Design, Domain, Strand } from '../state/design.ts';
import { changeInStrand, removeInsertionsDeletions } from './insertionsDeletions.ts';
import { isSameAddress, shiftedDomain } from './moveStrands.ts';
import { domainsBetween, domainsByHelix, mapStrands, offset3p, offset5p, type Address, type DomainEnd } from '../state/queries.ts';

/**
 * Moves domains as far as `to` is from `from`, like moving whole strands, but the strands they are part of stay where
 * they are. `to` may be in another helix group, as long as the domains and `from` are in one group. Does nothing if a
 * domain would go outside its helix, or onto another domain that is not moving.
 */
export function moveDomains(design: Design, addresses: readonly Address[], from: Address, to: Address): Design {
  const moving = new Set(addresses.flatMap(({ helix, forward, offset }) =>
    domainsBetween(design, helix, forward, offset, offset + 1).map(({ domain }) => domain)));
  if (isSameAddress(from, to)) return design;
  const placed = placeDomains(design, moving, from, to);
  if (!placed?.fits) return design;
  const { newDomains } = placed;
  return mapStrands(design, (strand) => {
    if (!strand.substrands.some((ss) => ss.type === 'domain' && newDomains.has(ss))) return strand;
    return { ...strand, substrands: strand.substrands.map((ss) => ss.type === 'domain' ? newDomains.get(ss) ?? ss : ss) };
  });
}

/**
 * Where the domains go when moved as far as `to` is from `from`, and whether they fit there: whether they stay off the
 * domains that are not moving, and off each other. Undefined if there are none, they are in several groups, or one
 * would go past the last helix of the group or outside its helix.
 */
export function placeDomains(
  design: Design, moving: ReadonlySet<Domain>, from: Address, to: Address,
): { readonly newDomains: ReadonlyMap<Domain, Domain>; readonly fits: boolean } | undefined {
  const orderOf = (idx: number): readonly number[] | undefined => {
    const group = design.helices.get(idx)?.group;
    return group === undefined ? undefined : design.groups.get(group)?.helicesViewOrder;
  };
  const [oldOrder, newOrder] = [orderOf(from.helix), orderOf(to.helix)];
  if (moving.size === 0 || !oldOrder || !newOrder) return undefined;
  if ([...moving].some((domain) => orderOf(domain.helix) !== oldOrder)) return undefined;
  const rowsDown = newOrder.indexOf(to.helix) - oldOrder.indexOf(from.helix);
  const offsetsRight = to.offset - from.offset;
  const newDomains = new Map<Domain, Domain>();
  let fits = true;
  for (const domain of moving) {
    const idx = newOrder[oldOrder.indexOf(domain.helix) + rowsDown];
    const helix = idx === undefined ? undefined : design.helices.get(idx);
    if (idx === undefined || !helix) return undefined;
    const newDomain = shiftedDomain(domain, idx, to.forward !== from.forward, offsetsRight);
    const { forward, start, end } = newDomain;
    if (start < helix.minOffset || end > helix.maxOffset) return undefined;
    if (domainsBetween(design, idx, forward, start, end).some(({ domain: other }) => !moving.has(other))) fits = false;
    newDomains.set(domain, newDomain);
  }
  return { newDomains, fits: fits && !overlapAmongThemselves([...newDomains.values()]) };
}

type InsertionOrDeletion = Address & { readonly kind: 'insertion' | 'deletion' };

/**
 * Moves the ends of domains by `delta` offsets, which makes their domains longer or shorter. Each end stops where it
 * would meet another end on its helix, counting the ends that move with it, and a domain keeps at least one base.
 * Insertions and deletions that a moving end passes over are removed, also in the other direction, so that the two
 * strands still match. Unlike in the Dart version, those that it stops on stay.
 */
export function moveEnds(design: Design, ends: readonly DomainEnd[], delta: number): Design {
  if (delta === 0) return design;
  const places = new Map<Domain, { start: number; end: number; readonly strand: Strand }>();
  for (const { end, domain, strand, offset } of movedEnds(design, ends, delta)) {
    if (offset === end.offset) continue;
    const place = places.get(domain) ?? { start: domain.start, end: domain.end, strand };
    if (end.is5p === domain.forward) place.start = offset; // the end on the left of the helix
    else place.end = offset + 1;
    places.set(domain, place);
  }

  const newDomains = new Map<Domain, Partial<Domain>>();
  const removed: InsertionOrDeletion[] = [];
  for (const [domain, place] of places) {
    if (place.start >= place.end) continue; // only one end of a domain with one base moves, past the other end
    // Those that a moving end passed are gone. One that it stopped on stays, unless no base would be left.
    const isLeft = (offset: number): boolean => place.start <= offset && offset < place.end;
    const isEmpty = domain.deletions.filter(isLeft).length === place.end - place.start;
    const stays = (offset: number): boolean => isLeft(offset) && !(isEmpty &&
      ((place.start !== domain.start && offset === place.start) || (place.end !== domain.end && offset === place.end - 1)));
    const at = { helix: domain.helix, forward: !domain.forward }; // the opposite strand has no base to match a gone one
    for (const offset of domain.deletions) if (!stays(offset)) removed.push({ ...at, offset, kind: 'deletion' });
    for (const { offset } of domain.insertions) if (!stays(offset)) removed.push({ ...at, offset, kind: 'insertion' });
    newDomains.set(domain, {
      start: place.start, end: place.end,
      deletions: domain.deletions.filter(stays),
      insertions: domain.insertions.filter(({ offset }) => stays(offset)),
    });
  }
  if (newDomains.size === 0) return design;
  const changedStrands = new Set([...newDomains.keys()].map((domain) => places.get(domain)!.strand));
  const changed = mapStrands(design, (strand) =>
    changedStrands.has(strand) ? changeInStrand(strand, (domain) => newDomains.get(domain)) : strand);
  return removeInsertionsDeletions(changed, removed);
}

/** A moving end: where it is, and the offset it moves to, which may be where it is. */
export interface MovedEnd { readonly end: DomainEnd; readonly domain: Domain; readonly strand: Strand; readonly offset: number }

/** Where each end goes when moved by `delta`, as `moveEnds` moves them. Leaves out those that are not ends of domains. */
export function movedEnds(design: Design, ends: readonly DomainEnd[], delta: number): MovedEnd[] {
  const found = ends.flatMap((end) => {
    const at = domainsBetween(design, end.helix, end.forward, end.offset, end.offset + 1)[0];
    return at && (end.is5p ? offset5p : offset3p)(at.domain) === end.offset ? [{ end, ...at }] : [];
  });
  const selected = new Set(found.map(({ end }) => endKey(end.helix, end.forward, end.offset, end.is5p)));
  return found.map(({ end, domain, strand }) => ({
    end, domain, strand,
    offset: Math.min(Math.max(end.offset + delta, limit(design, end, selected, false)), limit(design, end, selected, true)),
  }));
}

function overlapAmongThemselves(domains: readonly Domain[]): boolean {
  const sorted = [...domains].sort((a, b) => a.helix - b.helix || Number(a.forward) - Number(b.forward) || a.start - b.start);
  return sorted.some((domain, i) => {
    const previous = sorted[i - 1];
    return previous?.helix === domain.helix && previous.forward === domain.forward && domain.start < previous.end;
  });
}

const endKey = (helix: number, forward: boolean, offset: number, is5p: boolean): string => `${helix} ${forward} ${offset} ${is5p}`;

/**
 * How far the end can go to the left, or to the right: up to the nearest end in the same direction on the helix that
 * does not move, or the end of the helix, leaving room for the ends that move with it and would end up in between. Both
 * ends of a domain with one base need room for one.
 */
function limit(design: Design, end: DomainEnd, selected: ReadonlySet<string>, toRight: boolean): number {
  const others = (domainsByHelix(design).get(end.helix) ?? [])
    .filter(({ domain }) => domain.forward === end.forward)
    .flatMap(({ domain }) => [{ offset: domain.start, is5p: domain.forward }, { offset: domain.end - 1, is5p: !domain.forward }])
    .filter(({ offset }) => toRight ? offset > end.offset : offset < end.offset);
  const isMoving = ({ offset, is5p }: { offset: number; is5p: boolean }): boolean =>
    selected.has(endKey(end.helix, end.forward, offset, is5p));
  const fixed = others.filter((other) => !isMoving(other)).map(({ offset }) => offset);
  const helix = design.helices.get(end.helix)!;
  const nearest = fixed.length > 0
    ? (toRight ? Math.min(...fixed) : Math.max(...fixed))
    : (toRight ? helix.maxOffset : helix.minOffset - 1);
  const between = others.filter((other) => isMoving(other) && (toRight ? other.offset < nearest : other.offset > nearest));
  const room = new Set(between.map(({ offset }) => offset)).size;
  return nearest + (toRight ? -1 - room : 1 + room);
}
