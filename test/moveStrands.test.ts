import { describe, expect, test } from 'vitest';
import type { EditAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { writeCopiedStrands } from '../src/state/copiedStrands.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type {
  Design, Modification3Prime, Modification5Prime, ModificationInternal, Strand,
} from '../src/state/design.ts';
import { end5p, firstDomain, type Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;
type Place = readonly [helix: number, offset: number, forward: boolean];

const common = { connectorLength: 4, unknownFields: {} };
const biotin5p: Modification5Prime = { ...common, location: "5'", displayText: 'B', vendorCode: '/5Biosg/' };
const cy33p: Modification3Prime = { ...common, location: "3'", displayText: 'Cy3', vendorCode: '/3Cy3Sp/' };
const cy3: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/' };
const biotin: ModificationInternal =
  { ...common, location: 'internal', displayText: 'B', vendorCode: '/iBiodT/', allowedBases: ['T'] };

const stateOf = (design: Design): AppState => ({ ...INITIAL_STATE, design });
const addressOf = ([helix, offset, forward]: Place): Address => ({ helix, offset, forward });

const moveAction = (strands: readonly Strand[], from: Place, to: Place): EditAction => ({
  type: 'moveStrands', strands: strands.map((strand) => end5p(firstDomain(strand))),
  from: addressOf(from), to: addressOf(to), extendHelices: false,
});

/** Moves the strands with these indexes. */
const move = (design: Design, idxs: readonly number[], from: Place, to: Place): Design =>
  appReducer(stateOf(design), moveAction(idxs.map((i) => design.strands[i]!), from, to)).design!;

function expectRefused(design: Design, idxs: readonly number[], from: Place, to: Place): void {
  const state = stateOf(design);
  expect(appReducer(state, moveAction(idxs.map((i) => design.strands[i]!), from, to))).toBe(state);
}

describe.for([
  { top: 0, bottom: 1 },
  { top: 3, bottom: 4 }, // helices do not have to start at 0 (Dart issue #240)
])('on helices $top and $bottom', ({ top, bottom }) => {
  const outer = drawStrand(top, 0).to(16);
  const inner = (start: number): Drawing => drawStrand(top, start + 16).to(start).cross(bottom).to(start + 16);
  const lowest = (start: number): Drawing => drawStrand(bottom, start + 16).to(start);
  const designOf = (...drawings: Drawing[]): Design => createDesign({
    grid: 'square', strands: drawings.map((drawing) => drawing.build()),
    helices: [top, bottom].map((idx, v) => ({ idx, gridPosition: { h: 0, v }, maxOffset: 32 })),
  });
  const design = designOf(outer, inner(0), lowest(0));

  test.for<{ name: string; idxs: number[]; from: Place; to: Place; expected: Design }>([
    { name: 'two strands move to the right', idxs: [1, 2], from: [top, 7, true], to: [top, 23, true],
      expected: designOf(outer, inner(16), lowest(16)) },
    { name: 'one strand moves by one offset, over its old place', idxs: [0], from: [top, 0, true], to: [top, 1, true],
      expected: designOf(drawStrand(top, 1).to(17), inner(0), lowest(0)) },
    { name: 'one strand moves to the other helix', idxs: [0], from: [top, 0, true], to: [bottom, 16, true],
      expected: designOf(drawStrand(bottom, 16).to(32), inner(0), lowest(0)) },
  ])('$name', ({ idxs, from, to, expected }) => {
    expect(move(design, idxs, from, to)).toEqual(expected);
  });

  test.for<{ name: string; to: Place }>([
    { name: 'below the last helix', to: [bottom, 0, false] },
    { name: 'beyond the end of the helices', to: [top, 19, false] },
  ])('strands cannot move $name', ({ to }) => {
    expectRefused(design, [1, 2], [top, 0, false], to);
  });

  test('a strand cannot move onto another one', () => {
    expectRefused(design, [0], [top, 0, true], [bottom, 0, true]);
  });

  test('a copy goes to the chosen place, and the original stays', () => { // Dart issue #114
    const before = designOf(outer, inner(16), lowest(16));
    const text = writeCopiedStrands(before, [before.strands[2]!])!;
    const after = appReducer(stateOf(before), {
      type: 'pasteStrands', text, to: { helix: bottom, offset: 0, forward: false }, keepColor: true, extendHelices: false,
    });
    expect(after.design).toEqual(designOf(outer, inner(16), lowest(16), lowest(0)));
  });
});

describe('strands with DNA and modifications', () => {
  const draw = (helix: number, start: number, end: number): Drawing => drawStrand(helix, start).to(end);
  const T = (count: number): string => 'T'.repeat(count);
  const modified = (drawing: Drawing): Drawing => drawing.modificationInt(cy3, 7).modificationInt(biotin, 12);

  /** Three strands that together cover two helices, on one side of the upper one. */
  const threeStrands = (upper: number, lower: number, colors: readonly [string, string, string]): Drawing[] => [
    modified(draw(upper, 16, 0).sequence(T(16))).color(colors[0]),
    draw(lower, 0, 10).sequence(T(10)).modificationInt(cy3, 7).color(colors[1]),
    draw(lower, 10, 16).sequence(T(6)).modificationInt(biotin, 2).color(colors[2]),
  ];
  const colors = ['#b8056c', '#333333', '#32b86c'] as const;
  const top = [
    draw(0, 0, 16).deletions(11, 12).sequence(T(14)).modification5p(biotin5p)
      .modificationInt(cy3, 5).modificationInt(biotin, 10).color('#03b6a2'),
    modified(draw(1, 16, 0).deletions(12).insertions({ offset: 4, length: 1 }).sequence(T(16))).color('#f7931e'),
    modified(draw(2, 0, 16).sequence(T(16))).color('#320096'),
  ];
  const bottom = [
    modified(draw(5, 16, 0).cross(6).to(16).sequence(T(32)))
      .modificationInt(cy3, 23).modificationInt(biotin, 28).color('#7300de'),
    modified(draw(7, 16, 0).sequence(T(16))).modification3p(cy33p).color('#888888'),
  ];
  const designOf = (...drawings: Drawing[]): Design =>
    createDesign({ grid: 'square', helices: createHelices(8, 'square'), strands: drawings.map((drawing) => drawing.build()) });
  const [upper, ...lower] = threeStrands(3, 4, colors);
  const design = designOf(...top, upper!, ...bottom, ...lower);

  test('move to other helices', () => {
    const [newUpper, ...newLower] = threeStrands(0, 1, colors);
    expect(move(design, [3, 6, 7], [3, 8, false], [0, 8, false]))
      .toEqual(designOf(...top, newUpper!, ...bottom, ...newLower));
  });

  test('are copied to other helices, with new colors', () => { // skipped in Dart
    const text = writeCopiedStrands(design, [3, 6, 7].map((i) => design.strands[i]!))!;
    const after = appReducer(stateOf(design), {
      type: 'pasteStrands', text, to: { helix: 0, offset: 0, forward: false }, keepColor: false, extendHelices: false,
    });
    expect(after.design).toEqual(designOf(
      ...top, upper!, ...bottom, ...lower, ...threeStrands(0, 1, ['#cc0000', '#32b86c', '#f74308'])));
  });
});

describe('a strand on two helices', () => {
  const designOf = (drawing: Drawing): Design => createDesign({
    grid: 'square', strands: [drawing.build()],
    helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 100 })),
  });
  const abcXyz = (join: (drawing: Drawing) => Drawing, start = 0): Drawing =>
    join(drawStrand(0, start).to(start + 8).domainName('ABC')).to(start).domainName('XYZ');
  const xyzAbc = (join: (drawing: Drawing) => Drawing): Drawing =>
    join(drawStrand(1, 0).to(8).domainName('XYZ')).to(0).domainName('ABC');

  test.for([
    { name: 'a crossover', numBases: 0, circular: false },
    { name: 'a loopout', numBases: 2, circular: false },
    { name: 'two crossovers', numBases: 0, circular: true },
    { name: 'a loopout and a crossover', numBases: 2, circular: true },
  ])('with $name keeps its domains on their helices when it changes direction', ({ numBases, circular }) => {
    const joinTo = (helix: number) => (drawing: Drawing): Drawing =>
      numBases > 0 ? drawing.loopout(helix, numBases) : drawing.cross(helix);
    const finish = (drawing: Drawing): Design => designOf(circular ? drawing.circular() : drawing);
    expect(move(finish(abcXyz(joinTo(1))), [0], [0, 4, true], [0, 4, false])).toEqual(finish(xyzAbc(joinTo(0))));
  });

  test('keeps its direction when it moves right', () => {
    const cross = (drawing: Drawing): Drawing => drawing.cross(1);
    expect(move(designOf(abcXyz(cross)), [0], [0, 4, true], [0, 6, true])).toEqual(designOf(abcXyz(cross, 2)));
  });

  test('keeps DNA and internal modifications on their bases when it changes direction', () => {
    // each domain still has the same bases from its 5' to its 3' end, but the domains are in the opposite order
    const before = drawStrand(0, 0).to(8).deletions(3).insertions({ offset: 5, length: 2 }).loopout(1, 3).to(0)
      .sequence('AAAACCCCG' + 'GTC' + 'TTTTGGGA').modification5p(biotin5p).modification3p(cy33p)
      .modificationInt(cy3, 1).modificationInt(biotin, 10).modificationInt(cy3, 14);
    const after = drawStrand(1, 0).to(8).loopout(0, 3).to(0).deletions(3).insertions({ offset: 5, length: 2 })
      .sequence('TTTTGGGA' + 'GTC' + 'AAAACCCCG').modification5p(biotin5p).modification3p(cy33p)
      .modificationInt(cy3, 2).modificationInt(biotin, 9).modificationInt(cy3, 12);
    expect(move(designOf(before), [0], [0, 0, true], [0, 0, false])).toEqual(designOf(after));
  });
});

