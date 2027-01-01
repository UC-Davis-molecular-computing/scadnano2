// Assigning and removing DNA sequences, and naming domains after the domains bound to them.

import { WILDCARD, type Design, type Domain, type Strand, type Substrand } from '../state/design.ts';
import { assignSequence } from '../state/createDesign.ts';
import { baseCounter } from './insertionsDeletions.ts';
import { dnaLength, domainsBetween, domainsOf, mapStrands, strandsAt, type Address } from '../state/queries.ts';

export interface DnaAssignment {
  /** Any base of the strand. */
  readonly strand: Address;
  /** Spaces are left out, letters made upper case. Cut or filled with wildcards at the 3' end to fit the strand. */
  readonly sequence: string;
  /** Also gives strands bound to it the complementary DNA where they are bound. */
  readonly assignComplements: boolean;
  /** With `assignComplements`, refuses to change a base that a bound strand already has, instead of changing it. */
  readonly keepBoundSequences: boolean;
}

/** Undefined if the sequence has only the letters A, C, G and T, in upper or lower case, and spaces. */
export function dnaSequenceProblem(sequence: string): string | undefined {
  const bases = sequence.replace(/\s+/g, '');
  if (bases === '') return 'The DNA sequence is empty.';
  const other = bases.match(/[^acgt?]/i)?.[0] ?? bases.match(/\?/)?.[0];
  return other === undefined ? undefined : `The DNA sequence can only have A, C, G and T, but it has ${other}.`;
}

/** Assigns a DNA sequence to a strand. Does nothing if `assignDnaOrProblem` gives a problem. */
export function assignDna(design: Design, assignment: DnaAssignment): Design {
  const result = assignDnaOrProblem(design, assignment);
  return typeof result === 'string' ? design : result;
}

/** The design with the DNA assigned, or why it cannot be done, to show to the user. */
export function assignDnaOrProblem(design: Design, assignment: DnaAssignment): Design | string {
  const found = domainsBetween(design, assignment.strand.helix, assignment.strand.forward,
    assignment.strand.offset, assignment.strand.offset + 1)[0];
  if (!found) return 'There is no strand there.';
  const sequence = assignment.sequence.replace(/\s+/g, '').toUpperCase();
  if (!/^[ACGT?]+$/.test(sequence)) return dnaSequenceProblem(sequence) ?? 'The DNA sequence can only have A, C, G, T and ?.';
  const strand = found.strand;
  const withDna: Strand = { ...strand, substrands: assignSequence(strand.substrands, sequence) };
  const changed = new Map<Strand, Strand>([[strand, withDna]]);
  if (assignment.assignComplements) {
    for (const other of boundStrands(design, strand)) {
      const to = other === strand ? withDna : other;
      // a strand bound to itself keeps the assigned bases, and gets complements only where it has wildcards
      const result = withComplement(to, withDna, other === strand ? 'wildcards' : assignment.keepBoundSequences ? 'keep' : 'replace');
      if (typeof result === 'string') return result;
      changed.set(other, result);
    }
  }
  return replaceStrands(design, changed);
}

/**
 * Gives each strand the complement of the DNA of the strands bound to it, where they are bound. If two of the strands are
 * bound to each other, the one that comes first in the design keeps its bases, and gets complements only where it has
 * wildcards. So does a strand bound to itself. Does nothing if `complementsFromBoundStrandsOrProblem` gives a problem.
 */
export function assignDnaComplementsFromBoundStrands(design: Design, strands: readonly Address[]): Design {
  const result = complementsFromBoundStrandsOrProblem(design, strands);
  return typeof result === 'string' ? design : result;
}

/** The design with the complements assigned, or why it cannot be done, to show to the user. */
export function complementsFromBoundStrandsOrProblem(design: Design, strands: readonly Address[]): Design | string {
  const changed = new Map<Strand, Strand>();
  // those that did not get their complements yet, in the order of the design
  const waiting = new Set(strandsAt(design, strands));
  for (const strand of waiting) {
    let to = strand;
    for (const bound of boundStrands(design, strand)) {
      const from = bound === strand ? to : changed.get(bound) ?? bound;
      if (from.substrands[0]!.dnaSequence === undefined) continue;
      const result = withComplement(to, from, waiting.has(bound) ? 'wildcards' : 'replace');
      if (typeof result === 'string') return result;
      to = result;
    }
    if (to !== strand) changed.set(strand, to);
    waiting.delete(strand);
  }
  return replaceStrands(design, changed);
}

/** Removes the DNA of the strands, and with `alsoBound`, of the strands bound to them. */
export function removeDna(design: Design, strands: readonly Address[], alsoBound: boolean): Design {
  const found = [...strandsAt(design, strands)];
  const all = alsoBound ? new Set([...found, ...found.flatMap((strand) => boundStrands(design, strand))]) : new Set(found);
  return mapStrands(design, (strand) => all.has(strand) ? withoutDna(strand) : strand);
}

export const removeAllDna = (design: Design): Design => mapStrands(design, withoutDna);

function withoutDna(strand: Strand): Strand {
  if (strand.substrands.every((ss) => ss.dnaSequence === undefined)) return strand;
  return { ...strand, substrands: strand.substrands.map(({ dnaSequence: _, ...ss }) => ss as Substrand) };
}

/**
 * Names the domains of the strands after the domains bound to them that have a name and the same start and end:
 * `a` for one named `a*`, and `a*` for one named `a`.
 */
export function assignDomainNameComplementsFromBoundStrands(design: Design, strands: readonly Address[]): Design {
  return nameAfterBound(design, [...strandsAt(design, strands)].flatMap(domainsOf));
}

