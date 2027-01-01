import { expect, test } from 'vitest';
import { autobreakWithProblems, type AutobreakOptions } from '../src/reducers/autobreak.ts';
import { unboundness } from '../src/reducers/stapleEnergy.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design, Strand } from '../src/state/design.ts';
import { strandDnaLength } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

const DNA = 'CCGTAATGCCTTTCCCTAACAGAGTTTTTCGAACTCGTGTTGTCGAGCGACGGAATTAGATCAGTTAAATGGCAGAAAACTGGCAGGGCTTTTAGTCGTGGGATGATCAGTGGGTAAAGG';
/** 40 bases on each of helices 0, 1 and 2. */
const scaffold = (dna: string | undefined = DNA, circular = true): Strand => {
  const drawing = drawStrand(0, 0).to(40).cross(1).to(0).cross(2).to(40);
  return { ...(dna ? drawing.sequence(dna) : drawing).build(), circular, isScaffold: true };
};
const designOf = (...strands: Strand[]): Design =>
  createDesign({ helices: createHelices(8, 'square').map((helix) => ({ ...helix, maxOffset: 2000 })), grid: 'square', strands });
const whole = (staple: Strand, ...scaffolds: Strand[]) => unboundness(designOf(staple, ...scaffolds), staple)!(0, strandDnaLength(staple));

const three = drawStrand(0, 21).to(10).cross(1).to(25).cross(2).to(8).build(), around = drawStrand(2, 21).to(10).cross(0, 17).to(10).build();
const short = drawStrand(0, 13).to(10).build(), single = drawStrand(0, 11).to(10).build();

test('gives the same as pyOrigamiBreak', () => {
  // computed with its utilities.py, version of July 2026: sequence_to_dG_dH_dS, position_to_loop_dG and conc_to_dG at 50 °C
  for (const [staple, circular, expected] of [
    [three, true, 7.973505889151238e-7], [three, false, 7.973505889151238e-7], [around, true, 4.4195285172305505], [around, false, 5.597546763013804],
    [short, true, 17.37354268560521], [single, true, 19.302879621584836],
  ] as const) expect(whole(staple, scaffold(DNA, circular)) / expected).toBeCloseTo(1, 6);
});

test('a piece of a strand is worth as much as a strand of its own, also past the end of a circular strand', () => {
  const circle = { ...drawStrand(0, 30).to(5).cross(1).to(30).build(), circular: true }, design = designOf(circle, scaffold());
  const piece = unboundness(design, circle)!;
  // from offset 20 on helix 1 to the end of its domain, and 6 bases of the domain on helix 0
  expect(piece(40, 16)).toBeCloseTo(whole(drawStrand(1, 20).to(30).cross(0).to(24).build(), scaffold()), 9);
  expect(piece(3, 10)).toBeCloseTo(whole(drawStrand(0, 27).to(17).build(), scaffold()), 9);
});

/** The free energy, as a multiple of RT, that belongs to the negative logarithm of a probability. */
const energyOf = (value: number) => Math.log(Math.expm1(value));

test('where the DNA of the scaffold is not known, the energy is the average over all bases', () => {
  const energies: number[] = [];
  for (const a of 'ACGT') for (const b of 'ACGT') for (const c of 'ACGT') energies.push(energyOf(whole(short, scaffold('A'.repeat(10) + a + b + c + 'A'.repeat(107)))));
  const average = energies.reduce((x, y) => x + y) / 64;
  expect(energyOf(whole(short, scaffold('?'.repeat(120))))).toBeCloseTo(average, 9);
  expect(energyOf(whole(short, { ...scaffold('?'.repeat(120)), substrands: scaffold().substrands.map(({ dnaSequence: _, ...ss }) => ss) }))).toBeCloseTo(average, 9);
});

test('insertions and deletions of both strands are bound, and those of one of them are not', () => {
  const plain = whole(drawStrand(0, 30).to(0).build(), scaffold());
  const line = (n: number, dna: string) => drawStrand(0, 0).to(n).sequence(dna);
  // GC pairs only, so that the number of bases decides
  const both = whole(drawStrand(0, 10).to(0).insertions({ offset: 5, length: 2 }).build(), { ...drawStrand(0, 0).to(10).insertions({ offset: 5, length: 2 }).sequence('G'.repeat(12)).build(), isScaffold: true });
  expect(both).toBeCloseTo(whole(drawStrand(0, 12).to(0).build(), { ...line(12, 'G'.repeat(12)).build(), isScaffold: true }), 9);
  const deleted = whole(drawStrand(0, 13).to(0).deletions(4).build(), { ...drawStrand(0, 0).to(13).deletions(4).sequence('G'.repeat(12)).build(), isScaffold: true });
  expect(deleted).toBeCloseTo(both, 9);
  const one = whole(drawStrand(0, 12).to(0).deletions(4).build(), { ...line(12, 'G'.repeat(12)).build(), isScaffold: true });
  expect(one).toBeGreaterThan(both + 1);
  expect(plain).toBeLessThan(1e-3);
});

