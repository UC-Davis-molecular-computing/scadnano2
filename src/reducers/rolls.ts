// Rolls of helices that point the backbone at crossovers toward the other helix.
//
// Angles are in degrees, clockwise, with 0 pointing up in the side view (to smaller y).

import type { Design, Domain, Geometry, Helix } from '../state/design.ts';
import { domainsBetween, domainsByHelix, helixPosition, offset3p, offset5p, type Address } from '../state/queries.ts';
import { baseCounter } from './insertionsDeletions.ts';

/**
 * `x mod 360`, in [0, 360]. As in Dart, 360 is added only to a negative remainder: adding it to every remainder would lose
 * its last bits, and the best angle in `averageAngle` can tie with another to the last bit.
 */
export const mod360 = (x: number): number => {
  const r = x % 360;
  return r < 0 ? r + 360 : r + 0;
};

export const geometryOf = (design: Design, helix: Helix): Geometry => design.groups.get(helix.group)!.geometry ?? design.geometry;

/** The direction from one helix to another in the side view. Helices in different groups are compared as if in one. */
function angleBetween(design: Design, from: Helix, to: Helix): number {
  const { grid } = design.groups.get(from.group)!;
  const geometry = geometryOf(design, from);
  const p1 = helixPosition(from, grid, geometry);
  const p2 = helixPosition(to, design.groups.get(to.group)!.grid, geometry);
  return mod360(Math.atan2(p2.x - p1.x, -(p2.y - p1.y)) * 180 / Math.PI);
}

/** The number of bases from offset `start` to `end`, both included, counting insertions and deletions on the helix. */
function basesBetween(design: Design, helix: number, start: number, end: number): number {
  const deletions = new Set<number>();
  const insertions = new Map<string, number>();
  for (const { domain } of domainsByHelix(design).get(helix) ?? []) {
    if (!(start < domain.end && domain.start <= end)) continue;
    for (const deletion of domain.deletions) if (start <= deletion && deletion <= end) deletions.add(deletion);
    for (const { offset, length } of domain.insertions) if (start <= offset && offset <= end) insertions.set(`${offset} ${length}`, length);
  }
  return end - start + 1 - deletions.size + [...insertions.values()].reduce((sum, length) => sum + length, 0);
}

/** The angle of the backbone of the forward strand at an offset, counting insertions and deletions from the smallest offset. */
export function rotationForward(design: Design, helix: Helix, offset: number): number {
  const bases = helix.minOffset < offset ? basesBetween(design, helix.idx, helix.minOffset, offset - 1)
    : helix.minOffset > offset ? -basesBetween(design, helix.idx, offset + 1, helix.minOffset) : 0;
  return mod360(helix.roll + 360 * bases / geometryOf(design, helix).basesPerTurn);
}

/**
 * The angle from the base that `rotationForward` gives at the right end of a domain to the last base there: an insertion
 * puts it further to the right, and with a deletion it is the one before.
 */
const rotationToLastBase = (design: Design, helix: Helix, domain: Domain): number =>
  360 * (baseCounter(domain)(domain.end - 1) - 1) / geometryOf(design, helix).basesPerTurn;

/** The angle of the backbone of the forward strand at the base at an end of a domain. */
export const angleAtEnd = (design: Design, helix: Helix, domain: Domain, is5p: boolean): number =>
  rotationForward(design, helix, is5p ? offset5p(domain) : offset3p(domain)) + (domain.forward === is5p ? 0 : rotationToLastBase(design, helix, domain));

/**
 * Turns a helix so that the backbone of its strand in the given direction points at the other helix at offset `anchor`.
 * Does nothing to a helix that does not exist or a helix pointing at itself.
 */
export function rollTowards(design: Design, idx: number, otherIdx: number, forward: boolean, anchor: number): Design {
  const helix = design.helices.get(idx);
  const other = design.helices.get(otherIdx);
  if (!helix || !other || idx === otherIdx) return design;
  let rotation = angleBetween(design, helix, other);
  if (!forward) rotation = mod360(rotation - geometryOf(design, helix).minorGrooveAngle);
  const domain = domainsBetween(design, idx, forward, anchor, anchor + 1)[0]?.domain;
  const toLast = domain && domain.start < anchor && anchor === domain.end - 1 ? rotationToLastBase(design, helix, domain) : 0;
  const roll = mod360(helix.roll + rotation - rotationForward(design, helix, anchor) - toLast);
  return roll === helix.roll ? design : { ...design, helices: new Map(design.helices).set(idx, { ...helix, roll }) };
}

