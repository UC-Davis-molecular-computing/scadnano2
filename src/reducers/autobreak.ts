// Cutting long staples into shorter ones, for example those that autostaple makes.
//
// The method is that of cadnano2 (https://github.com/douglaslab/cadnano2, plugins/autobreak), by Shawn Douglas, Nick Conway,
// Jonathan deWerd and others: the places where a staple may be cut are the nodes of a graph, two of them are joined if the
// piece between them has an allowed length, and the shortest path, by how far the lengths are from the target length, gives
// the cuts. Its license is in public/LICENSE-cadnano2.txt. Differences:
// - all pieces have a length between the minimum and the maximum, including those two. cadnano2 leaves out the minimum, and
//   can go past the maximum next to a crossover, and with circular staples.
// - staples that already have a good length can stay as they are
// - the target length can be chosen. The dialog of cadnano2 has a field for it, but always uses 35.
// - of several best solutions, it takes one with more even lengths
// - domains with insertions can be cut too, though not next to an insertion or deletion
//
// Instead of by the lengths, the pieces can be chosen by how strongly they bind to the scaffold, as in pyOrigamiBreak; see
// stapleEnergy.ts. That program also cuts at crossovers, which this one does not. It then has to look for a good combination
// of the solutions for all staples; without such cuts, the best solution for each staple is the best for the design.

import type { Color, Design, Strand } from '../state/design.ts';
import { dnaLength, domainsOf, end5p, strandDnaLength, type Address } from '../state/queries.ts';
import { unboundness } from './stapleEnergy.ts';
import { nick } from './strands.ts';

/** All in bases. */
export interface AutobreakOptions {
  readonly targetLength: number;
  readonly minLength: number;
  readonly maxLength: number;
  /** Between a cut and the nearest crossover, loopout or extension. */
  readonly minDistanceToCrossover: number;
  /** Makes the staples bind to the scaffold as strongly as possible, whatever `targetLength` is. A strand that does not bind to a scaffold is cut by its length. */
  readonly thermodynamic?: boolean;
}

/** A place for a nick, as in `nick`. */
interface Cut extends Address {
  /** The number of bases of the strand before it. */
  readonly position: number;
}

/** How bad some pieces are: the sums of the distances of their lengths from the target, and of the squares of those, which decide ties. With `thermodynamic`, only `sum` is used. */
interface Cost { readonly sum: number; readonly squares: number }
/** Of the piece that starts after this many bases of the strand. */
type PieceCost = (start: number, length: number) => Cost;
const isLess = (a: Cost, b: Cost): boolean => a.sum < b.sum || (a.sum === b.sum && a.squares < b.squares);

/** Does nothing to staples that can't be cut into pieces with allowed lengths. `which` has an address on each strand to cut. */
export function autobreak(design: Design, which: readonly Address[] | 'staples', options: AutobreakOptions, nextStapleColor: () => Color): Design {
  return autobreakWithProblems(design, which, options, nextStapleColor).design;
}

/** Also gives the strands that are too long, or circular, but can't be cut into pieces with allowed lengths. */
export function autobreakWithProblems(
  design: Design, which: readonly Address[] | 'staples', options: AutobreakOptions, nextStapleColor: () => Color,
): { readonly design: Design; readonly uncut: readonly Strand[] } {
  const uncut: Strand[] = [];
  let result = design;
  for (const { strand, cuts } of allCuts(design, which, options)) {
    if (!cuts) {
      if (strand.circular || strandDnaLength(strand) > options.maxLength) uncut.push(strand);
      continue;
    }
    // each nick gives the part on its 3' side a new color, so the last piece is cut off first
    for (const cut of cuts.toReversed()) result = nick(result, cut, nextStapleColor);
  }
  return { design: result, uncut };
}

type CutsOfStrands = readonly { readonly strand: Strand; readonly cuts: readonly Cut[] | undefined }[];
/** The last answer of `allCuts`. The dialog needs it just before the edit does, and it takes seconds for very large designs. */
let latest: { readonly design: Design; readonly question: string; readonly answer: CutsOfStrands } | undefined;

/** The best cuts for each strand that should be cut. */
function allCuts(design: Design, which: readonly Address[] | 'staples', options: AutobreakOptions): CutsOfStrands {
  const { targetLength, minLength, maxLength, minDistanceToCrossover, thermodynamic } = options;
  const question = JSON.stringify([which, targetLength, minLength, maxLength, minDistanceToCrossover, !!thermodynamic]);
  if (latest?.design === design && latest.question === question) return latest.answer;
  const ends = which === 'staples' ? undefined : new Set(which.map(keyOf));
  const answer = design.strands.filter((strand) => ends ? ends.has(keyOf(end5p(domainsOf(strand)[0]!))) : !strand.isScaffold)
    .map((strand) => ({ strand, cuts: bestCuts(strand, options, thermodynamic ? unboundness(design, strand) : undefined) }));
  latest = { design, question, answer };
  return answer;
}
const keyOf = ({ helix, forward, offset }: Address): string => `${helix} ${forward} ${offset}`;

