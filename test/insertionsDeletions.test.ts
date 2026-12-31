import { describe, expect, test } from 'vitest';
import type { Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { ModificationInternal } from '../src/state/design.ts';
import { strandDnaSequence, type Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const cy3: ModificationInternal = {
  connectorLength: 4, unknownFields: {}, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/',
};
const KINDS = ['insertion', 'deletion'] as const;
type Kind = typeof KINDS[number];

const stateWith = (numHelices: number, ...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(numHelices, 'square'), strands: drawings.map((drawing) => drawing.build()) }),
});

const at = (helix: number, forward: boolean, offset: number): Address => ({ helix, forward, offset });

const add = (state: AppState, kind: Kind, address: Address, allHelices = false): AppState =>
  appReducer(state, { type: kind === 'insertion' ? 'addInsertion' : 'addDeletion', ...address, allHelices });
const remove = (state: AppState, kind: Kind, address: Address): AppState =>
  appReducer(state, { type: kind === 'insertion' ? 'removeInsertion' : 'removeDeletion', ...address });
const setLengths = (state: AppState, length: number, alsoOpposite: boolean, ...insertions: Address[]): AppState =>
  appReducer(state, { type: 'setInsertionLengths', insertions, length, alsoOpposite });

/** Gives the last domain drawn insertions of 1 base, or deletions, at these offsets. */
const having = (drawing: Drawing, kind: Kind, ...offsets: number[]): Drawing => kind === 'insertion'
  ? drawing.insertions(...offsets.map((offset) => ({ offset, length: 1 }))) : drawing.deletions(...offsets);

/** Only the strands may change. */
function expectStrands(before: AppState, after: AppState, ...expected: Drawing[]): void {
  expect(after.design).toEqual({ ...before.design, strands: expected.map((drawing) => drawing.build()) });
}

const right = (helix = 0): Drawing => drawStrand(helix, 0).to(16);
const left = (helix = 0): Drawing => drawStrand(helix, 16).to(0);

