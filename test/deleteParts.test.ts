import { describe, expect, test } from 'vitest';
import type { Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Modification3Prime, Modification5Prime, ModificationInternal } from '../src/state/design.ts';
import { END_MODES, partsOf, type Part, type PartKind, type SelectMode } from '../src/state/parts.ts';
import { strandDnaSequence } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const common = { connectorLength: 4, unknownFields: {} };
const biotin5p: Modification5Prime = { ...common, location: "5'", displayText: 'B', vendorCode: '/5Biosg/' };
const cy33p: Modification3Prime = { ...common, location: "3'", displayText: 'Cy3', vendorCode: '/3Cy3Sp/' };
const cy3: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/' };
const biotin: ModificationInternal = { ...common, location: 'internal', displayText: 'B', vendorCode: '/iBiodT/', allowedBases: ['T'] };

const stateWith = (numHelices: number, ...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(numHelices, 'square'), strands: drawings.map((drawing) => drawing.build()) }),
});

const part = (kind: PartKind, helix: number, forward: boolean, offset: number): Part => ({ kind, helix, forward, offset });

/** Selects these parts and deletes them. */
function deleteSelected(state: AppState, modes: readonly SelectMode[], ...parts: Part[]): AppState {
  const actions: Action[] = [{ type: 'addSelectModes', modes }, { type: 'select', parts, how: 'only' }];
  const selected = actions.reduce(appReducer, state);
  expect(new Set(selected.selection.values())).toEqual(new Set(parts));
  const deleted = appReducer(selected, { type: 'deleteSelected' });
  expect(deleted.selection.size).toBe(0);
  return deleted;
}

/** Only the strands may change. */
function expectStrands(before: AppState, after: AppState, ...expected: Drawing[]): void {
  expect(after.design).toEqual({ ...before.design, strands: expected.map((drawing) => drawing.build()) });
}

describe('three strands on two helices', () => {
  const [forward, both, reverse] = [
    drawStrand(0, 0).to(16), drawStrand(0, 16).to(0).cross(1).to(16), drawStrand(1, 16).to(0),
  ];
  const state = stateWith(2, forward, both, reverse);

  test('deleting two strands', () => {
    const after = deleteSelected(state, ['strand'], part('strand', 0, true, 0), part('strand', 0, false, 15));
    expectStrands(state, after, reverse);
  });

  test('deleting strand ends deletes their domains', () => {
    const after = deleteSelected(state, ['strandEnd3p', 'strandEnd5p'],
      part('strandEnd3p', 0, true, 15), part('strandEnd5p', 0, false, 15), part('strandEnd3p', 1, true, 15));
    expectStrands(state, after, reverse);
  });

  test('deleting a crossover without DNA', () => {
    const after = deleteSelected(state, ['crossover'], part('crossover', 0, false, 0));
    expectStrands(state, after, forward, drawStrand(0, 16).to(0), drawStrand(1, 0).to(16), reverse);
    expect(appReducer(after, { type: 'undo', times: 1 }).design).toBe(state.design);
  });

  test('deleting nothing changes nothing', () => {
    expect(appReducer(state, { type: 'deleteSelected' })).toBe(state);
  });
});

test('deleting a crossover splits the DNA', () => {
  const other = drawStrand(0, 0).to(16).cross(1).to(0).cross(2).to(16)
    .sequence('AGTCAGTCAGTCAGTCCCGGAATTCCGGAATTAAAATTTTCCCCGGGG');
  const state = stateWith(3, other, drawStrand(0, 16).to(0).cross(1).to(16).cross(2).to(0)
    .sequence('GACTGACTGACTGACTAATTCCGGAATTCCGGCCCCGGGGAAAATTTT'));
  expectStrands(state, deleteSelected(state, ['crossover'], part('crossover', 1, true, 15)),
    other,
    drawStrand(0, 16).to(0).cross(1).to(16).sequence('GACTGACTGACTGACTAATTCCGGAATTCCGG'),
    drawStrand(2, 16).to(0).sequence('CCCCGGGGAAAATTTT'));
});

