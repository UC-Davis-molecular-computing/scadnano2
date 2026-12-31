// How strongly a staple binds to the scaffold, estimated from its DNA and from how far apart on the scaffold the parts are
// that it holds together.
//
// The model and its numbers are those of pyOrigamiBreak (https://github.com/douglaslab/pyOrigamiBreak), by Tural Aksel, Erik
// J. Navarro, Nicholas Fong and Shawn M. Douglas, described in "Design principles for accurate folding of DNA origami"
// (https://doi.org/10.1073/pnas.2406769121). Its license is in public/LICENSE-pyOrigamiBreak.txt. Differences:
// - where the DNA of the scaffold is not known, the average over all bases is taken. pyOrigamiBreak makes up random DNA.
// - a design can have several scaffolds. A staple that goes from one to another binds to the second as it did to the first.
// - the middle of a part is not rounded to a whole base

import type { Design, Domain, Strand } from '../state/design.ts';
import { dnaLength, domainsBetween, remember, strandDnaLength } from '../state/queries.ts';

/** In kcal/(mol K). */
const R = 8.31447 / 4184;
/** 50 °C, near which origamis fold. */
const TEMPERATURE = 273.15 + 50;
/** In mol/l. */
const SCAFFOLD = 10e-9, STAPLES = 100e-9, MAGNESIUM = 12.5e-3, TRIS = 40e-3;

/** The free energy in kcal/mol, from the enthalpy in kcal/mol and the entropy in cal/(mol K). */
const freeEnergy = (enthalpy: number, entropy: number): number => enthalpy - TEMPERATURE * entropy / 1000;

/** What it costs a staple to find the scaffold. */
const BINDING = -TEMPERATURE * R * Math.log(STAPLES - 0.5 * SCAFFOLD);

// for DNA in 1 M of salt, from SantaLucia and Hicks 2004, https://doi.org/10.1146/annurev.biophys.32.110601.141800
const INITIATION = freeEnergy(0.2, -5.7), TERMINAL_AT = freeEnergy(2.2, 6.9);
const NEIGHBORS: Readonly<Record<string, number>> = {
  AA: freeEnergy(-7.6, -21.3), AT: freeEnergy(-7.2, -20.4), TA: freeEnergy(-7.2, -21.3), CA: freeEnergy(-8.5, -22.7), GT: freeEnergy(-8.4, -22.4),
  CT: freeEnergy(-7.8, -21.0), GA: freeEnergy(-8.2, -22.2), CG: freeEnergy(-10.6, -27.2), GC: freeEnergy(-9.8, -24.4), GG: freeEnergy(-8.0, -19.9),
};
/** What the salt of the folding buffer changes for each pair of neighbors, from Dunn and others 2015, https://doi.org/10.1038/nature14860. */
const SALT = freeEnergy(0, 0.368 * Math.log(0.5 * TRIS + 3.3 * Math.sqrt(MAGNESIUM)));

const COMPLEMENT: Readonly<Record<string, string>> = { A: 'T', C: 'G', G: 'C', T: 'A' };
const BASES = Object.keys(COMPLEMENT);
const average = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
/** The bases that a letter of a sequence can stand for: any, unless it is one of the four. */
const possible = (letter: string): readonly string[] => letter in COMPLEMENT ? [letter] : BASES;
const LETTERS = [...BASES, '?'];
/** For each two letters in a row, from 5' to 3'. */
const STACKS: ReadonlyMap<string, number> = new Map(LETTERS.flatMap((a) => LETTERS.map((b) => [a + b, SALT + average(
  possible(a).flatMap((x) => possible(b).map((y) => NEIGHBORS[x + y] ?? NEIGHBORS[COMPLEMENT[y]! + COMPLEMENT[x]!]!)),
)] as const)));
const atEnd = (letter: string): number => average(possible(letter).map((x) => x === 'A' || x === 'T' ? TERMINAL_AT : 0));

/** What it costs to bring two places of the scaffold together that are this many bases apart, from the same paper by Dunn and others. */
function loopEnergy(bases: number): number {
  // the mean square distance of the ends of a flexible chain, in nm², with the length of a base and the persistence length in nm
  const contour = 0.6 * bases, persistence = 0.9;
  const square = 2 * persistence * contour * (1 - persistence / contour * (1 - Math.exp(-contour / persistence)));
  // how concentrated one end is near the other, in mol/l
  const concentration = (3 / (2 * Math.PI * square * 1e-18)) ** 1.5 / 6.02e23 / 1000;
  return -TEMPERATURE * R * Math.log(concentration);
}

/** For each offset of a domain from 5' to 3', how many of its bases come before it, and at the end the number of all. */
const basesBefore = remember((domain: Domain): Int32Array => {
  const n = domain.end - domain.start, before = new Int32Array(n + 1), counts = new Int32Array(n).fill(1);
  const at = (offset: number) => domain.forward ? offset - domain.start : domain.end - 1 - offset;
  for (const offset of domain.deletions) counts[at(offset)] = 0;
  for (const { offset, length } of domain.insertions) counts[at(offset)]! += length;
  for (let i = 0; i < n; i++) before[i + 1] = before[i]! + counts[i]!;
  return before;
});