describe.for(KINDS)('%s', (kind) => {
  const other = kind === 'insertion' ? 'deletion' : 'insertion';

  test.for([true, false])('adding and removing it also changes the opposite strand (forward: %s)', (forward) => {
    const state = stateWith(2, right(), left(), right(1));
    const added = add(state, kind, at(0, forward, 8));
    expectStrands(state, added, having(right(), kind, 8), having(left(), kind, 8), right(1));
    expect(added.design!.strands[2]).toBe(state.design!.strands[2]);
    expectStrands(state, remove(added, kind, at(0, forward, 8)), right(), left(), right(1));
  });

  test('adding it can be undone and redone', () => {
    const state = stateWith(1, right(), left());
    const added = add(state, kind, at(0, true, 8));
    expect(added.undoRedo.undo).toEqual([{ description: `add ${kind}`, design: state.design }]);
    const undone = appReducer(added, { type: 'undo', times: 1 });
    expect(undone.design).toBe(state.design);
    expect(appReducer(undone, { type: 'redo', times: 1 }).design).toBe(added.design);
  });

  test('without an opposite strand', () => {
    const state = stateWith(1, right());
    const added = add(state, kind, at(0, true, 8));
    expectStrands(state, added, having(right(), kind, 8));
    expectStrands(state, remove(added, kind, at(0, true, 8)), right());
  });

  test('removing it where only the opposite strand has one', () => {
    const state = stateWith(1, right(), having(left(), kind, 8));
    expectStrands(state, remove(state, kind, at(0, true, 8)), right(), left());
  });

  test('offsets stay sorted', () => {
    const state = stateWith(1, right(), left());
    const after = [8, 3, 12, 5].reduce((before, offset) => add(before, kind, at(0, false, offset)), state);
    expectStrands(state, after, having(right(), kind, 3, 5, 8, 12), having(left(), kind, 3, 5, 8, 12));
    expectStrands(state, remove(after, kind, at(0, true, 5)), having(right(), kind, 3, 8, 12), having(left(), kind, 3, 8, 12));
  });

  test('allHelices changes only helices in the same group', () => {
    const draw = (...offsets: number[]): Drawing[] =>
      [0, 1].flatMap((helix) => [having(right(helix), kind, ...offsets), having(left(helix), kind, ...offsets)]);
    const drawings = (...offsets: number[]) => [...draw(...offsets), right(2), left(2)];
    const design = createDesign({
      helices: createHelices(3, 'square').map((helix) => ({ ...helix, group: helix.idx < 2 ? 'A' : 'B' })),
      groups: new Map([
        ['A', createGroup({ grid: 'square', helicesViewOrder: [0, 1] })], ['B', createGroup({ grid: 'square', helicesViewOrder: [2] })],
      ]),
      strands: drawings().map((drawing) => drawing.build()),
    });
    const state = { ...INITIAL_STATE, design };
    expectStrands(state, add(state, kind, at(1, true, 8), true), ...drawings(8));
  });

  test.for([0, 7, 8, 15])('domains that start or end at the offset have it too (offset %i)', (offset) => {
    // the strand going left on helix 0, and the one going right on helix 1, are nicked between 7 and 8
    const draw = (...having0: boolean[]) => [0, 1].flatMap((helix) => {
      const with_ = (drawing: Drawing, start: number, end: number): Drawing =>
        having0[helix] && start <= offset && offset < end ? having(drawing, kind, offset) : drawing;
      return helix === 0
        ? [with_(right(), 0, 16), with_(drawStrand(0, 16).to(8), 8, 16), with_(drawStrand(0, 8).to(0), 0, 8)]
        : [with_(drawStrand(1, 0).to(8), 0, 8), with_(drawStrand(1, 8).to(16), 8, 16), with_(left(1), 0, 16)];
    });
    const state = stateWith(2, ...draw(false, false));
    for (const forward of [true, false]) {
      const added = add(state, kind, at(0, forward, offset));
      expectStrands(state, added, ...draw(true, false));
      expectStrands(state, add(state, kind, at(0, forward, offset), true), ...draw(true, true));
      expectStrands(state, remove(added, kind, at(0, !forward, offset)), ...draw(false, false));
    }
  });

  test('at the ends of a strand with DNA, the other bases keep theirs', () => {
    const state = stateWith(1, drawStrand(0, 0).to(4).sequence('ACGT'), drawStrand(0, 4).to(0).sequence('ACGT'));
    const sequences = (offset: number) => add(state, kind, at(0, true, offset)).design!.strands.map(strandDnaSequence);
    expect(sequences(0)).toEqual(kind === 'insertion' ? ['A?CGT', 'ACG?T'] : ['CGT', 'ACG']);
    expect(sequences(3)).toEqual(kind === 'insertion' ? ['ACGT?', '?ACGT'] : ['ACG', 'CGT']);
  });

  test.for(KINDS)('is not added to a domain that already has an %s there', (present) => {
    const one = stateWith(1, having(right(), present, 8), left());
    const added = add(one, kind, at(0, false, 8));
    expectStrands(one, added, having(right(), present, 8), having(left(), kind, 8));
    // clicking a domain with the other kind does nothing, so that it does not only change the opposite strand
    expect(add(one, kind, at(0, true, 8))).toEqual(present === kind ? added : one);
    const both = stateWith(1, having(right(), present, 8), having(left(), present, 8));
    expect(add(both, kind, at(0, true, 8))).toBe(both);
  });

  test('nothing to change returns the same state', () => {
    const state = stateWith(2, having(right(), other, 8), having(left(), other, 8));
    expect(add(state, kind, at(1, true, 8))).toBe(state); // no strand
    expect(add(state, kind, at(0, true, 20), true)).toBe(state);
    for (const offset of [5, 8, 20]) expect(remove(state, kind, at(0, true, offset))).toBe(state);
  });
});

test('removing one kind keeps the other at the same offset', () => {
  const state = stateWith(1, right().deletions(8).insertions({ offset: 8, length: 2 }).sequence('AAAAAAAACCTTTTTTT'));
  expectStrands(state, remove(state, 'deletion', at(0, true, 8)),
    right().insertions({ offset: 8, length: 2 }).sequence('AAAAAAAACC?TTTTTTT'));
  expectStrands(state, remove(state, 'insertion', at(0, true, 8)), right().deletions(8).sequence('AAAAAAAATTTTTTT'));
});