test('deleting a loopout deletes its DNA', () => {
  const state = stateWith(1, drawStrand(0, 0).to(16).loopout(0, 4).to(0).sequence('AGTCAGTCAGTCAGTCAATTGACTGACTGACTGACT'));
  expectStrands(state, deleteSelected(state, ['loopout'], part('loopout', 0, true, 15)),
    drawStrand(0, 0).to(16).sequence('AGTCAGTCAGTCAGTC'), drawStrand(0, 16).to(0).sequence('GACTGACTGACTGACT'));
});

describe('modifications stay on their bases', () => {
  /** Goes back and forth on these helices, with a Cy3 on each of these bases and a biotin 5 bases later. */
  function zigzag(first: number, last: number, ...cy3s: number[]): Drawing {
    const drawing = drawStrand(first, first % 2 === 0 ? 0 : 16);
    for (let helix = first; helix <= last; helix++) {
      drawing.cross(helix).to(helix % 2 === 0 ? 16 : 0);
      if (helix === 0) drawing.deletions(11, 12).modification5p(biotin5p);
      if (helix === 1) drawing.deletions(12).insertions({ offset: 4, length: 1 });
      if (helix === 7) drawing.modification3p(cy33p);
    }
    for (const idx of cy3s) drawing.modificationInt(cy3, idx).modificationInt(biotin, idx + 5);
    return drawing.sequence('T'.repeat(16 * (last - first + 1) - (first === 0 ? 2 : 0)));
  }

  test('after deleting one crossover and then another', () => {
    const state = stateWith(8, zigzag(0, 7, 5, 21, 37, 53, 69, 85, 101, 117));
    const once = deleteSelected(state, ['crossover'], part('crossover', 2, true, 15));
    expectStrands(state, once, zigzag(0, 2, 5, 21, 37), zigzag(3, 7, 7, 23, 39, 55, 71));

    const twice = deleteSelected(once, ['crossover'], part('crossover', 5, false, 0));
    expectStrands(state, twice, zigzag(0, 2, 5, 21, 37), zigzag(3, 5, 7, 23, 39), zigzag(6, 7, 7, 23));
    expect(twice.undoRedo.undo.map((item) => item.design)).toEqual([state.design, once.design]);
  });

  test('after deleting a loopout', () => {
    const state = stateWith(2, drawStrand(0, 16).to(0).loopout(1, 3).to(16).sequence('T'.repeat(35))
      .modificationInt(cy3, 7).modificationInt(biotin, 12).modificationInt(cy3, 23).modificationInt(biotin, 28));
    expectStrands(state, deleteSelected(state, ['loopout'], part('loopout', 0, false, 0)),
      drawStrand(0, 16).to(0).sequence('T'.repeat(16)).modificationInt(cy3, 7).modificationInt(biotin, 12),
      drawStrand(1, 0).to(16).sequence('T'.repeat(16)).modificationInt(cy3, 4).modificationInt(biotin, 9));
  });
});

