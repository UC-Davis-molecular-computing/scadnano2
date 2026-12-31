// The numbers were also compared with those of the Dart version, for all example designs.

import { describe, expect, test } from 'vitest';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GEOMETRY, type Design } from '../src/state/design.ts';
import { writeOxdna, writeOxview } from '../src/state/exportOxdna.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;
type Vector = [number, number, number];
interface Monomer { id: number; p: Vector; a1: Vector; a3: Vector; type: string; n5?: number; n3?: number; bp?: number; color: number }

const PER_NM = 1 / 0.8518, RISE = DEFAULT_GEOMETRY.risePerBasePair * PER_NM;
const designOf = (...drawings: Drawing[]): Design =>
  createDesign({ helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 40 })), strands: drawings.map((drawing) => drawing.build()) });

const view = (design: Design, strands = design.strands) => JSON.parse(writeOxview(design, strands)) as
  { box: Vector; systems: [{ strands: { id: number; end5: number; end3: number; monomers: Monomer[] }[] }] };
const monomersOf = (design: Design, strands = design.strands): Monomer[] => view(design, strands).systems[0].strands.flatMap((s) => s.monomers);
/** Where the axis of the helix is at a base. */
const center = ({ p, a1 }: Monomer): Vector => p.map((x, i) => x + 0.6 * a1[i]!) as Vector;
/** Heights along the axis, in bases. */
const heights = (monomers: readonly Monomer[]): number[] => monomers.map((m) => Math.round(center(m)[2] / RISE * 1000) / 1000 + 0);
const expectNear = (a: readonly number[], b: readonly number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 6));
const distance = (a: Vector, b: Vector): number => Math.hypot(...a.map((x, i) => x - b[i]!));

test('the files of oxDNA', () => {
  const { dat, top } = writeOxdna(...withStrands(designOf(drawStrand(0, 0).to(3).sequence('AC?'), drawStrand(0, 3).to(1))));
  // the strand, the base, and the ids of the ones after and before it
  expect(top).toBe('5 2\n1 A 1 -1\n1 C 2 0\n1 T -1 1\n2 T 4 -1\n2 T -1 3\n');
  const lines = dat.split('\n');
  expect(lines[0]).toBe('t = 0');
  expect(lines[1]).toMatch(/^b = (\S+) \1 \1$/);
  expect(lines[2]).toBe('E = 0 0 0');
  expect(lines).toHaveLength(3 + 5 + 1);
  // the center of mass, from the backbone to the base, from the 3' to the 5' end, and both velocities
  const [turn, up] = [20 * Math.PI / 180, 360 / DEFAULT_GEOMETRY.basesPerTurn * Math.PI / 180];
  const first = lines[3]!.split(' ').map(Number), second = lines[4]!.split(' ').map(Number);
  expect(first).toHaveLength(15);
  expectNear(first, [-0.6 * Math.sin(turn), -0.6 * Math.cos(turn), 0, Math.sin(turn), Math.cos(turn), 0, 0, 0, -1, 0, 0, 0, 0, 0, 0]);
  expectNear(second.slice(2, 6), [RISE, Math.sin(turn - up), Math.cos(turn - up), 0]);
});

// a box of 1 holds nothing, which is what there is; the Dart version and the Python package write the same
test('without strands', () => {
  expect(writeOxdna(designOf(), [])).toEqual({ dat: 't = 0\nb = 1 1 1\nE = 0 0 0\n', top: '0 0\n' });
  expect(view(designOf()).box).toEqual([1, 1, 1]);
  expect(view(designOf()).systems[0].strands).toEqual([]);
});

test('one base, which the box has room around', () => {
  const design = designOf(drawStrand(0, 0).to(1).sequence('A'));
  expect(writeOxdna(design, design.strands).dat.split('\n')[1]).toBe('b = 7.5 7.5 7.5');
});