describe('DNA and modifications stay on their bases', () => {
  // the base at offset 3 has index 3 when going right, and 4 when going left
  const draw = (forward: boolean, sequence: string, ...modified: number[]): Drawing => {
    const drawing = (forward ? drawStrand(0, 0).to(8) : drawStrand(0, 8).to(0)).sequence(sequence);
    for (const idx of modified) drawing.modificationInt(cy3, idx);
    return drawing;
  };
  const state = stateWith(1, draw(true, 'ACGTACGT', 2, 3, 5), draw(false, 'TTGGCCAA', 2, 4, 6));

  test('insertion', () => {
    const added = add(state, 'insertion', at(0, true, 3));
    expectStrands(state, added,
      having(draw(true, 'ACGT?ACGT', 2, 3, 6), 'insertion', 3), having(draw(false, 'TTGG?CCAA', 2, 5, 7), 'insertion', 3));
    expectStrands(state, remove(added, 'insertion', at(0, false, 3)), draw(true, 'ACGTACGT', 2, 3, 5), draw(false, 'TTGGCCAA', 2, 4, 6));
  });

  test('deletion', () => {
    const added = add(state, 'deletion', at(0, true, 3));
    expectStrands(state, added,
      having(draw(true, 'ACGACGT', 2, 4), 'deletion', 3), having(draw(false, 'TTGGCAA', 2, 5), 'deletion', 3));
    expectStrands(state, remove(added, 'deletion', at(0, false, 3)), draw(true, 'ACG?ACGT', 2, 5), draw(false, 'TTGG?CAA', 2, 6));
  });

  test('changing the length of an insertion', () => {
    const withLength = (drawing: Drawing, length: number): Drawing => drawing.insertions({ offset: 3, length });
    const before = stateWith(1,
      withLength(draw(true, 'ACGTAGCACGT', 4, 6, 8), 3), withLength(draw(false, 'TTGGCTGACAA', 4, 7, 9), 3));
    expectStrands(before, setLengths(before, 1, true, at(0, true, 3)),
      withLength(draw(true, 'ACGTAACGT', 4, 6), 1), withLength(draw(false, 'TTGGGACAA', 5, 7), 1));
    expectStrands(before, setLengths(before, 5, true, at(0, true, 3)),
      withLength(draw(true, 'ACGTAGC??ACGT', 4, 6, 10), 5), withLength(draw(false, 'TTGG??CTGACAA', 6, 9, 11), 5));
  });

  test.for<[Kind, string, number[]]>([
    ['insertion', 'ACGT?ACGTCCCTTGG?CCAA', [6, 10, 17, 19]],
    ['deletion', 'ACGACGTCCCTTGGCAA', [4, 8, 15]],
  ])('%s in a hairpin with both domains in one strand', ([kind, sequence, modified]) => {
    // index 15 is the base at offset 3 going left
    const hairpin = (dna: string, idxs: readonly number[], ...offsets: number[]): Drawing => {
      const drawing = having(having(drawStrand(0, 0).to(8), kind, ...offsets).loopout(0, 3).to(0), kind, ...offsets).sequence(dna);
      for (const idx of idxs) drawing.modificationInt(cy3, idx);
      return drawing;
    };
    const before = stateWith(1, hairpin('ACGTACGTCCCTTGGCCAA', [5, 9, 15, 17]));
    for (const forward of [true, false]) {
      const added = add(before, kind, at(0, forward, 3));
      expectStrands(before, added, hairpin(sequence, modified, 3));
      expectStrands(before, remove(added, kind, at(0, forward, 3)), kind === 'insertion'
        ? hairpin('ACGTACGTCCCTTGGCCAA', [5, 9, 15, 17]) : hairpin('ACG?ACGTCCCTTGG?CAA', [5, 9, 17]));
    }
  });
});