/**
 * The crossovers of each helix to other helices of its group: the address on the helix, the idx of the other helix, and
 * the angle from the base at that offset to the one at the crossover.
 * A circular strand has a crossover between its last and first domains too.
 */
function crossovers(design: Design, idx: number): readonly (Address & { readonly other: number; readonly extra: number })[] {
  const helix = design.helices.get(idx)!, { group } = helix;
  const found: (Address & { readonly other: number; readonly extra: number })[] = [];
  // sorted by start, as in the Dart version: the best angle can tie with another to the last bit, and then the order of
  // the sums decides
  for (const { domain, strand, substrandIdx } of domainsByHelix(design).get(idx) ?? []) {
    const count = strand.substrands.length;
    const neighbor = (i: number) => strand.circular ? strand.substrands[(i + count) % count] : strand.substrands[i];
    const before = neighbor(substrandIdx - 1);
    const after = neighbor(substrandIdx + 1);
    const atRight = rotationToLastBase(design, helix, domain), [extra5p, extra3p] = domain.forward ? [0, atRight] : [atRight, 0];
    if (before?.type === 'domain') found.push({ helix: idx, forward: domain.forward, offset: offset5p(domain), other: before.helix, extra: extra5p });
    if (after?.type === 'domain') found.push({ helix: idx, forward: domain.forward, offset: offset3p(domain), other: after.helix, extra: extra3p });
  }
  return found.filter(({ other }) => other !== idx && design.helices.get(other)!.group === group);
}

/** The signed distance from angle `x` to angle `y`, in (-180, 180]. */
function angleDistance(x: number, y: number): number {
  const a = mod360(x - y);
  const b = mod360(y - x);
  return a < b ? -a : b;
}

/** The angle with the smallest sum of squared distances to the given angles. */
function averageAngle(angles: readonly number[]): number {
  const mean = angles.length === 0 ? 0 : angles.reduce((sum, a) => sum + a, 0) / angles.length;
  let best = 0;
  let bestDistance = Infinity;
  for (let n = 0; n < angles.length; n++) {
    const candidate = mean + 360 * n / angles.length;
    const distance = angles.reduce((sum, a) => sum + angleDistance(candidate, a) ** 2, 0);
    if (distance < bestDistance) [best, bestDistance] = [candidate, distance];
  }
  best = mod360(best);
  if (Math.abs(360 - best) < 1e-9) best = 0;
  return Math.sign(best) * Math.round(Math.abs(best) * 1e9) / 1e9;
}

/**
 * Turns each helix to make the backbone at its crossovers point, on average, toward the helices they go to. Only
 * crossovers to other helices in the same group count; helices without such crossovers stay as they are. The angle of the
 * backbone is counted as everywhere else, from the smallest offset of the helix and with its insertions and deletions. The
 * Dart and Python versions count from offset 0 without insertions and deletions.
 */
export function relaxRolls(design: Design, which: readonly number[] | 'all'): Design {
  const idxs = which === 'all' ? [...design.helices.keys()] : which.filter((idx) => design.helices.has(idx));
  const helices = new Map(design.helices);
  for (const idx of idxs) {
    const helix = design.helices.get(idx)!;
    const found = crossovers(design, idx);
    if (found.length === 0) continue;
    const geometry = geometryOf(design, helix);
    const adjusted = found.map(({ offset, forward, other, extra }) => {
      const backbone = mod360(rotationForward(design, helix, offset) + extra + (forward ? 0 : geometry.minorGrooveAngle));
      return backbone - angleBetween(design, helix, design.helices.get(other)!);
    });
    const roll = mod360(helix.roll + mod360(-averageAngle(adjusted)));
    if (roll !== helix.roll) helices.set(idx, { ...helix, roll });
  }
  return [...helices].every(([idx, helix]) => helix === design.helices.get(idx)) ? design : { ...design, helices };
}