test('a strand that binds to no scaffold has no energy', () => {
  const far = drawStrand(5, 0).to(30).build(), own = scaffold();
  expect(unboundness(designOf(far, own), far)).toBeUndefined();
  expect(unboundness(designOf(own), own)).toBeUndefined();
  expect(unboundness(designOf(three, { ...own, isScaffold: false }), three)).toBeUndefined();
});

test('a staple between two scaffolds has to find both', () => {
  const [one, two] = [0, 1].map((helix) => ({ ...(helix ? drawStrand(1, 40).to(0) : drawStrand(0, 0).to(40)).sequence('G'.repeat(40)).build(), isScaffold: true }));
  const staple = drawStrand(0, 10).to(0).cross(1).to(10).build(), piece = unboundness(designOf(staple, one!, two!), staple)!;
  expect(energyOf(piece(0, 20))).toBeCloseTo(energyOf(piece(0, 10)) + energyOf(piece(10, 10)), 6);
});

const OPTIONS: AutobreakOptions = { targetLength: 49, minLength: 15, maxLength: 60, minDistanceToCrossover: 3, thermodynamic: true };
const cut = (design: Design, options: Partial<AutobreakOptions> = {}) => autobreakWithProblems(design, 'staples', { ...OPTIONS, ...options }, () => '#123456');

test('thermodynamically optimized: no other way of cutting is better, on small random strands', () => {
  let seed = 7, solved = 0;
  const random = (n: number) => (seed = seed * 48271 % 2147483647) % n;
  for (let i = 0; i < 200; i++) {
    const dna = Array.from({ length: 120 }, () => 'ACGT?'[random(5)]).join(''), circular = random(2) === 0, left = random(15);
    const lengths = [2 + random(7), 2 + random(7)] as const;
    const drawing = drawStrand(0, left + lengths[0]).to(left).cross(1).to(left + lengths[1]);
    const staple = { ...drawing.build(), circular }, design = designOf(staple, scaffold(dna, random(2) === 0));
    const total = lengths[0] + lengths[1], minDistanceToCrossover = 1 + random(2), minLength = 1 + random(4), maxLength = minLength + 1 + random(8);
    const near = (k: number, n: number, before: boolean, after: boolean) => (k >= minDistanceToCrossover || !before) && (n - k >= minDistanceToCrossover || !after);
    const places: number[] = [];
    for (let k = 1; k < lengths[0]; k++) if (near(k, lengths[0], circular, true)) places.push(k);
    for (let k = 1; k < lengths[1]; k++) if (near(k, lengths[1], true, circular)) places.push(lengths[0] + k);
    const value = unboundness(design, staple)!;
    let best = Infinity;
    for (let chosen = 0; chosen < 1 << places.length; chosen++) {
      const cuts = places.filter((_, j) => chosen & 1 << j);
      if (circular && cuts.length === 0) continue;
      const starts = circular ? cuts : [0, ...cuts], pieces = starts.map((from, j) => [from, (starts[j + 1] ?? (circular ? cuts[0]! + total : total)) - from] as const);
      if (pieces.every(([, n]) => n >= minLength && n <= maxLength)) best = Math.min(best, pieces.reduce((sum, [from, n]) => sum + value(from, n), 0));
    }
    const result = cut(design, { minLength, maxLength, minDistanceToCrossover }).design, staples = result.strands.filter(({ isScaffold }) => !isScaffold);
    if (best === Infinity) { expect(result).toBe(design); continue; }
    solved++;
    expect(staples.reduce((sum, s) => sum + unboundness(result, s)!(0, strandDnaLength(s)), 0)).toBeCloseTo(best, 6);
  }
  expect(solved).toBeGreaterThan(100);
});

test('strands without a scaffold are cut by their lengths, and the target length does not matter to the others', () => {
  const far = drawStrand(5, 0).to(98).build();
  expect(cut(designOf(far)).design.strands.map(strandDnaLength)).toEqual([49, 49]);
  const staple = drawStrand(0, 40).to(0).cross(1).to(40).build(), design = designOf(staple, scaffold());
  expect(cut(design, { targetLength: 20 }).design).toEqual(cut(design, { targetLength: 60 }).design);
});

test('asking again gives the same, and other options or strands something else', () => {
  const staple = drawStrand(0, 40).to(0).cross(1).to(40).build(), design = designOf(staple, scaffold(), drawStrand(5, 0).to(98).build());
  const first = cut(design).design;
  expect(cut(design).design).toEqual(first);
  expect(cut(design, { maxLength: 30 }).design).not.toEqual(first);
  expect(cut(design, { thermodynamic: false, targetLength: 20 }).design).not.toEqual(first);
  const one = autobreakWithProblems(design, [{ helix: 5, offset: 0, forward: true }], OPTIONS, () => '#123456').design;
  expect(one.strands).toContain(staple);
  expect(cut(design).design).toEqual(first);
});