test('strands with complementary DNA stay complementary', () => {
  const complement = (dna: string): string => [...dna].reverse().map((base) => ({ A: 'T', C: 'G', G: 'C', T: 'A' })[base] ?? '?').join('');
  const duplex = (dna: string, length: number): AppState => {
    const drawings = [drawStrand(0, 0).to(8).sequence(dna), drawStrand(0, 8).to(0).sequence(complement(dna))];
    return stateWith(1, ...drawings.map((drawing) => length > 0 ? drawing.insertions({ offset: 3, length }) : drawing));
  };
  const [plain, inserted] = [duplex('ACGTTGCA', 0), duplex('ACGTCCTGCA', 2)];
  for (const [state, expected] of [
    [add(plain, 'insertion', at(0, true, 3)), 'ACGT?TGCA'],
    [add(plain, 'deletion', at(0, true, 3)), 'ACGTGCA'],
    [remove(add(plain, 'deletion', at(0, true, 3)), 'deletion', at(0, false, 3)), 'ACG?TGCA'],
    [remove(inserted, 'insertion', at(0, true, 3)), 'ACGTTGCA'],
    [setLengths(inserted, 1, true, at(0, true, 3)), 'ACGTCTGCA'],
    [setLengths(inserted, 3, true, at(0, true, 3)), 'ACGTCC?TGCA'],
  ] as const) {
    expect(state.design!.strands.map(strandDnaSequence)).toEqual([expected, complement(expected)]);
  }
});

describe('setInsertionLengths', () => {
  const draw = (drawing: Drawing, ...lengths: [number, number]): Drawing =>
    drawing.insertions({ offset: 4, length: lengths[0] }, { offset: 8, length: lengths[1] });
  const state = stateWith(2, draw(right(), 3, 1), draw(left(), 3, 1), draw(right(1), 2, 2));

  test('changes one insertion, and the opposite one only if asked to', () => {
    expectStrands(state, setLengths(state, 5, false, at(0, true, 4)), draw(right(), 5, 1), draw(left(), 3, 1), draw(right(1), 2, 2));
    expectStrands(state, setLengths(state, 5, true, at(0, true, 4)), draw(right(), 5, 1), draw(left(), 5, 1), draw(right(1), 2, 2));
  });

  test('changes several insertions, undone together', () => {
    const several = [at(0, true, 4), at(0, true, 8), at(1, true, 8)];
    const after = setLengths(state, 3, false, ...several);
    expectStrands(state, after, draw(right(), 3, 3), draw(left(), 3, 1), draw(right(1), 2, 3));
    expect(appReducer(after, { type: 'undo', times: 1 }).design).toBe(state.design);
    // giving both directions changes each only once
    expectStrands(state, setLengths(state, 4, true, ...several, at(0, false, 4)),
      draw(right(), 4, 4), draw(left(), 4, 4), draw(right(1), 2, 4));
  });

  test('also changes an opposite insertion if the given one already has this length, or does not exist', () => {
    const uneven = stateWith(1, draw(right(), 3, 1), left().insertions({ offset: 4, length: 1 }));
    expectStrands(uneven, setLengths(uneven, 3, true, at(0, true, 4)), draw(right(), 3, 1), left().insertions({ offset: 4, length: 3 }));
    expectStrands(uneven, setLengths(uneven, 3, true, at(0, false, 8)), draw(right(), 3, 3), left().insertions({ offset: 4, length: 1 }));
  });

  test.for<[string, number, Address[]]>([
    ['the same length', 3, [at(0, true, 4)]], ['length 0', 0, [at(0, true, 4)]],
    ['no insertion there', 5, [at(0, true, 5), at(1, false, 3)]], ['none given', 5, []],
  ])('%s changes nothing', ([, length, insertions]) => {
    expect(setLengths(state, length, true, ...insertions)).toBe(state);
  });
});

test('without a design, nothing happens', () => {
  const action: Action = { type: 'addInsertion', ...at(0, true, 8), allHelices: true };
  expect(appReducer(INITIAL_STATE, action)).toBe(INITIAL_STATE);
});

test('a deletion never leaves a domain without bases', () => {
  // on helix 0, the strand going left has one base left at 5; on helix 1, both have more
  const short = drawStrand(0, 6).to(4).deletions(4), long = [right(), right(1), left(1)];
  const state = stateWith(2, short, ...long);
  for (const forward of [true, false]) expect(add(state, 'deletion', at(0, forward, 5))).toBe(state);
  // the other helices still get it
  expectStrands(state, add(state, 'deletion', at(1, true, 5), true), short, right(), right(1).deletions(5), left(1).deletions(5));
  expectStrands(state, add(state, 'insertion', at(0, true, 5)),
    drawStrand(0, 6).to(4).deletions(4).insertions({ offset: 5, length: 1 }), right().insertions({ offset: 5, length: 1 }), right(1), left(1));
});
