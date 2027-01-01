// Answers questions about a design. Answers about a whole design are computed once and remembered,
// which is safe because designs never change.

import {
  DEFAULT_GROUP_NAME, DEFAULT_MAX_OFFSET, WILDCARD,
  type Design, type Domain, type Geometry, type Grid, type GridPosition, type Helix, type HelixGroup, type Position3D, type Strand, type Substrand,
} from './design.ts';

/** Position of a base on a helix. */
export interface Address { readonly helix: number; readonly offset: number; readonly forward: boolean }

/** The way from one address to another. */
export interface AddressStep { readonly rowsDown: number; readonly offsetsRight: number; readonly flip: boolean }

/** One end of a domain. `offset` is that of the last base before the end. */
export interface DomainEnd extends Address { readonly is5p: boolean }

/** A domain, and where to find it: `strand.substrands[substrandIdx]`. */
export interface DomainInDesign {
  readonly domain: Domain;
  readonly strand: Strand;
  readonly substrandIdx: number;
}

export function remember<K extends object, V>(compute: (key: K) => V): (key: K) => V {
  const answers = new WeakMap<K, { readonly value: V }>();
  return (key) => {
    let answer = answers.get(key);
    if (!answer) answers.set(key, answer = { value: compute(key) });
    return answer.value;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// substrands

export function dnaLength(substrand: Substrand): number {
  if (substrand.type !== 'domain') return substrand.numBases;
  let length = substrand.end - substrand.start - substrand.deletions.length;
  for (const insertion of substrand.insertions) length += insertion.length;
  return length;
}

export const offset5p = (domain: Domain): number => domain.forward ? domain.start : domain.end - 1;
export const offset3p = (domain: Domain): number => domain.forward ? domain.end - 1 : domain.start;

/**
 * The offset of the base at index `idx` of a domain's DNA, as the Dart version finds it from the domain alone: the
 * letters of an insertion count toward the next offset, if there is one, and an index that falls on a deletion gives the
 * deleted offset.
 */
export function offsetOfDnaIndex(domain: Domain, idx: number): number {
  const extra = new Map(domain.insertions.map((i) => [i.offset, i.length])), gone = new Set(domain.deletions);
  const last = offset3p(domain);
  let offset = offset5p(domain);
  for (let at = 0; at < idx && offset !== last; offset += domain.forward ? 1 : -1) {
    if (!gone.has(offset)) at++;
    at += extra.get(offset) ?? 0;
  }
  return offset;
}

export const end5p = (domain: Domain): DomainEnd =>
  ({ helix: domain.helix, forward: domain.forward, offset: offset5p(domain), is5p: true });
export const end3p = (domain: Domain): DomainEnd =>
  ({ helix: domain.helix, forward: domain.forward, offset: offset3p(domain), is5p: false });

// ---------------------------------------------------------------------------------------------------------------------
// strands

export const domainsOf = (strand: Strand): Domain[] => strand.substrands.filter((ss) => ss.type === 'domain');

export function firstDomain(strand: Strand): Domain {
  return strand.substrands.find((ss) => ss.type === 'domain') ?? unreachable('strand has no domain');
}

export function lastDomain(strand: Strand): Domain {
  return strand.substrands.findLast((ss) => ss.type === 'domain') ?? unreachable('strand has no domain');
}

export const totalLength = (substrands: readonly Substrand[]): number =>
  substrands.reduce((length, ss) => length + dnaLength(ss), 0);

export const strandDnaLength = (strand: Strand): number => totalLength(strand.substrands);

/** Undefined if the strand has no DNA sequence. */
export function strandDnaSequence(strand: Strand): string | undefined {
  let sequence = '';
  for (const { dnaSequence } of strand.substrands) {
    if (dnaSequence === undefined) return undefined;
    sequence += dnaSequence;
  }
  return sequence;
}

/** Whether two consecutive substrands, or the two ends of a circular strand, are joined by a crossover. */
export const hasCrossover = (strand: Strand): boolean =>
  strand.circular ||
  strand.substrands.some((ss, i) => ss.type === 'domain' && strand.substrands[i + 1]?.type === 'domain');

/** Cuts the sequence, or adds wildcards at its end, to get the given length. */
export const fitSequence = (sequence: string, length: number): string =>
  sequence.slice(0, length).padEnd(length, WILDCARD);

// ---------------------------------------------------------------------------------------------------------------------
// designs

/** Whether the design has a scaffold. */
export const isOrigami = remember((design: Design): boolean => design.strands.some((strand) => strand.isScaffold));

/** Every domain on each helix, sorted by `start`. Every helix of the design has an entry. */
export const domainsByHelix = remember((design: Design): ReadonlyMap<number, readonly DomainInDesign[]> => {
  const byHelix = new Map<number, DomainInDesign[]>();
  for (const idx of design.helices.keys()) byHelix.set(idx, []);
  for (const strand of design.strands) {
    strand.substrands.forEach((domain, substrandIdx) => {
      if (domain.type === 'domain') byHelix.get(domain.helix)?.push({ domain, strand, substrandIdx });
    });
  }
  for (const domains of byHelix.values()) domains.sort((a, b) => a.domain.start - b.domain.start);
  return byHelix;
});

/**
 * The domain at this address, if any. This does not use `domainsByHelix`, because after each edit that would first
 * have to sort all domains again, which is much slower when many edits follow each other.
 */
export function domainAt(design: Design, { helix, offset, forward }: Address): DomainInDesign | undefined {
  for (const strand of design.strands) {
    for (const [substrandIdx, domain] of strand.substrands.entries()) {
      if (domain.type === 'domain' && domain.helix === helix && domain.forward === forward &&
        domain.start <= offset && offset < domain.end) return { domain, strand, substrandIdx };
    }
  }
  return undefined;
}

/**
 * The domains in this direction that have a base from `start` up to but not including `end`. The first call for a design
 * is slow, because it sorts all domains. After that it is fast, also if there are many domains on the helix.
 */
export function domainsBetween(
  design: Design, helix: number, forward: boolean, start: number, end: number,
): readonly DomainInDesign[] {
  const domains = domainsByHelix(design).get(helix) ?? [];
  // find how many domains start before `end`, by halving the range where the answer can be
  let [low, high] = [0, domains.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (domains[middle]!.domain.start < end) low = middle + 1;
    else high = middle;
  }
  const found: DomainInDesign[] = [];
  for (let i = low - 1; i >= 0; i--) {
    const { domain } = domains[i]!;
    if (domain.forward !== forward) continue;
    if (domain.end <= start) break; // domains do not overlap, so those further left also end before `start`
    found.push(domains[i]!);
  }
  return found;
}

/** The strands that have a base at one of these addresses, in the order of the design. */
export function strandsAt(design: Design, addresses: readonly Address[]): ReadonlySet<Strand> {
  const found = new Set(addresses.flatMap(({ helix, offset, forward }) =>
    domainsBetween(design, helix, forward, offset, offset + 1).map(({ strand }) => strand)));
  return new Set(design.strands.filter((strand) => found.has(strand)));
}

/** The domain with this end, if any. */
export function domainWithEnd(design: Design, end: DomainEnd): DomainInDesign | undefined {
  const found = domainAt(design, end);
  return found && (end.is5p ? offset5p(found.domain) : offset3p(found.domain)) === end.offset ? found : undefined;
}

/** The domain with this end, if the end is also where its strand ends: no crossover, loopout or extension there. */
export function domainWithStrandEnd(design: Design, end: DomainEnd): DomainInDesign | undefined {
  const found = domainWithEnd(design, end);
  if (!found || found.strand.circular) return undefined;
  return found.substrandIdx === (end.is5p ? 0 : found.strand.substrands.length - 1) ? found : undefined;
}

/**
 * Where to start the list of substrands of a circle instead, because it cannot end with a loopout: at a domain right
 * after a crossover. 0 if it is fine as it is, and undefined if there is no such domain.
 */
export function startOfCircle(substrands: readonly Substrand[]): number | undefined {
  if (substrands.at(-1)!.type !== 'loopout') return 0;
  const start = substrands.findLastIndex((ss, i) => i > 0 && ss.type === 'domain' && substrands[i - 1]!.type === 'domain');
  return start < 0 ? undefined : start;
}

/** Returns the same design if no strand changes. */
export function mapStrands(design: Design, change: (strand: Strand) => Strand): Design {
  const strands = design.strands.map(change);
  return strands.every((strand, i) => strand === design.strands[i]) ? design : { ...design, strands };
}

const DEFAULT_TICK_DISTANCES: Readonly<Record<Grid, number>> = { square: 8, hex: 7, honeycomb: 7, none: 8 };

/** The offsets of the major ticks of a helix in a group with this grid, from left to right. */
export function majorTicks(helix: Helix, grid: Grid): readonly number[] {
  if (helix.majorTicks) return [...helix.majorTicks].sort((a, b) => a - b);
  // As the Dart version: one distance that is not positive means the grid's default. (Of two or more, one that is not
  // positive would make the Dart version loop forever; here there are no ticks.)
  const given = helix.majorTickPeriodicDistances;
  const distances = given.length >= 2 || (given.length === 1 && given[0]! > 0) ? given : [DEFAULT_TICK_DISTANCES[grid]];
  const ticks: number[] = [];
  if (distances.some((distance) => distance <= 0)) return ticks;
  for (let tick = helix.majorTickStart, i = 0; tick <= helix.maxOffset; tick += distances[i++ % distances.length]!) ticks.push(tick);
  return ticks;
}

/** The idx of every helix in each group, in the order of `design.helices`. */
export const helixIdxsByGroup = remember((design: Design): ReadonlyMap<string, readonly number[]> => {
  const byGroup = new Map<string, number[]>();
  for (const name of design.groups.keys()) byGroup.set(name, []);
  for (const helix of design.helices.values()) byGroup.get(helix.group)?.push(helix.idx);
  return byGroup;
});

/** The group that all these strands are in. Undefined if they are in several, or on a helix that is not in the design. */
export function groupOfStrands(design: Design, strands: readonly Strand[]): HelixGroup | undefined {
  const helixIdxs = new Set(strands.flatMap(domainsOf).map((domain) => domain.helix));
  const [name, ...others] = new Set([...helixIdxs].map((idx) => design.helices.get(idx)?.group));
  return name === undefined || others.length > 0 ? undefined : design.groups.get(name);
}

/** The group, if the design has only one and nothing about it is special, so that a file need not mention groups. */
export function onlyDefaultGroup(design: Design): HelixGroup | undefined {
  const group = design.groups.size === 1 ? design.groups.get(DEFAULT_GROUP_NAME) : undefined;
  if (!group || group.geometry) return undefined;
  const { position: { x, y, z }, pitch, yaw, roll } = group;
  return [x, y, z, pitch, yaw, roll].every((value) => value === 0) ? group : undefined;
}

/** The `maxOffset` of helices that do not specify it: enough for every domain in the design. */
export function defaultMaxOffset(strands: readonly Strand[]): number {
  let max: number | undefined;
  for (const strand of strands) {
    for (const ss of strand.substrands) {
      if (ss.type === 'domain' && (max === undefined || ss.end > max)) max = ss.end;
    }
  }
  return max ?? DEFAULT_MAX_OFFSET;
}

/** The `minOffset` of each helix that does not specify it: 0, or less if a domain on the helix starts before 0. */
export function defaultMinOffsets(strands: readonly Strand[]): ReadonlyMap<number, number> {
  const mins = new Map<number, number>();
  for (const strand of strands) {
    for (const ss of strand.substrands) {
      if (ss.type === 'domain') mins.set(ss.helix, Math.min(mins.get(ss.helix) ?? 0, ss.start));
    }
  }
  return mins;
}

export function unreachable(message: string): never {
  throw new Error(`should be impossible: ${message}`);
}

/**
 * Where offset 0 of the helix is, in nanometers, within its group: its `position`, or else the place of its grid
 * position, at the height of its smallest offset.
 */
export function helixPosition(helix: Pick<Helix, 'position' | 'gridPosition' | 'minOffset'>, grid: Grid, geometry: Geometry): Position3D {
  if (helix.position) return helix.position;
  const { h, v } = helix.gridPosition!;
  const odd = (n: number): boolean => Math.abs(n % 2) === 1;
  const sin60 = Math.sin(Math.PI / 3), cos60 = Math.cos(Math.PI / 3);
  const [x, y] =
    grid === 'hex' ? [sin60 * h, v + (odd(h) ? cos60 : 0)]
    : grid === 'honeycomb' ? [sin60 * h, 1.5 * v + (!odd(h) && odd(v) ? 0.5 : odd(h) && !odd(v) ? cos60 : 0)]
    : [h, v];
  const distance = 2 * geometry.helixRadius + geometry.interHelixGap;
  return { x: x * distance, y: y * distance, z: helix.minOffset * geometry.risePerBasePair };
}

/**
 * The grid position nearest to a place within a group, in nanometers. The inverse of `helixPosition` for grids. Unlike the
 * Dart version, which rounds to a neighbor for some places on honeycomb and hex grids, it is always the nearest.
 */
export function nearestGridPosition({ x, y }: Position3D, grid: Exclude<Grid, 'none'>, geometry: Geometry): GridPosition {
  const distance = 2 * geometry.helixRadius + geometry.interHelixGap;
  // halves away from zero, as in Dart, so that the grid is the same on both sides of 0
  const round = (n: number): number => Math.sign(n) * Math.round(Math.abs(n)) || 0;
  const sin60 = Math.sin(Math.PI / 3);
  const guess = grid === 'square' ? { h: round(x / distance), v: round(y / distance) }
    : { h: round(x / distance / sin60), v: round(y / distance / (grid === 'hex' ? 1 : 1.5)) };
  if (grid === 'square') return guess;
  const away = (gridPosition: GridPosition) => {
    const at = helixPosition({ gridPosition, minOffset: 0 }, grid, geometry);
    return Math.hypot(at.x - x, at.y - y);
  };
  // the columns overlap, and every other one is lower, so that the nearest can be next to the guess
  let best = guess, nearest = away(guess);
  for (let h = guess.h - 1; h <= guess.h + 1; h++) {
    for (let v = guess.v - 1; v <= guess.v + 1; v++) {
      const d = away({ h, v });
      if (d < nearest - 1e-9) [best, nearest] = [{ h, v }, d];
    }
  }
  return best;
}