describe('with two groups, one with its helices out of order', () => {
  const linear = drawStrand(2, 10).extension(2).to(18).deletions(12).insertions({ offset: 15, length: 2 }).loopout(0, 3).to(10)
    .sequence('GT' + 'AAAACCCCG' + 'CAT' + 'TTTTGGGA').modification3p(cy33p)
    .modificationInt(cy3, 3).modificationInt(biotin, 12).modificationInt(cy3, 16);
  const circular = drawStrand(2, 20).to(28).cross(0).to(20).circular().sequence('ACGTTGCAGGCCATTA').modificationInt(cy3, 9);
  const acrossGroups = drawStrand(1, 0).to(8).cross(3).to(0);
  const design = createDesign({
    groups: new Map([
      ['a', createGroup({ grid: 'square', helicesViewOrder: [2, 0, 1] })],
      ['b', createGroup({ grid: 'square', helicesViewOrder: [5, 3, 4] })],
    ]),
    helices: [0, 1, 2, 3, 4, 5].map((idx) =>
      ({ idx, group: idx < 3 ? 'a' : 'b', gridPosition: { h: 0, v: idx }, maxOffset: 40 })),
    strands: [linear, circular, acrossGroups].map((drawing) => drawing.build()),
  });

  test.for<{ name: string; to: Place }>([
    { name: 'right', to: [2, 21, true] },
    { name: 'down', to: [0, 10, true] },
    { name: 'to the other direction', to: [2, 10, false] },
    { name: 'down, left and to the other direction', to: [0, 8, false] },
    { name: 'to the other group', to: [5, 10, true] },
    { name: 'to the other group and direction', to: [3, 13, false] },
  ])('moving $name and back gives the original', ({ to }) => {
    const from: Place = [2, 10, true];
    const there = move(design, [0, 1], from, to);
    expect(there).not.toEqual(design);
    expect(move(there, [0, 1], to, from)).toEqual(design);
  });

  test('a strand in both groups cannot move', () => {
    expectRefused(design, [2], [1, 0, true], [1, 20, true]);
  });
});