/** The best cuts, from 5' to 3', or undefined if there are none that give only allowed lengths. */
function bestCuts(strand: Strand, options: AutobreakOptions, binding: ReturnType<typeof unboundness>): readonly Cut[] | undefined {
  const costOf: PieceCost = binding ? (start, n) => ({ sum: binding(start, n), squares: 0 })
    : (_, n) => ({ sum: Math.abs(n - options.targetLength), squares: (n - options.targetLength) ** 2 });
  const length = strandDnaLength(strand), cuts = possibleCuts(strand, options.minDistanceToCrossover);
  if (!strand.circular) return shortestPath(cuts, length, options, costOf)?.cuts;
  // every solution cuts the circle somewhere in its first `maxLength` bases, so it is enough to start at each place there
  let best: Solution | undefined;
  /** The costs of the pieces that start at each base, which many of the solutions share. */
  const known: Cost[][] = [];
  for (const [i, first] of cuts.entries()) {
    // no piece of a better solution is longer than this
    const maxLength = best && !binding ? Math.min(options.maxLength, options.targetLength + best.cost.sum) : options.maxLength;
    if (first.position >= maxLength) break;
    const turned = [...cuts.slice(i + 1), ...cuts.slice(0, i)].map((cut) => ({ ...cut, position: (cut.position - first.position + length) % length }));
    const found = shortestPath(turned, length, { ...options, maxLength }, (from, n) => {
      const start = (first.position + from) % length;
      return (known[start] ??= [])[n] ??= costOf(start, n);
    });
    if (found && (!best || isLess(found.cost, best.cost))) best = { cost: found.cost, cuts: [first, ...found.cuts] };
  }
  return best?.cuts;
}

/** Where a strand may be cut, from 5' to 3'. */
function possibleCuts(strand: Strand, minDistance: number): Cut[] {
  const cuts: Cut[] = [], { substrands, circular } = strand;
  let before = 0;
  for (const [i, ss] of substrands.entries()) {
    const length = dnaLength(ss);
    if (ss.type === 'domain') {
      const first = circular || i > 0 ? minDistance : 1, last = length - (circular || i < substrands.length - 1 ? minDistance : 1);
      const { helix, forward, start, end } = ss;
      /** The numbers of bases at insertions and deletions. */
      const special = new Map([...ss.deletions.map((offset) => [offset, 0] as const), ...ss.insertions.map(({ offset, length }) => [offset, length + 1] as const)]);
      let bases = 0;
      // `left` and the offset after it are the ones on both sides of the cut
      for (let k = 1; k < end - start; k++) {
        const left = forward ? start + k - 1 : end - k - 1;
        bases += special.get(forward ? left : left + 1) ?? 1;
        if (bases >= first && bases <= last && !special.has(left) && !special.has(left + 1)) {
          cuts.push({ helix, forward, offset: left + 1, position: before + bases });
        }
      }
    }
    before += length;
  }
  return cuts;
}

interface Solution { readonly cost: Cost; readonly cuts: readonly Cut[] }

/** The best way to get from the 5' end of a linear strand to its 3' end by pieces with allowed lengths, using some of these cuts. */
function shortestPath(cuts: readonly Cut[], length: number, { minLength, maxLength }: AutobreakOptions, costOf: PieceCost): Solution | undefined {
  const positions = [0, ...cuts.map(({ position }) => position), length];
  /** For each position that can be reached, the best way there: the cost, and the index of the position before. */
  const best: (Cost & { readonly from: number } | undefined)[] = [{ sum: 0, squares: 0, from: -1 }];
  let nearest = 0;
  for (let to = 1; to < positions.length; to++) {
    while (positions[to]! - positions[nearest]! > maxLength) nearest++;
    for (let from = nearest; from < to && positions[to]! - positions[from]! >= minLength; from++) {
      const way = best[from];
      if (!way) continue;
      const piece = costOf(positions[from]!, positions[to]! - positions[from]!);
      const cost = { sum: way.sum + piece.sum, squares: way.squares + piece.squares };
      const old = best[to];
      if (!old || isLess(cost, old)) best[to] = { ...cost, from };
    }
  }
  const last = best[positions.length - 1];
  if (!last) return undefined;
  const used: Cut[] = [];
  for (let i = last.from; i > 0; i = best[i]!.from) used.push(cuts[i - 1]!);
  return { cost: last, cuts: used.reverse() };
}
