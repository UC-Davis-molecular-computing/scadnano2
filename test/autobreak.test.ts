import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { autobreakWithProblems, type AutobreakOptions } from '../src/reducers/autobreak.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design, Strand } from '../src/state/design.ts';
import { domainsOf, end5p, strandDnaLength, strandDnaSequence } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

const DEFAULT: AutobreakOptions = { targetLength: 49, minLength: 15, maxLength: 60, minDistanceToCrossover: 3 };
const designOf = (...strands: Strand[]): Design =>
  createDesign({ helices: createHelices(8, 'square').map((helix) => ({ ...helix, maxOffset: 2000 })), grid: 'square', strands });
const breakAll = (design: Design, options: Partial<AutobreakOptions> = {}, which: Parameters<typeof autobreakWithProblems>[1] = 'staples') =>
  autobreakWithProblems(design, which, { ...DEFAULT, ...options }, () => '#123456');
/** The lengths of the pieces of a strand, from 5' to 3'. */
const lengths = (strand: Strand, options: Partial<AutobreakOptions> = {}): number[] => {
  const { strands } = breakAll(designOf(strand), options).design;
  return strands.map(strandDnaLength);
};
const cost = (all: readonly number[], target: number) => [
  all.reduce((sum, length) => sum + Math.abs(length - target), 0), all.reduce((sum, length) => sum + (length - target) ** 2, 0),
];

test('pieces are as near to the target length as possible, and even', () => {
  expect(lengths(drawStrand(0, 0).to(98).build())).toEqual([49, 49]);
  // 49 + 51 is as near, but less even
  expect(lengths(drawStrand(0, 100).to(0).build())).toEqual([50, 50]);
  expect(lengths(drawStrand(0, 0).to(147).build())).toEqual([49, 49, 49]);
  // from the minimum to the maximum, including both
  expect(lengths(drawStrand(0, 0).to(70).build(), { targetLength: 40, minLength: 30, maxLength: 40 })).toEqual([35, 35]);
  expect(lengths(drawStrand(0, 0).to(70).build(), { targetLength: 35, minLength: 35, maxLength: 35 })).toEqual([35, 35]);
  // these stay as they are
  expect(lengths(drawStrand(0, 0).to(60).build())).toEqual([60]);
  expect(lengths(drawStrand(0, 0).to(10).build())).toEqual([10]);
});

test('nicks keep their distance from crossovers, loopouts and extensions, but not from the ends of the strand', () => {
  // 20, 10 and 20 bases; the best place, 25, is just in the middle; 21, 22 and 28, 29 would be too near
  const strand = drawStrand(0, 0).to(20).cross(1).to(10).cross(2).to(30).build();
  expect(lengths(strand, { targetLength: 25, minLength: 10, maxLength: 40 })).toEqual([25, 25]);
  expect(lengths(strand, { targetLength: 17, minLength: 16, maxLength: 17 })).toEqual([17, 16, 17]);
  expect(lengths(strand, { targetLength: 29, minLength: 21, maxLength: 29, minDistanceToCrossover: 9 })).toEqual([50]);
  // the domain in the middle is too short for a nick
  expect(lengths(strand, { targetLength: 25, minLength: 10, maxLength: 40, minDistanceToCrossover: 6 })).toEqual([14, 36]);
  const loop = drawStrand(0, 0).to(20).loopout(1, 5).to(0).extension(4).build();
  expect(lengths(loop, { targetLength: 24, minLength: 4, maxLength: 45 })).toEqual([28, 21]);
  // the only places are one base from the ends
  expect(lengths(drawStrand(0, 0).to(4).cross(1).to(0).build(), { targetLength: 7, minLength: 1, maxLength: 7 }).toSorted()).toEqual([1, 7]);
});

test('insertions and deletions count, and no nick is next to one', () => {
  const strand = drawStrand(0, 0).to(40).deletions(3, 20).insertions({ offset: 30, length: 4 }).build();
  // 42 bases; 21 of them end after offset 21, right of the deletion at 20
  const result = breakAll(designOf(strand), { targetLength: 21, minLength: 10, maxLength: 30 }).design.strands;
  expect(result.map(strandDnaLength)).toEqual([21, 21]);
  expect(result.map((s) => end5p(domainsOf(s)[0]!).offset)).toEqual([0, 23]);
  for (const forward of [true, false]) {
    const all = designOf(forward ? strand : drawStrand(0, 40).to(0).deletions(3, 20).insertions({ offset: 30, length: 4 }).build());
    const pieces = breakAll(all, { targetLength: 2, minLength: 1, maxLength: 20 }).design.strands.flatMap(domainsOf);
    expect(pieces.length).toBeGreaterThan(10);
    for (const d of pieces) {
      for (const offset of [...d.deletions, ...d.insertions.map((i) => i.offset)]) expect(d.start < offset && offset < d.end - 1).toBe(true);
    }
  }
});

test('bases are counted right in both directions', () => {
  for (const drawing of [drawStrand(0, 0).to(20), drawStrand(0, 20).to(0)]) {
    // 11 is only possible if every base is counted
    const strand = drawing.insertions({ offset: 5, length: 4 }).deletions(8, 15).build();
    expect(lengths(strand, { targetLength: 11, minLength: 11, maxLength: 11 })).toEqual([11, 11]);
  }
});

