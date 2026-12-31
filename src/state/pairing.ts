// Which bases of a design pair up, and where DNA or domain names don't match, found as the Dart version finds them.

import { WILDCARD, type Design, type Domain } from './design.ts';
import { domainsByHelix, remember, strandDnaSequence } from './queries.ts';

/** The DNA of each offset of a domain, from its 5' end: none at a deletion, more than one letter at an insertion. */
export function dnaByOffset(domain: Domain): { offset: number; letters: string }[] {
  const extra = new Map(domain.insertions.map((i) => [i.offset, i.length])), gone = new Set(domain.deletions), seq = domain.dnaSequence ?? '';
  const result: { offset: number; letters: string }[] = [];
  let at = 0;
  for (let k = 0; k < domain.end - domain.start; k++) {
    const offset = domain.forward ? domain.start + k : domain.end - 1 - k;
    const count = gone.has(offset) ? 0 : 1 + (extra.get(offset) ?? 0);
    result.push({ offset, letters: seq.slice(at, at += count) });
  }
  return result;
}

const lettersByOffset = remember((domain: Domain): ReadonlyMap<number, string> =>
  new Map(dnaByOffset(domain).map(({ offset, letters }) => [offset, letters])));

/** The letters of a domain at an offset, or undefined if it has no DNA. */
const lettersAt = (domain: Domain, offset: number): string | undefined =>
  domain.dnaSequence === undefined ? undefined : lettersByOffset(domain).get(offset);

/** The pairs of a forward and a reverse domain on a helix that overlap, by the start of the forward one, then the reverse one. */
export function overlappingDomains(design: Design, helix: number): [Domain, Domain][] {
  const domains = domainsByHelix(design).get(helix) ?? [];
  const forward = domains.filter((d) => d.domain.forward).map((d) => d.domain);
  const reverse = domains.filter((d) => !d.domain.forward).map((d) => d.domain);
  const pairs: [Domain, Domain][] = [];
  for (const f of forward) for (const r of reverse) if (f.start < r.end && r.start < f.end) pairs.push([f, r]);
  return pairs;
}

const COMPLEMENT: Record<string, string> = { A: 'T', T: 'A', C: 'G', G: 'C' };

/** Whether `a` read 5' to 3' pairs with `b` read 3' to 5'. Case doesn't matter, and the wildcard pairs with anything. */
function reverseComplementary(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!.toUpperCase(), y = b[b.length - 1 - i]!.toUpperCase();
    if (x !== WILDCARD && y !== WILDCARD && COMPLEMENT[x] !== y) return false;
  }
  return true;
}

function findBasePairs(design: Design, allowMismatches: boolean): ReadonlyMap<number, readonly number[]> {
  const pairs = new Map<number, number[]>();
  for (const helix of design.helices.keys()) {
    const offsets: number[] = [];
    for (const [f, r] of overlappingDomains(design, helix)) {
      for (let offset = Math.max(f.start, r.start); offset < Math.min(f.end, r.end); offset++) {
        if (f.deletions.includes(offset) || r.deletions.includes(offset)) continue;
        const a = lettersAt(f, offset), b = lettersAt(r, offset);
        // bases that are not known yet pair
        if (allowMismatches || a === undefined || b === undefined || a === WILDCARD || b === WILDCARD ||
          reverseComplementary(a, b)) offsets.push(offset);
      }
    }
    if (offsets.length > 0) pairs.set(helix, offsets);
  }
  return pairs;
}

const basePairsOnly = remember((design: Design) => findBasePairs(design, false));
const basePairsAll = remember((design: Design) => findBasePairs(design, true));

/** The offsets of each helix where a forward and a reverse domain pair; only those whose DNA pairs unless `withMismatches`. */
export const basePairs = (design: Design, withMismatches: boolean): ReadonlyMap<number, readonly number[]> =>
  withMismatches ? basePairsAll(design) : basePairsOnly(design);

/**
 * The offsets where the DNA of a domain doesn't pair with the domain across from it, for domains of strands with DNA. Only
 * A-T and C-G pair, in the same case, and other symbols, such as the wildcard, only with the same symbol, as in the
 * Dart version. An offset where only one has a deletion, or insertions of different lengths, is a mismatch too.
 */
export const dnaMismatches = remember((design: Design): ReadonlyMap<Domain, readonly number[]> => {
  const result = new Map<Domain, number[]>();
  const pair = (c: string): string => ({ A: 'T', T: 'A', C: 'G', G: 'C', a: 't', t: 'a', c: 'g', g: 'c' } as Record<string, string>)[c] ?? c;
  for (const [helix, inHelix] of domainsByHelix(design)) {
    // found once for the helix, which can have hundreds of domains
    const across = new Map<Domain, Domain[]>(inHelix.map(({ domain }) => [domain, []]));
    for (const [f, r] of overlappingDomains(design, helix)) {
      across.get(f)!.push(r);
      across.get(r)!.push(f);
    }
    for (const { domain, strand } of inHelix) {
      if (strandDnaSequence(strand) === undefined) continue;
      const offsets: number[] = [];
      for (const other of across.get(domain)!) {
        if (other.dnaSequence === undefined) continue;
        for (let offset = Math.max(domain.start, other.start); offset < Math.min(domain.end, other.end); offset++) {
          if (domain.deletions.includes(offset)) continue;
          const length = (d: Domain) => d.insertions.find((i) => i.offset === offset)?.length;
          if (other.deletions.includes(offset) || length(domain) !== length(other)) { offsets.push(offset); continue; }
          const a = lettersAt(domain, offset)!, b = lettersAt(other, offset)!;
          for (let i = 0; i < a.length; i++) {
            if (a[i] !== pair(b[b.length - 1 - i]!)) { offsets.push(offset); break; }
          }
        }
      }
      if (offsets.length > 0) result.set(domain, offsets.sort((x, y) => x - y));
    }
  }
  return result;
});

/**
 * The overlapping forward and reverse domains of each helix, both named, that don't start and end together, or whose
 * names don't complement each other as "a" and "a*" do.
 */
export const domainNameMismatches = remember((design: Design): ReadonlyMap<number, readonly [Domain, Domain][]> => {
  const result = new Map<number, [Domain, Domain][]>();
  for (const helix of design.helices.keys()) {
    const mismatches = overlappingDomains(design, helix).filter(([f, r]) => {
      if (f.name === undefined || r.name === undefined) return false;
      const [short, long] = f.name.length > r.name.length ? [r.name, f.name] : [f.name, r.name];
      return f.start !== r.start || f.end !== r.end || short + '*' !== long;
    });
    if (mismatches.length > 0) result.set(helix, mismatches);
  }
  return result;
});
