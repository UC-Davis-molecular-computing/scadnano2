import type { Design, Domain, Helix } from '../state/design.ts';
import { dnaLength, domainsByHelix, majorTicks } from '../state/queries.ts';
import { baseCounter } from './insertionsDeletions.ts';

/**
 * Removes all insertions and deletions, and instead makes the domains that have them longer or shorter. Domains to the
 * right of them move along if they have the same helix and direction. So do the major ticks and the end of the helix. For
 * example, if there are major ticks at 0, 8 and 16, and a deletion at 3, they go to 0, 7 and 15.
 */
export function inlineInsertionsDeletions(design: Design): Design {
  const newDomains = new Map<Domain, Domain>();
  const newHelices = new Map<number, Helix>();
  for (const [idx, inHelix] of domainsByHelix(design)) {
    const domains = inHelix.map(({ domain }) => domain);
    const added = addedBases(domains);
    if (added.size === 0) continue;
    let end = -Infinity;
    for (const forward of [true, false]) {
      let shift = 0;
      for (const domain of domains) { // sorted by start
        if (domain.forward !== forward) continue;
        const start = domain.start + shift;
        const length = dnaLength(domain);
        if (length === 0) return design; // a domain cannot be empty
        newDomains.set(domain, { ...domain, start, end: start + length, insertions: [], deletions: [] });
        shift += length - (domain.end - domain.start);
        end = Math.max(end, start + length);
      }
    }
    const helix = design.helices.get(idx)!;
    const changes = [...added].sort(([a], [b]) => a - b);
    let [shift, next] = [0, 0];
    const shiftAt = (offset: number): number => { // the offset cannot be less than in the previous call
      for (; next < changes.length && changes[next]![0] < offset; next++) shift += changes[next]![1];
      return shift;
    };
    const ticks = majorTicks(helix, design.groups.get(helix.group)!.grid).map((tick) => tick + shiftAt(tick));
    newHelices.set(idx, {
      ...helix,
      maxOffset: Math.max(end, helix.maxOffset + shiftAt(Infinity)),
      majorTicks: ticks.length === 0 ? helix.majorTicks : ticks,
    });
  }
  if (newDomains.size === 0) return design;
  return {
    ...design,
    helices: new Map([...design.helices, ...newHelices]),
    strands: design.strands.map((strand) => ({
      ...strand,
      substrands: strand.substrands.map((ss) => ss.type === 'domain' ? newDomains.get(ss) ?? ss : ss),
    })),
  };
}

/** How many bases the insertions and deletions add at each offset. If both directions have one, the larger number. */
function addedBases(domains: readonly Domain[]): ReadonlyMap<number, number> {
  const added = new Map<number, number>();
  for (const domain of domains) {
    const count = baseCounter(domain);
    for (const offset of [...domain.deletions, ...domain.insertions.map((insertion) => insertion.offset)]) {
      added.set(offset, Math.max(added.get(offset) ?? -1, count(offset) - 1));
    }
  }
  return added;
}