describe('oxView', () => {
  test('bases, ends and base pairs', () => {
    const design = designOf(drawStrand(0, 0).to(4).sequence('ACGT'), drawStrand(0, 6).to(1).sequence('GGACA'));
    const [a, b] = view(design).systems[0].strands;
    expect([a!.id, a!.end5, a!.end3, b!.id, b!.end5, b!.end3]).toEqual([1, 0, 3, 2, 4, 8]);
    const monomers = [...a!.monomers, ...b!.monomers];
    expect(monomers.map((m) => m.type).join('')).toBe('ACGTGGACA');
    expect(monomers.map((m) => m.n5)).toEqual([undefined, 0, 1, 2, undefined, 4, 5, 6, 7]);
    expect(monomers.map((m) => m.n3)).toEqual([1, 2, 3, undefined, 5, 6, 7, 8, undefined]);
    // C at offset 1 is across from A, a mismatch
    expect(monomers.map((m) => m.bp)).toEqual([undefined, undefined, 7, 6, undefined, undefined, 3, 2, undefined]);
  });

  test('a circular strand', () => {
    const drawing = drawStrand(0, 0).to(2).cross(1).to(0).build();
    const design = createDesign({ helices: createHelices(2, 'square'), strands: [{ ...drawing, circular: true }] });
    const monomers = monomersOf(design);
    expect(monomers.map((m) => [m.n5, m.n3])).toEqual([[3, 1], [0, 2], [1, 3], [2, 0]]);
    expect(writeOxdna(design, design.strands).top).toBe('4 1\n1 T 1 3\n1 T 2 0\n1 T 3 1\n1 T 0 2\n');
  });

  test('only some strands, bound to others', () => {
    const design = designOf(drawStrand(0, 0).to(4), drawStrand(0, 4).to(0), drawStrand(1, 0).to(4), drawStrand(1, 4).to(0));
    const monomers = monomersOf(design, [design.strands[1]!, design.strands[2]!, design.strands[3]!]);
    expect(monomers.map((m) => m.bp)).toEqual([...Array(4).fill(undefined), 11, 10, 9, 8, 7, 6, 5, 4]);
  });
});

