// Mirroring strands left to right, or top to bottom.

import type { Design, Domain } from '../state/design.ts';
import { joinPieces, toPieces } from '../state/pieces.ts';
import { domainsByHelix, domainsOf, mapStrands, strandsAt, type Address } from '../state/queries.ts';

/**
 * Mirrors strands within the smallest box around them: `horizontal` mirrors left to right, otherwise top to bottom,
 * in the order of helices of their group. By default the 5' end stays on the same helix as before (left to right), or
 * below or above the 3' end as before (top to bottom); `reversePolarity` swaps that. Each substrand keeps its DNA, as in
 * the Dart version, so the sequence of the strand changes when the order of its substrands does. Internal modifications stay
 * on their bases, unlike there. Helices get longer where the strands go past their ends, as in the Dart version. Does nothing if `reflectStrandsOrProblem` gives a problem.
 */
export function reflectStrands(design: Design, addresses: readonly Address[], horizontal: boolean, reversePolarity: boolean): Design {
  const result = reflectStrandsOrProblem(design, addresses, horizontal, reversePolarity);
  return typeof result === 'string' ? design : result;
}

/** The design with the strands mirrored, or why it cannot be done, to show to the user. */
export function reflectStrandsOrProblem(
  design: Design, addresses: readonly Address[], horizontal: boolean, reversePolarity: boolean,
): Design | string {
  const strands = strandsAt(design, addresses);
  const domains = [...strands].flatMap(domainsOf);
  const groups = new Set(domains.map((domain) => design.helices.get(domain.helix)!.group));
  if (strands.size === 0) return design;
  if (groups.size > 1) return `The strands must all be in the same helix group, but they are in ${[...groups].join(' and ')}.`;
  const order = design.groups.get([...groups][0]!)!.helicesViewOrder;

  let mirrorDomain: (domain: Domain) => Domain;
  // as in the Dart version: domains change direction unless the polarity is reversed, and the order of substrands is
  // reversed horizontally with the polarity, vertically without it
  const forwardChanges = !reversePolarity;
  const reverseOrder = horizontal === reversePolarity;
  if (horizontal) {
    const min = Math.min(...domains.map((d) => d.start));
    const max = Math.max(...domains.map((d) => d.end));
    // the base at `offset` goes to the base at the mirrored place
    const mirror = (offset: number): number => min + max - 1 - offset;
    mirrorDomain = (domain) => ({
      ...domain,
      start: min + max - domain.end,
      end: min + max - domain.start,
      deletions: domain.deletions.map(mirror).sort((a, b) => a - b),
      insertions: domain.insertions.map(({ offset, length }) => ({ offset: mirror(offset), length })).sort((a, b) => a.offset - b.offset),
    });
  } else {
    const rows = domains.map((d) => order.indexOf(d.helix));
    const [top, bottom] = [Math.min(...rows), Math.max(...rows)];
    mirrorDomain = (domain) => ({ ...domain, helix: order[top + bottom - order.indexOf(domain.helix)]! });
  }

  const mirrored = new Map([...strands].map((strand) => {
    const pieces = toPieces(strand).map(({ substrand: ss, modifications }) => ({
      substrand: ss.type === 'domain' ? { ...mirrorDomain(ss), forward: forwardChanges ? !ss.forward : ss.forward } : ss, modifications,
    }));
    if (reverseOrder) pieces.reverse();
    const fields = joinPieces(pieces);
    // a strand that is its own mirror image stays the same object, so that nothing changes
    return [strand, isSame(fields, joinPieces(toPieces(strand))) ? strand : { ...strand, ...fields }];
  }));

  const others = new Set(design.strands.filter((strand) => !strands.has(strand)));
  const overlaps = [...mirrored.values()].flatMap(domainsOf).some((domain, i, all) =>
    (domainsByHelix(design).get(domain.helix) ?? []).some(({ domain: other, strand }) => others.has(strand) && clash(domain, other)) ||
    all.some((other, j) => j > i && clash(domain, other)));
  if (overlaps) return 'The reflected strands would overlap other strands or each other.';
  const after = mapStrands(design, (strand) => mirrored.get(strand) ?? strand);
  return after === design ? design : { ...after, helices: extendHelices(design, [...mirrored.values()].flatMap(domainsOf)) };
}

/** The helices, made longer where these domains go past their ends. */
function extendHelices(design: Design, domains: readonly Domain[]): Design['helices'] {
  const helices = new Map(design.helices);
  for (const { helix: idx, start, end } of domains) {
    const helix = helices.get(idx)!;
    if (start < helix.minOffset || end > helix.maxOffset) {
      helices.set(idx, { ...helix, minOffset: Math.min(helix.minOffset, start), maxOffset: Math.max(helix.maxOffset, end) });
    }
  }
  return helices;
}

const isSame = (a: ReturnType<typeof joinPieces>, b: ReturnType<typeof joinPieces>): boolean =>
  JSON.stringify([a.substrands, [...a.modificationsInt]]) === JSON.stringify([b.substrands, [...b.modificationsInt]]);

const clash = (a: Domain, b: Domain): boolean => a.helix === b.helix && a.forward === b.forward && a.start < b.end && b.start < a.end;
