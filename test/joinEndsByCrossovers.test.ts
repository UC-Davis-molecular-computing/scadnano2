import { expect, test } from 'vitest';
import { describeAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design, Strand } from '../src/state/design.ts';
import { end3p, end5p, firstDomain, lastDomain, type DomainEnd } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

const join = (design: Design, ends: DomainEnd[]): Design => {
  const after = appReducer({ ...INITIAL_STATE, design }, { type: 'joinEndsByCrossovers', ends }).design!;
  checkDesign(after);
  return after;
};
const start = (strand: Strand): DomainEnd => end5p(firstDomain(strand));
const finish = (strand: Strand): DomainEnd => end3p(lastDomain(strand));
const helicesOf = (strand: Strand) => strand.substrands.map((ss) => ss.type === 'domain' ? ss.helix : '-');

// four helices; on each, a forward strand from 0 to 8 and a reverse strand from 8 to 0, named after helix and direction
const strands = [0, 1, 2, 3].flatMap((h) => [
  { ...drawStrand(h, 0).to(8).build(), name: `f${h}` },
  { ...drawStrand(h, 8).to(0).build(), name: `r${h}` },
]);
const design = createDesign({ helices: createHelices(4, 'square'), grid: 'square', strands });
const named = (d: Design, name: string) => d.strands.find((s) => s.name === name)!;

test('pairs a 3\' end with the 5\' end at the same offset on the next helix in the other direction', () => {
  // the 3' end of f0 at 7 and the 5' end of r1 at 7; the 3' end of r2 at 0 and the 5' end of f3 at 0
  const after = join(design, [finish(named(design, 'f0')), start(named(design, 'r1')), start(named(design, 'f3')), finish(named(design, 'r2'))]);
  expect(after.strands.length).toBe(6);
  expect(helicesOf(named(after, 'f0'))).toEqual([0, 1]);
  expect(helicesOf(named(after, 'r2'))).toEqual([2, 3]);
});

test('ends on the same helix are left alone', () => {
  // offset 7: f0's 3' end and r0's 5' end, both on helix 0; offset 0: f1's 5' end and r1's 3' end, both on helix 1
  const ends = [finish(named(design, 'f0')), start(named(design, 'f1')), start(named(design, 'r0')), finish(named(design, 'r1'))];
  expect(join(design, ends)).toBe(design);
});

test('each end is used once; the first later end that fits is taken', () => {
  // 3' of f0, 5' of r1 and 5' of r2, all at offset 7: f0 joins r1, and r2 is left over
  const after = join(design, [start(named(design, 'r2')), finish(named(design, 'f0')), start(named(design, 'r1'))]);
  expect(helicesOf(named(after, 'f0'))).toEqual([0, 1]);
  expect(helicesOf(named(after, 'r2'))).toEqual([2]);
});

test('ends that are not strand ends, and repeated ends, take no partner', () => {
  const withCrossover = createDesign({
    helices: createHelices(4, 'square'), grid: 'square',
    strands: [drawStrand(0, 0).to(8).build(), drawStrand(2, 0).to(8).cross(1).to(0).build(), drawStrand(3, 8).to(0).build()],
  });
  const [f0, x, r3] = withCrossover.strands as [Strand, Strand, Strand];
  // the 5' end of x's domain on helix 1 is at its crossover; f0's 3' end joins r3's 5' end instead
  const crossoverEnd = end5p(lastDomain(x));
  const after = join(withCrossover, [finish(f0), crossoverEnd, start(r3), { ...finish(f0) }]);
  expect(after.strands.map(helicesOf)).toEqual(expect.arrayContaining([[0, 3], [2, 1]]));
  expect(after.strands.length).toBe(2);
});

test('the two ends of one strand make it circular', () => {
  const hairpin = createDesign({ helices: createHelices(2, 'square'), grid: 'square', strands: [drawStrand(0, 0).to(8).cross(1).to(0).build()] });
  // 5' end at offset 0 on helix 0, 3' end at offset 0 on helix 1
  const after = join(hairpin, [start(hairpin.strands[0]!), finish(hairpin.strands[0]!)]);
  expect(after.strands[0]!.circular).toBe(true);
});

test('description', () => {
  expect(describeAction({ type: 'joinEndsByCrossovers', ends: [] })).toBe('join strands by multiple crossovers');
});