describe('a circular strand becomes linear', () => {
  const others = [
    drawStrand(0, 0).to(10).cross(1).to(0), drawStrand(0, 15).to(20).cross(1).to(10).cross(0).to(15),
    drawStrand(0, 20).to(30), drawStrand(1, 30).to(20),
  ];
  const withLoopout = drawStrand(0, 30).to(40).loopout(1, 5).to(30).cross(2).to(40).circular();
  const twoDomains = drawStrand(0, 40).to(50).cross(1).to(40).circular();
  const state = stateWith(3, ...others, withLoopout, twoDomains);

  test.for<{ name: string; deleted: Part; expected: Drawing[] }>([
    {
      name: 'the crossover that closes the circle', deleted: part('crossover', 1, false, 40),
      expected: [withLoopout, drawStrand(0, 40).to(50).cross(1).to(40)],
    },
    {
      name: 'another crossover', deleted: part('crossover', 0, true, 49),
      expected: [withLoopout, drawStrand(1, 50).to(40).cross(0).to(50)],
    },
    {
      name: 'a crossover of a strand with a loopout', deleted: part('crossover', 1, false, 30),
      expected: [drawStrand(2, 30).to(40).cross(0, 30).to(40).loopout(1, 5).to(30), twoDomains],
    },
    {
      name: 'a loopout', deleted: part('loopout', 0, true, 39),
      expected: [drawStrand(1, 40).to(30).cross(2).to(40).cross(0, 30).to(40), twoDomains],
    },
  ])('after deleting $name', ({ deleted, expected }) => {
    expectStrands(state, deleteSelected(state, ['crossover', 'loopout'], deleted), ...others, ...expected);
  });

  test('or two strands, after deleting two of its links', () => {
    const after = deleteSelected(state, ['crossover', 'loopout'], part('loopout', 0, true, 39), part('crossover', 2, true, 39));
    expectStrands(state, after, ...others, drawStrand(0, 30).to(40), drawStrand(1, 40).to(30).cross(2).to(40), twoDomains);
  });
});

describe('insertions and deletions', () => {
  const [plain, reverse] = [drawStrand(0, 0).to(32), drawStrand(0, 32).to(0)];

  test.for<[SelectMode & PartKind, (drawing: Drawing) => Drawing]>([
    ['insertion', (drawing) => drawing.insertions({ offset: 16, length: 3 })],
    ['deletion', (drawing) => drawing.deletions(16)],
  ])('deleting an %s leaves the one on the other strand', ([kind, add]) => {
    const other = add(drawStrand(0, 32).to(0));
    const state = stateWith(1, add(drawStrand(0, 0).to(32)), other);
    const once = deleteSelected(state, [kind], part(kind, 0, true, 16));
    expectStrands(state, once, plain, other);
    expectStrands(state, deleteSelected(once, [kind], part(kind, 0, false, 16)), plain, reverse);
  });

  test('deleting several on one strand keeps the DNA and modifications of other bases', () => {
    // offsets 7 to 0: A, C, deletion, GTT at the insertion (the leftmost base is the last T), A, C, G and its insertion T, A
    const state = stateWith(1, drawStrand(0, 8).to(0).deletions(5).insertions({ offset: 4, length: 2 }, { offset: 1, length: 1 })
      .sequence('ACGTTACGTA').modificationInt(cy3, 2).modificationInt(biotin, 4).modificationInt(cy3, 6));
    expectStrands(state, deleteSelected(state, ['insertion', 'deletion'], part('deletion', 0, false, 5), part('insertion', 0, false, 4)),
      drawStrand(0, 8).to(0).insertions({ offset: 1, length: 1 })
        .sequence('AC?TACGTA').modificationInt(biotin, 3).modificationInt(cy3, 5));
  });
});

describe('extensions', () => {
  const drawing = (extend5p: boolean, extend3p: boolean): Drawing => {
    const strand = drawStrand(0, 0);
    if (extend5p) strand.extension(2);
    strand.to(4).cross(1).to(0);
    if (extend3p) strand.extension(3);
    return strand.sequence(`${extend5p ? 'CC' : ''}AAAATTTT${extend3p ? 'GGG' : ''}`).name('extended').label('label')
      .modification5p(biotin5p).modification3p(cy33p).modificationInt(cy3, extend5p ? 3 : 1);
  };
  const state = stateWith(2, drawing(true, true));

  test.for<{ modes: readonly SelectMode[]; name: string; deleted: Part[]; expected: Drawing }>([
    { modes: ['extension'], name: "the 5' extension", deleted: [part('extension5p', 0, true, 0)], expected: drawing(false, true) },
    { modes: ['extension'], name: 'both', deleted: [part('extension5p', 0, true, 0), part('extension3p', 1, false, 0)], expected: drawing(false, false) },
    { modes: END_MODES, name: 'the free end of one', deleted: [part('strandEnd3p', 1, false, 0)], expected: drawing(true, false) },
  ])('deleting $name keeps the rest of the strand', ({ modes, deleted, expected }) => {
    expectStrands(state, deleteSelected(state, modes, ...deleted), expected);
  });

  test('deleting the domain end next to one deletes both', () => {
    expectStrands(state, deleteSelected(state, END_MODES, part('domainEnd5p', 0, true, 0)),
      drawStrand(1, 4).to(0).extension(3).sequence('TTTTGGG').name('extended').modification3p(cy33p));
  });
});

