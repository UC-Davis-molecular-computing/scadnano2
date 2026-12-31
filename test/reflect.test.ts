import { expect, test } from 'vitest';
import { describeAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { Design, Domain, Strand } from '../src/state/design.ts';
import { domainsOf, strandDnaSequence, type Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

const reflect = (design: Design, strands: Address[], horizontal: boolean, reversePolarity = false): Design => {
  const after = appReducer({ ...INITIAL_STATE, design }, { type: 'reflectStrands', strands, horizontal, reversePolarity }).design!;
  checkDesign(after);
  return after;
};
const span = (d: Domain) => [d.helix, d.forward, d.start, d.end];
const spans = (strand: Strand) => domainsOf(strand).map(span);

// on helices 0 to 2: from offset 0 to 10 forward on helix 0, then back from 10 to 4 on helix 1
const strand = { ...drawStrand(0, 0).to(10).cross(1).to(4).build(), name: 's' };
const design = createDesign({ helices: createHelices(3, 'square'), grid: 'square', strands: [strand] });
const at: Address = { helix: 0, forward: true, offset: 0 };

test('left to right: offsets mirror within the strands, domains change direction, and the 5\' end stays on its helix', () => {
  expect(spans(reflect(design, [at], true).strands[0]!)).toEqual([[0, false, 0, 10], [1, true, 0, 6]]);
});

test('left to right with reversed polarity: domains keep their direction and the 5\' end goes to the other helix', () => {
  expect(spans(reflect(design, [at], true, true).strands[0]!)).toEqual([[1, false, 0, 6], [0, true, 0, 10]]);
});

test('top to bottom: helices mirror in the order of the group', () => {
  expect(spans(reflect(design, [at], false).strands[0]!)).toEqual([[0, true, 4, 10], [1, false, 0, 10]]);
  expect(spans(reflect(design, [at], false, true).strands[0]!)).toEqual([[1, true, 0, 10], [0, false, 4, 10]]);
});

test('each base goes to its mirrored place, with deletions and insertions', () => {
  const withDna = createDesign({
    helices: createHelices(1, 'square'), grid: 'square',
    strands: [drawStrand(0, 2).to(8).deletions(3).insertions({ offset: 6, length: 2 }).sequence('ACGTTGC').build()],
  });
  // offsets 2 to 7 hold A, C, (deleted), G, T T G (an insertion of 2 at 6), C; mirrored within 2 to 8, offset o goes to
  // 9 - o, and the domain now reads from right to left
  const after = reflect(withDna, [{ helix: 0, forward: true, offset: 2 }], true).strands[0]!;
  expect(domainsOf(after)[0]).toMatchObject({ forward: false, start: 2, end: 8, deletions: [6], insertions: [{ offset: 3, length: 2 }] });
  expect(strandDnaSequence(after)).toBe('ACGTTGC');
});

test('internal modifications stay on their bases', () => {
  const biotin = { location: 'internal', displayText: 'B', vendorCode: '/iBiodT/', connectorLength: 1, allowedBases: ['T'], unknownFields: {} } as const;
  // the only Ts are those with a modification
  const drawing = () => drawStrand(0, 0).to(6).loopout(1, 3).to(1).sequence('CCTCCCGTGAAATA').modificationInt(biotin, 2).modificationInt(biotin, 7).modificationInt(biotin, 12);
  for (const strand of [drawing().build(), { ...drawing().build(), circular: true }]) {
    const modified = createDesign({ helices: createHelices(3, 'square'), grid: 'square', strands: [strand] });
    for (const horizontal of [true, false]) for (const reversePolarity of [true, false]) {
      const after = reflect(modified, [at], horizontal, reversePolarity).strands[0]!, sequence = strandDnaSequence(after)!;
      expect(after).not.toBe(strand);
      expect([...after.modificationsInt.keys()].sort((a, b) => a - b)).toEqual([...sequence].flatMap((base, i) => base === 'T' ? [i] : []));
    }
  }
  // also if the strand is its own mirror image, except for them
  const symmetric = createDesign({ helices: createHelices(2, 'square'), grid: 'square',
    strands: [drawStrand(0, 0).to(6).cross(1).to(0).modificationInt({ ...biotin, allowedBases: undefined }, 4).build()] });
  expect([...reflect(symmetric, [at], false).strands[0]!.modificationsInt.keys()]).toEqual([10]);
});

test('refuses strands in two groups, or mirrored onto other domains; a strand that is its own mirror image stays the same', () => {
  const groups = new Map([['a', createGroup({ grid: 'square', helicesViewOrder: [0] })], ['b', createGroup({ grid: 'square', helicesViewOrder: [1] })]]);
  const twoGroups = createDesign({
    helices: [{ idx: 0, group: 'a', gridPosition: { h: 0, v: 0 } }, { idx: 1, group: 'b', gridPosition: { h: 0, v: 0 } }],
    groups, strands: [drawStrand(0, 0).to(4).cross(1).to(0).build()],
  });
  expect(reflect(twoGroups, [{ helix: 0, forward: true, offset: 0 }], true)).toBe(twoGroups);
  const blocked = createDesign({
    helices: createHelices(1, 'square'), grid: 'square', strands: [drawStrand(0, 0).to(4).build(), drawStrand(0, 4).to(0).build()],
  });
  expect(reflect(blocked, [{ helix: 0, forward: true, offset: 0 }], true)).toBe(blocked);
  const symmetric = createDesign({ helices: createHelices(1, 'square'), grid: 'square', strands: [drawStrand(0, 0).to(10).build()] });
  expect(reflect(symmetric, [{ helix: 0, forward: true, offset: 0 }], false, true)).toBe(symmetric);
});

test('a helix gets longer where a mirrored strand goes past its end', () => {
  const short = createDesign({
    helices: createHelices(2, 'square').map((h) => h.idx === 1 ? { ...h, minOffset: 8, maxOffset: 20 } : { ...h, maxOffset: 20 }),
    grid: 'square', strands: [drawStrand(0, 0).to(4).build(), drawStrand(1, 10).to(20).build()],
  });
  // within 0 to 20 together, the domain on helix 1 goes to offsets 0 to 10
  const after = reflect(short, [{ helix: 0, forward: true, offset: 0 }, { helix: 1, forward: true, offset: 10 }], true);
  expect([after.helices.get(1)!.minOffset, after.helices.get(1)!.maxOffset]).toEqual([0, 20]);
});

test('descriptions', () => {
  expect(describeAction({ type: 'reflectStrands', strands: [at], horizontal: true, reversePolarity: false })).toBe('reflect strand horizontally');
  expect(describeAction({ type: 'reflectStrands', strands: [at, at], horizontal: false, reversePolarity: true })).toBe('reflect strands vertically');
});