const scaffoldBases = remember((scaffold: Strand) => {
  /** Where each substrand starts. */
  const starts: number[] = [];
  let letters = '', length = 0;
  for (const ss of scaffold.substrands) {
    starts.push(length);
    length += dnaLength(ss);
    letters += (ss.dnaSequence ?? '').toUpperCase().padEnd(dnaLength(ss), '?');
  }
  return { starts, letters, length };
});

/** Bases of a staple in a row that bind to bases of a scaffold in a row, without a crossover of either strand. */
interface Part {
  /** From the 5' end of the staple. */
  readonly start: number;
  end: number;
  readonly scaffold: Strand;
  /** Where on the scaffold the base at `start` binds. The next one binds one base before it. */
  readonly position: number;
}

/**
 * For a strand, the negative logarithm of the probability that a piece of it is bound, given the number of bases of the
 * strand before the piece, and the length of the piece. A piece of a circular strand can go past the end. The sum over all
 * staples is what should be as small as possible. Undefined if the strand does not bind to a scaffold.
 */
export function unboundness(design: Design, strand: Strand): ((start: number, length: number) => number) | undefined {
  const length = strandDnaLength(strand), parts: Part[] = [];
  /** The base of the scaffold that each base of the strand binds to. Two neighbors bind as strongly as their complements do, so these are enough. */
  const letters: string[] = new Array(length).fill('?');
  let first = 0;
  for (const domain of strand.substrands) {
    if (domain.type === 'domain') {
      const own = basesBefore(domain), { helix, forward, start, end } = domain, found: Part[] = [];
      for (const { domain: other, strand: scaffold, substrandIdx } of domainsBetween(design, helix, !forward, start, end)) {
        if (!scaffold.isScaffold || scaffold === strand) continue;
        const theirs = basesBefore(other), { starts, letters: dna } = scaffoldBases(scaffold);
        const left = Math.max(start, other.start), right = Math.min(end, other.end);
        let part: Part | undefined;
        for (let k = 0; k < right - left; k++) {
          const offset = forward ? left + k : right - 1 - k;
          const i = forward ? offset - start : end - 1 - offset, j = forward ? other.end - 1 - offset : offset - other.start;
          const n = own[i + 1]! - own[i]!;
          // an insertion or deletion of only one of the two strands: the bases there are not bound
          if (n !== theirs[j + 1]! - theirs[j]!) { part = undefined; continue; }
          if (n === 0) continue;
          const at = first + own[i]!, position = starts[substrandIdx]! + theirs[j + 1]! - 1;
          for (let b = 0; b < n; b++) {
            const letter = dna[position - b]!;
            if (letter in COMPLEMENT) letters[at + b] = letter;
          }
          if (!part) found.push(part = { start: at, end: at, scaffold, position });
          part.end = at + n;
        }
      }
      parts.push(...found.sort((a, b) => a.start - b.start));
    }
    first += dnaLength(domain);
  }
  if (parts.length === 0) return undefined;

  // twice around, for the pieces that go past the end of a circular strand
  if (strand.circular) parts.push(...parts.map((part) => ({ ...part, start: part.start + length, end: part.end + length })));
  const total = strand.circular ? 2 * length : length, letterAt = (i: number) => letters[i % length]!;
  /** Of the neighbors up to each base. */
  const stacked = new Float64Array(total);
  for (let i = 1; i < total; i++) stacked[i] = stacked[i - 1]! + STACKS.get(letterAt(i) + letterAt(i - 1))!; // the scaffold runs the other way
  /** The first part that ends after each base. */
  const firstPart = new Int32Array(total);
  for (let i = 0, p = 0; i < total; i++) {
    while (p < parts.length && parts[p]!.end <= i) p++;
    firstPart[i] = p;
  }

  return (from, pieceLength) => {
    const to = from + pieceLength;
    let energy = BINDING, before: { readonly scaffold: Strand; readonly middle: number } | undefined;
    for (let p = firstPart[from]!; p < parts.length && parts[p]!.start < to; p++) {
      const { start, end, scaffold, position } = parts[p]!, left = Math.max(start, from), last = Math.min(end, to) - 1;
      energy += INITIATION + stacked[last]! - stacked[left]! + atEnd(letterAt(left)) + (last > left ? atEnd(letterAt(last)) : 0);
      const middle = position - (left + last) / 2 + start;
      if (before?.scaffold === scaffold) {
        const apart = Math.abs(middle - before.middle);
        energy += loopEnergy(scaffold.circular ? Math.min(apart, scaffoldBases(scaffold).length - apart) : apart);
      } else if (before) energy += BINDING;
      before = { scaffold, middle };
    }
    // -ln(e^-x / (1 + e^-x)), which is x where e^x would be too large
    const x = energy / (R * TEMPERATURE);
    return x > 500 ? x : Math.log1p(Math.exp(x));
  };
}