test('deleting modifications changes nothing else', () => {
  const draw = (): Drawing => drawStrand(0, 0).to(8).sequence('ACGTACGT').modificationInt(cy3, 2);
  const state = stateWith(1, draw().modification5p(biotin5p).modification3p(cy33p).modificationInt(biotin, 3));
  const after = deleteSelected(state, ['modification'],
    part('modification5p', 0, true, 0), { ...part('modificationInt', 0, true, 0), baseIdx: 3 });
  expectStrands(state, after, draw().modification3p(cy33p));
});

test.for([true, false])('an insertion and a deletion at the same offset can be deleted separately (forward: %s)', (forward) => {
  const drawing = forward ? drawStrand(0, 0).to(4) : drawStrand(0, 4).to(0);
  const offset = forward ? 1 : 2; // the second base from the 5' end
  const strand = drawing.deletions(offset).insertions({ offset, length: 2 }).sequence('ACGTA').build();
  const state = { ...INITIAL_STATE, design: createDesign({ helices: createHelices(1, 'square'), grid: 'square', strands: [strand] }) };
  const sequenceWithout = (...kinds: ('insertion' | 'deletion')[]) => strandDnaSequence(([
    { type: 'addSelectModes', modes: ['insertion', 'deletion'] },
    { type: 'select', parts: kinds.map((kind) => ({ kind, helix: 0, forward, offset })), how: 'only' },
    { type: 'deleteSelected' },
  ] satisfies Action[]).reduce(appReducer, state).design!.strands[0]!);
  expect(sequenceWithout('deletion')).toBe(forward ? 'ACG?TA' : 'A?CGTA');
  expect(sequenceWithout('insertion')).toBe('ATA');
  expect(sequenceWithout('insertion', 'deletion')).toBe(forward ? 'ACTA' : 'AGTA');
});

test('a circular strand that is opened by deleting its crossover keeps its label', () => {
  const strand = drawStrand(0, 0).to(8).cross(1).to(0).label('L').circular().build();
  const design = createDesign({ helices: createHelices(2, 'square'), grid: 'square', strands: [strand] });
  const opened = ([
    { type: 'addSelectModes', modes: ['crossover'] },
    { type: 'select', parts: [{ kind: 'crossover', helix: 1, forward: false, offset: 0 }], how: 'only' },
    { type: 'deleteSelected' },
  ] satisfies Action[]).reduce(appReducer, { ...INITIAL_STATE, design }).design!.strands;
  expect(opened).toEqual([{ ...strand, circular: false }]);
});

test('and so does one opened by deleting its loopout', () => {
  const strand = drawStrand(0, 0).to(8).loopout(1, 4).to(0).label('L').name('N').circular().build();
  const design = createDesign({ helices: createHelices(2, 'square'), grid: 'square', strands: [strand] });
  const [opened, ...others] = ([
    { type: 'addSelectModes', modes: ['loopout'] },
    { type: 'select', parts: partsOf(strand, 'loopout').map(({ part }) => part), how: 'only' },
    { type: 'deleteSelected' },
  ] satisfies Action[]).reduce(appReducer, { ...INITIAL_STATE, design }).design!.strands;
  expect(others).toEqual([]);
  expect(opened).toMatchObject({ label: 'L', name: 'N', circular: false });
  expect(opened!.substrands.map(({ type }) => type)).toEqual(['domain', 'domain']);
});