describe('insertions and deletions', () => {
  test.for([0, 2, 4])('bases pair with the one at the same place (insertion at %i)', (offset) => {
    const design = designOf(
      drawStrand(0, 0).to(5).insertions({ offset, length: 2 }), drawStrand(0, 5).to(0).insertions({ offset, length: 2 }));
    const monomers = monomersOf(design);
    expect(heights(monomers.slice(0, 7))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(monomers.map((m) => m.bp)).toEqual([13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    for (const m of monomers) expectNear(center(m), center(monomers[m.bp!]!));
  });

  test('a deletion moves what is to the right of it, on every strand of the helix', () => {
    const design = designOf(drawStrand(0, 0).to(5).deletions(1), drawStrand(0, 8).to(0).deletions(1));
    const monomers = monomersOf(design);
    expect(heights(monomers)).toEqual([0, 1, 2, 3, 6, 5, 4, 3, 2, 1, 0]);
    expect(monomers.map((m) => m.bp)).toEqual([10, 9, 8, 7, undefined, undefined, undefined, 3, 2, 1, 0]);
  });

  test('a longer insertion on one strand leaves bases unpaired', () => {
    const design = designOf(drawStrand(0, 0).to(3).insertions({ offset: 1, length: 2 }), drawStrand(0, 3).to(0));
    // the bases of the insertion are 1 and 2, and 3 is the one at the offset
    expect(monomersOf(design).map((m) => m.bp)).toEqual([7, undefined, undefined, 6, 5, 4, 3, 0]);
  });

  test.for([[0, 1], [1, 0]])('different ones on the two strands: room for the one with most bases, in any order of the strands', (order) => {
    const strands = [
      drawStrand(0, 0).to(8).insertions({ offset: 1, length: 1 }, { offset: 5, length: 2 }).deletions(3),
      drawStrand(0, 8).to(0).insertions({ offset: 1, length: 3 }).deletions(5),
    ];
    const design = designOf(...order.map((i) => strands[i]!));
    const [forward, reverse] = order.map((i) => heights(view(design).systems[0].strands[i]!.monomers));
    expect(forward).toEqual([0, 3, 4, 5, 7, 8, 9, 10, 11, 12]);
    expect(reverse).toEqual([12, 11, 7, 6, 5, 4, 3, 2, 1, 0]);
  });

  test('a domain without bases', () => {
    const design = designOf(drawStrand(0, 0).to(4).cross(1).to(2).deletions(2, 3).cross(0, 6).to(8));
    expect(writeOxdna(...withStrands(design)).top.split('\n').slice(1, -1).map((line) => line.split(' ').slice(2).join(' ')))
      .toEqual(['1 -1', '2 0', '3 1', '4 2', '5 3', '-1 4']);
    // nothing says where a loopout or extension next to it is, or where the strand is
    for (const refused of [
      drawStrand(0, 0).to(2).deletions(0, 1), drawStrand(0, 0).to(2).deletions(0, 1).loopout(1, 3).to(0), drawStrand(0, 0).extension(3).to(2).deletions(0, 1).cross(1).to(0),
    ]) {
      expect(() => writeOxdna(...withStrands(designOf(refused)))).toThrow('Every base of the domain on helix 0 from offset 0 to 2 is deleted.');
    }
  });
});

test('a loopout is on a line between its neighbors', () => {
  const monomers = monomersOf(designOf(drawStrand(0, 0).to(4).loopout(1, 3).to(0)));
  const [from, to] = [center(monomers[3]!), center(monomers[7]!)];
  [4, 5, 6].forEach((i, k) => expectNear(center(monomers[i]!), from.map((x, axis) => x + (to[axis]! - x) * (k + 1) / 4)));
});

test.for([
  ['right', drawStrand(0, 0).to(4).loopout(0, 5).to(0), 1], ['left', drawStrand(0, 8).to(4).loopout(0, 5).to(8), -1],
] as const)('the loopout of a hairpin is a circle past its %s end', ([, drawing, direction]) => {
  const design = designOf(drawing), monomers = monomersOf(design), loop = monomers.slice(4, 9), end = center(monomers[3]!);
  expect(writeOxdna(...withStrands(design)).dat).not.toContain('NaN');
  expectNear(center(monomers[9]!), end);
  const steps = monomers.slice(3, 10).map(center);
  for (let i = 2; i < steps.length; i++) expect(distance(steps[i]!, steps[i - 1]!)).toBeCloseTo(distance(steps[1]!, steps[0]!), 6);
  for (const { a1, a3, p } of loop) {
    expect([Math.hypot(...a1), Math.hypot(...a3), a1.reduce((sum, x, i) => sum + x * a3[i]!, 0)].map((x) => Math.round(x * 1e6) / 1e6 + 0)).toEqual([1, 1, 0]);
    expect((p[2] - end[2]) * direction).toBeGreaterThan(0);
  }
});

test.for([
  ['plain', []], ['deletions', [0, 7]],
] as const)('extensions go away from the base next to them, one unit per base (%s)', ([, deletions]) => {
  const extended = drawStrand(0, 0).extension(3).to(8).deletions(...deletions).extension(2);
  const monomers = monomersOf(designOf(extended)), n = monomers.length;
  for (const [near, free] of [[3, [2, 1, 0]], [n - 3, [n - 2, n - 1]]] as const) {
    free.forEach((i, k) => {
      expect(distance(center(monomers[i]!), center(monomers[near]!))).toBeCloseTo(k + 1, 6);
      expect(heights([monomers[i]!])).toEqual(heights([monomers[near]!]));
    });
  }
});

test('an extension next to an insertion starts at its outermost base', () => {
  const extended = drawStrand(0, 0).extension(1).to(8).insertions({ offset: 0, length: 2 });
  const monomers = monomersOf(designOf(extended));
  expect(heights(monomers.slice(0, 4))).toEqual([0, 0, 1, 2]);
});

test('a3 points from the 3\' to the 5\' end, also in loopouts and extensions', () => {
  const strand = drawStrand(0, 0).extension(3).to(8).loopout(1, 4).to(0).extension(3), monomers = monomersOf(designOf(strand));
  // along the extensions, each domain, and the loopout: not where the strand turns
  for (const [from, to] of [[0, 2], [3, 10], [11, 14], [15, 22], [23, 25]] as const) {
    for (let i = from; i < to; i++) {
      const [a, b] = [center(monomers[i]!), center(monomers[i + 1]!)], step = b.map((x, axis) => (x - a[axis]!) / distance(a, b));
      expectNear(monomers[i]!.a3, step.map((x) => -x));
    }
  }
});

test('helix groups: position, pitch, geometry, and the roll at the smallest offset', () => {
  const geometry = { ...DEFAULT_GEOMETRY, risePerBasePair: 0.5 };
  const design = createDesign({
    helices: [{ idx: 0, group: 'A', gridPosition: { h: 0, v: 0 }, minOffset: 10, maxOffset: 30, roll: 90 }],
    groups: new Map([['A', { ...createGroup({ grid: 'square', helicesViewOrder: [0] }), position: { x: 1, y: 2, z: 3 }, pitch: 90, geometry }]]),
    strands: [drawStrand(0, 10).to(12).build()],
  });
  const [a, b] = monomersOf(design);
  // with a pitch of 90 degrees, the helix goes up, where y is smaller
  const step = center(b!).map((x, i) => x - center(a!)[i]!);
  expectNear(step, [0, 0.5 * PER_NM, 0].map((x) => x * Math.sign(step[1]!)));
  expectNear(center(a!), [1 * PER_NM, 2 * PER_NM + 10 * step[1]!, 3 * PER_NM]);
  expectNear(a!.a3, [0, -Math.sign(step[1]!), 0]);
  // the backbone at the smallest offset points along x, except for the 20 degrees oxDNA turns it
  expect(Math.abs(a!.a1[0])).toBeCloseTo(Math.cos(20 * Math.PI / 180), 6);
});

function withStrands(design: Design): [Design, Design['strands']] { return [design, design.strands]; }

test('colors, with black strands nearly black because oxView takes 0 for no color', () => {
  const [black, red] = [drawStrand(0, 0).to(1).color('#000000'), drawStrand(0, 1).to(2).color('#ff0000')];
  expect(monomersOf(designOf(black, red)).map(({ color }) => color)).toEqual([1, 0xff0000]);
});