/** Like `assignDomainNameComplementsFromBoundStrands`, for these domains only. */
export function assignDomainNameComplementsFromBoundDomains(design: Design, domains: readonly Address[]): Design {
  return nameAfterBound(design, [...new Set(domains.flatMap(({ helix, forward, offset }) =>
    domainsBetween(design, helix, forward, offset, offset + 1).map(({ domain }) => domain)))]);
}

export const complementName = (name: string): string => name.endsWith('*') ? name.slice(0, -1) : `${name}*`;

function nameAfterBound(design: Design, domains: readonly Domain[]): Design {
  const names = new Map<Domain, string>();
  // a domain that gave its name to another does not get a name itself, so two selected domains do not swap names
  const givers = new Set<Domain>();
  for (const domain of domains) {
    if (givers.has(domain)) continue;
    const giver = domainsBetween(design, domain.helix, !domain.forward, domain.start, domain.end).map((at) => at.domain)
      .find((other) => other.start === domain.start && other.end === domain.end && other.name !== undefined);
    if (!giver) continue;
    givers.add(giver);
    const name = complementName(giver.name!);
    if (name !== domain.name) names.set(domain, name);
  }
  if (names.size === 0) return design;
  return mapStrands(design, (strand) => {
    if (!strand.substrands.some((ss) => ss.type === 'domain' && names.has(ss))) return strand;
    return { ...strand, substrands: strand.substrands.map((ss) => ss.type === 'domain' && names.has(ss) ? { ...ss, name: names.get(ss)! } : ss) };
  });
}

// ---------------------------------------------------------------------------------------------------------------------

/** The strands with a domain bound to one of the strand's domains, maybe the strand itself. */
function boundStrands(design: Design, strand: Strand): Strand[] {
  const bound = new Set<Strand>();
  for (const ss of strand.substrands) {
    if (ss.type !== 'domain') continue;
    for (const other of domainsBetween(design, ss.helix, !ss.forward, ss.start, ss.end)) bound.add(other.strand);
  }
  return [...bound];
}

function replaceStrands(design: Design, changed: ReadonlyMap<Strand, Strand>): Design {
  const isSame = [...changed].every(([old, strand]) => old === strand ||
    old.substrands.every((ss, i) => ss.dnaSequence === strand.substrands[i]!.dnaSequence));
  return isSame ? design : mapStrands(design, (strand) => changed.get(strand) ?? strand);
}

const COMPLEMENTS: Readonly<Record<string, string>> = { A: 'T', C: 'G', G: 'C', T: 'A', a: 't', c: 'g', g: 'c', t: 'a' };
const complement = (bases: string): string => [...bases].map((base) => COMPLEMENTS[base] ?? base).join('');

/** The bases of a domain at each offset from its start to its end, from left to right on the helix; '' at a deletion. */
function basesByOffset(domain: Domain, sequence: string): string[] {
  const leftToRight = domain.forward ? sequence : [...sequence].reverse().join('');
  const count = baseCounter(domain);
  const bases: string[] = [];
  let i = 0;
  for (let offset = domain.start; offset < domain.end; offset++) {
    const length = count(offset);
    bases.push(leftToRight.slice(i, i + length));
    i += length;
  }
  return bases;
}

/**
 * `to` with the complement of the DNA of `from` where they are bound. Where both have a base, the complement replaces it,
 * or with `keep`, a different base is a problem, or with `wildcards`, the base stays. Also a problem if insertions or
 * deletions do not match where they are bound.
 */
function withComplement(to: Strand, from: Strand, how: 'replace' | 'keep' | 'wildcards'): Strand | string {
  let problem: string | undefined;
  const substrands = to.substrands.map((ss) => {
    if (ss.type !== 'domain' || problem) return ss;
    const bound = domainsOf(from).filter((other) => other.helix === ss.helix && other.forward !== ss.forward &&
      Math.max(ss.start, other.start) < Math.min(ss.end, other.end));
    if (bound.length === 0) return ss;
    const bases = basesByOffset(ss, ss.dnaSequence ?? WILDCARD.repeat(dnaLength(ss)));
    let isChanged = false;
    for (const other of bound) {
      const [start, end] = [Math.max(ss.start, other.start), Math.min(ss.end, other.end)];
      const otherBases = basesByOffset(other, other.dnaSequence!);
      for (let offset = start; offset < end; offset++) {
        const [i, j] = [offset - ss.start, offset - other.start];
        const paired = complement(otherBases[j]!);
        if (paired.length !== bases[i]!.length) {
          problem = `The DNA cannot be complemented, because there is an insertion or deletion on only one of two bound ` +
            `strands, or insertions of different lengths, at helix ${ss.helix}, offset ${offset}.`;
          return ss;
        }
        const merged = [...paired].map((base, k) => {
          const had = bases[i]![k]!;
          if (base === WILDCARD || (how === 'wildcards' && had !== WILDCARD)) return had;
          if (how === 'keep' && had !== WILDCARD && had !== base) {
            problem ??= `This would change the DNA of a bound strand at helix ${ss.helix}, offset ${offset}, from ${had} to ${base}.`;
          }
          return base;
        }).join('');
        if (merged !== bases[i]) [bases[i], isChanged] = [merged, true];
      }
    }
    if (!isChanged && ss.dnaSequence !== undefined) return ss;
    const leftToRight = bases.join('');
    return { ...ss, dnaSequence: ss.forward ? leftToRight : [...leftToRight].reverse().join('') };
  });
  if (problem) return problem;
  if (substrands.every((ss, i) => ss === to.substrands[i])) return to;
  // if `to` had no DNA, the bases that are not bound get wildcards
  return { ...to, substrands: substrands.map((ss) => ss.dnaSequence !== undefined ? ss : { ...ss, dnaSequence: WILDCARD.repeat(dnaLength(ss)) }) };
}