test('colors, DNA, and one undo step', () => {
  const strand = drawStrand(0, 0).to(100).color('#ff0000').sequence('ACGTACGTAC'.repeat(10)).build();
  const state = appReducer({ ...INITIAL_STATE, design: designOf(strand) }, { type: 'autobreak', strands: 'staples', ...DEFAULT });
  const { strands } = state.design!;
  expect(strands.map(strandDnaSequence)).toEqual(['ACGTACGTAC'.repeat(5), 'ACGTACGTAC'.repeat(5)]);
  expect(strands[0]!.color).toBe('#ff0000');
  expect(strands[1]!.color).not.toBe('#ff0000');
  expect(state.undoRedo.undo.map(({ description }) => description)).toEqual(['autobreak']);
  // nothing more to do
  expect(appReducer(state, { type: 'autobreak', strands: 'staples', ...DEFAULT })).toBe(state);
});

test('which strands', () => {
  const [scaffold, a, b] = [drawStrand(0, 0).to(500).scaffold().build(), drawStrand(1, 0).to(100).build(), drawStrand(2, 0).to(100).build()];
  const design = designOf(scaffold, a, b), helices = (d: Design) => d.strands.map((s) => domainsOf(s)[0]!.helix);
  expect(helices(breakAll(design).design)).toEqual([0, 1, 1, 2, 2]);
  expect(helices(breakAll(design, {}, [{ helix: 2, forward: true, offset: 0 }]).design)).toEqual([0, 1, 2, 2]);
  expect(helices(breakAll(design, {}, [{ helix: 0, forward: true, offset: 0 }]).design).filter((h) => h === 0)).toHaveLength(10);
});

test('strands that have no solution stay whole, and are given back', () => {
  // no domain is long enough for a nick
  const short = drawStrand(0, 0).to(5).cross(1).to(0).cross(2).to(5).cross(3).to(0).build();
  const { design, uncut } = breakAll(designOf(short, drawStrand(5, 0).to(24).build(), drawStrand(6, 0).to(3).build()), { targetLength: 10, minLength: 2, maxLength: 12 });
  expect(uncut).toEqual([short]);
  expect(design.strands.map(strandDnaLength)).toEqual([20, 3, 12, 12]);
});

describe('circular strands', () => {
  const circle = (n: number) => drawStrand(0, 0).to(n).cross(1).to(0).circular().build();
  test('one nick makes a short one linear', () => {
    const { strands } = breakAll(designOf(circle(25))).design;
    expect(strands).toHaveLength(1);
    expect(strands[0]!.circular).toBe(false);
  });
  test('longer ones', () => {
    expect(lengths(circle(49))).toEqual([49, 49]);
    expect(lengths(circle(100)).toSorted()).toEqual([50, 50, 50, 50]);
    expect(breakAll(designOf(circle(5)), { targetLength: 20 }).uncut).toHaveLength(1);
  });
});

/** Every way of cutting a strand into allowed lengths, tried one by one, with the best cost. */
function bestCost(strand: Strand, options: AutobreakOptions): number[] | undefined {
  const total = strandDnaLength(strand), places: number[] = [];
  let before = 0;
  strand.substrands.forEach((_, i) => {
    const n = domainsOf(strand)[i]!.end - domainsOf(strand)[i]!.start, joined = (k: number) => strand.circular || (k >= 0 && k < strand.substrands.length);
    for (let k = 1; k < n; k++) if ((k >= options.minDistanceToCrossover || !joined(i - 1)) && (n - k >= options.minDistanceToCrossover || !joined(i + 1))) places.push(before + k);
    before += n;
  });
  let best: number[] | undefined;
  for (let chosen = 0; chosen < 1 << places.length; chosen++) {
    const cuts = places.filter((_, i) => chosen & 1 << i);
    if (strand.circular && cuts.length === 0) continue;
    const pieces = strand.circular ? cuts.map((cut, i) => i === 0 ? cut - cuts.at(-1)! + total : cut - cuts[i - 1]!)
      : [...cuts, total].map((cut, i) => cut - (cuts[i - 1] ?? 0));
    if (pieces.some((n) => n < options.minLength || n > options.maxLength)) continue;
    const now = cost(pieces, options.targetLength);
    if (!best || now[0]! < best[0]! || (now[0] === best[0] && now[1]! < best[1]!)) best = now;
  }
  return best;
}

test('no other way of cutting is better, on small random strands', () => {
  let seed = 5, solved = 0;
  const random = (n: number) => (seed = seed * 48271 % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    let drawing = drawStrand(0, 0).to(1 + random(7));
    const domains = 2 * (1 + random(2));
    for (let helix = 1; helix < domains; helix++) drawing = drawing.cross(helix, 100 * helix).to(100 * helix + 1 + random(6));
    const strand = { ...drawing.build(), circular: random(2) === 0 };
    const minLength = 1 + random(5), targetLength = minLength + random(5), maxLength = targetLength + random(5);
    const options = { targetLength, minLength, maxLength, minDistanceToCrossover: 1 + random(3) };
    const expected = bestCost(strand, options), { design, uncut } = breakAll(designOf(strand), options);
    if (!expected) {
      expect(design.strands).toEqual([strand]);
      if (strandDnaLength(strand) > maxLength) expect(uncut).toEqual([strand]);
      continue;
    }
    solved++;
    expect(cost(design.strands.map(strandDnaLength), targetLength)).toEqual(expected);
    expect(design.strands.some(({ circular }) => circular)).toBe(false);
    expect(readDesign(writeDesign(design)).strands).toHaveLength(design.strands.length);
  }
  expect(solved).toBeGreaterThan(100);
}, 30_000); // it takes about a second, but much longer when other tests run at the same time
