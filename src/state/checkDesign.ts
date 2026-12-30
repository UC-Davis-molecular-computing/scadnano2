// The rules that every design must follow.

import { IllegalDesignError, type Design, type Domain, type Strand } from './design.ts';
import { domainsByHelix, helixIdxsByGroup, strandDnaLength } from './queries.ts';

/** Throws an IllegalDesignError if the design breaks a rule. */
export function checkDesign(design: Design): void {
  for (const helix of design.helices.values()) {
    if (!design.groups.has(helix.group)) {
      throw new IllegalDesignError(`Helix ${helix.idx} has group "${helix.group}", which does not exist in the design. ` +
        `The groups are: ${[...design.groups.keys()].join(', ')}`);
    }
    if (helix.minOffset >= helix.maxOffset) {
      throw new IllegalDesignError(`Helix ${helix.idx} has min_offset = ${helix.minOffset}, ` +
        `which must be less than its max_offset = ${helix.maxOffset}`);
    }
  }
  for (const strand of design.strands) {
    checkStrand(strand);
    for (const ss of strand.substrands) if (ss.type === 'domain') checkDomainFitsHelix(design, ss);
  }
  checkOverlaps(design);
  checkGridPositions(design);
}

/** Checks the rules about a strand that do not depend on the rest of the design. */
export function checkStrand(strand: Strand): void {
  const { substrands } = strand;
  const fail = (message: string): never => {
    throw new IllegalDesignError(`${message}\nThe strand is: ${describeStrand(strand)}`);
  };
  if (!substrands.some((ss) => ss.type === 'domain')) fail('A strand must have at least one domain');
  substrands.forEach((ss, i) => {
    const isEnd = i === 0 || i === substrands.length - 1;
    const next = substrands[i + 1];
    if (ss.type === 'loopout') {
      if (isEnd) fail('A strand cannot start or end with a loopout');
      if (ss.numBases <= 0) fail(`The length of a loopout must be positive, but it is ${ss.numBases}`);
    }
    if (ss.type === 'extension') {
      if (strand.circular) fail('A circular strand cannot have an extension');
      if (!isEnd) fail('An extension must be at the start or end of a strand');
      if (ss.numBases < 0) fail(`The length of an extension cannot be negative, but it is ${ss.numBases}`);
    }
    if (next && ss.type !== 'domain' && next.type !== 'domain') {
      fail(`A strand cannot have two of these next to each other: ${ss.type} and ${next.type}`);
    }
  });
  const length = strandDnaLength(strand);
  for (const idx of strand.modificationsInt.keys()) {
    if (idx < 0 || idx >= length) fail(`There is an internal modification at base ${idx}, but the strand has ${length} bases`);
  }
}

function checkDomainFitsHelix(design: Design, domain: Domain): void {
  const helix = design.helices.get(domain.helix);
  if (!helix) {
    throw new IllegalDesignError(`${describeDomain(domain)} is on a helix that does not exist. ` +
      `The helices are: ${[...design.helices.keys()].join(', ')}`);
  }
  if (domain.start < helix.minOffset) {
    throw new IllegalDesignError(`${describeDomain(domain)} starts before the helix, ` +
      `which has min_offset = ${helix.minOffset}`);
  }
  if (domain.end > helix.maxOffset) {
    throw new IllegalDesignError(`${describeDomain(domain)} ends after the helix, ` +
      `which has max_offset = ${helix.maxOffset}`);
  }
}

function checkOverlaps(design: Design): void {
  for (const [idx, domains] of domainsByHelix(design)) {
    const previous: { forward?: Domain; reverse?: Domain } = {};
    for (const { domain } of domains) { // sorted by start
      const direction = domain.forward ? 'forward' : 'reverse';
      const other = previous[direction];
      if (other && domain.start < other.end) {
        throw new IllegalDesignError(`Two ${direction} domains overlap on helix ${idx}:\n` +
          `${describeDomain(other)}\n${describeDomain(domain)}`);
      }
      previous[direction] = domain;
    }
  }
}

function checkGridPositions(design: Design): void {
  for (const [name, idxs] of helixIdxsByGroup(design)) {
    if (design.groups.get(name)!.grid === 'none') continue;
    const used = new Map<string, number>();
    for (const idx of idxs) {
      const { gridPosition } = design.helices.get(idx)!;
      if (!gridPosition) {
        throw new IllegalDesignError(`Helix ${idx} must have a grid_position, because its group "${name}" has a grid`);
      }
      const key = `${gridPosition.h},${gridPosition.v}`;
      const other = used.get(key);
      if (other !== undefined) {
        throw new IllegalDesignError(`Helices ${other} and ${idx} are both at grid_position (${key}) in group "${name}"`);
      }
      used.set(key, idx);
    }
  }
}

export const describeDomain = (domain: Domain): string =>
  `${domain.name ?? 'Domain'}(helix=${domain.helix}, forward=${domain.forward}, start=${domain.start}, end=${domain.end})`;

const describeStrand = (strand: Strand): string => strand.substrands.map((ss) =>
  ss.type === 'domain' ? describeDomain(ss) : `${ss.type}(${ss.numBases})`).join(' - ');
