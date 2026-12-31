import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices, type HelixFields } from '../src/state/createDesign.ts';
import type { ModificationInternal } from '../src/state/design.ts';
import { strandDnaSequence, type DomainEnd } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const cy3: ModificationInternal = {
  connectorLength: 4, unknownFields: {}, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/',
};

/** Two helices with offsets 0 to 16, unless `helix` says otherwise. */
const stateWith = (drawings: Drawing[], helix: Partial<HelixFields> = {}): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({
    helices: createHelices(2, 'square').map((fields) => ({ minOffset: 0, maxOffset: 16, ...fields, ...helix })),
    strands: drawings.map((drawing) => drawing.build()),
  }),
});

const end5p = (helix: number, forward: boolean, offset: number): DomainEnd => ({ helix, forward, offset, is5p: true });
const end3p = (helix: number, forward: boolean, offset: number): DomainEnd => ({ helix, forward, offset, is5p: false });

const move = (state: AppState, delta: number, ...ends: DomainEnd[]): AppState => appReducer(state, { type: 'moveEnds', ends, delta });

/** Only the strands may change. */
function expectStrands(before: AppState, after: AppState, ...expected: Drawing[]): void {
  expect(after.design).toEqual({ ...before.design, strands: expected.map((drawing) => drawing.build()) });
}

const sequences = (state: AppState): (string | undefined)[] => state.design!.strands.map(strandDnaSequence);

describe('one helix with a strand in each direction', () => {
  const right = (start = 0, end = 16): Drawing => drawStrand(0, start).to(end);
  const left = (start = 0, end = 16): Drawing => drawStrand(0, end).to(start);
  const state = stateWith([right(), left()]);

  test.for<[string, DomainEnd, number, Drawing, Drawing]>([
    ["5' end going right", end5p(0, true, 0), 3, right(3), left()],
    ["3' end going right", end3p(0, true, 15), -12, right(0, 4), left()],
    ["5' end going left", end5p(0, false, 15), -12, right(), left(0, 4)],
    ["3' end going left", end3p(0, false, 0), 3, right(), left(3)],
  ])('%s', ([, end, delta, ...expected]) => {
    expectStrands(state, move(state, delta, end), ...expected);
  });

  test('ends of two strands', () => {
    expectStrands(state, move(state, 3, end5p(0, true, 0), end3p(0, false, 0)), right(3), left(3));
  });

  test('two moves, each undone', () => {
    const first = move(state, 3, end5p(0, true, 0));
    const second = move(first, -11, end5p(0, false, 15));
    expectStrands(state, second, right(3), left(0, 5));
    expect(second.undoRedo.undo).toEqual([
      { description: 'move DNA ends', design: state.design }, { description: 'move DNA ends', design: first.design },
    ]);
    const undone = appReducer(second, { type: 'undo', times: 1 });
    expect(undone.design).toBe(first.design);
    expect(appReducer(undone, { type: 'undo', times: 1 }).design).toBe(state.design);
    expect(appReducer(undone, { type: 'redo', times: 1 }).design).toBe(second.design);
  });

  test('delta 0, and ends that do not exist, change nothing', () => {
    expect(move(state, 0, end5p(0, true, 0))).toBe(state);
    expect(move(state, 3, end5p(0, true, 5), end3p(0, true, 0), end5p(1, true, 0))).toBe(state);
    expect(move(state, 3)).toBe(state);
  });
});

describe('helix offsets', () => {
  test('ends stop at the minimum and maximum offset (issue 77)', () => {
    const state = stateWith([drawStrand(0, 4).to(11), drawStrand(0, 11).to(4)]);
    expectStrands(state, move(state, -10, end5p(0, true, 4)), drawStrand(0, 0).to(11), drawStrand(0, 11).to(4));
    expectStrands(state, move(state, 9, end3p(0, true, 10)), drawStrand(0, 4).to(16), drawStrand(0, 11).to(4));
  });

  test('a negative minimum offset', () => {
    const state = stateWith([drawStrand(0, 0).to(8)], { minOffset: -8 });
    expectStrands(state, move(state, -20, end5p(0, true, 0)), drawStrand(0, -8).to(8));
    expectStrands(state, move(state, 20, end3p(0, true, 7)), drawStrand(0, 0).to(16));
    const atMax = move(state, 20, end3p(0, true, 7));
    expect(move(atMax, 1, end3p(0, true, 15))).toBe(atMax);
  });
});

describe('limits from other domains', () => {
  const [a, b, c] = [drawStrand(0, 0).to(4), drawStrand(0, 6).to(12), drawStrand(0, 12).to(16)];
  const opposite = drawStrand(0, 16).to(0);
  const state = stateWith([a, b, c, opposite]);

  test('an end stops next to the nearest end in the same direction', () => {
    expectStrands(state, move(state, -5, end5p(0, true, 6)), a, drawStrand(0, 4).to(12), c, opposite);
    expect(move(state, 3, end3p(0, true, 11))).toBe(state);
  });

  test('a domain keeps at least two bases if one end moves', () => {
    expectStrands(state, move(state, 10, end5p(0, true, 6)), a, drawStrand(0, 10).to(12), c, opposite);
    expectStrands(state, move(state, -10, end3p(0, true, 11)), a, drawStrand(0, 6).to(8), c, opposite);
  });

  test('a domain with one base keeps it', () => {
    const one = stateWith([drawStrand(0, 5).to(6)]);
    expect(move(one, 3, end5p(0, true, 5))).toBe(one);
    expect(move(one, -3, end3p(0, true, 5))).toBe(one);
    expectStrands(one, move(one, -3, end5p(0, true, 5)), drawStrand(0, 2).to(6));
    expectStrands(one, move(one, 3, end5p(0, true, 5), end3p(0, true, 5)), drawStrand(0, 8).to(9));
  });

  test('ends that move together on the same helix leave room for each other', () => {
    const [d1, d2] = [drawStrand(0, 0).to(4), drawStrand(0, 4).to(16)];
    const two = stateWith([d1, d2, drawStrand(1, 0).to(4)]);
    const both = [end3p(0, true, 3), end5p(0, true, 4)];
    expectStrands(two, move(two, -2, ...both), drawStrand(0, 0).to(2), drawStrand(0, 2).to(16), drawStrand(1, 0).to(4));
    expectStrands(two, move(two, 2, ...both), drawStrand(0, 0).to(6), drawStrand(0, 6).to(16), drawStrand(1, 0).to(4));
    expectStrands(two, move(two, -5, ...both), drawStrand(0, 0).to(2), drawStrand(0, 2).to(16), drawStrand(1, 0).to(4));
    // an end at the same offset on another helix does not make room
    expectStrands(two, move(two, -2, end5p(0, true, 4), end3p(1, true, 3)), d1, d2, drawStrand(1, 0).to(2));
  });
});

test('both ends of a domain remove the insertions and deletions either one passes', () => {
  const draw = (drawing: Drawing, insertion: boolean, deletion: boolean): Drawing =>
    drawing.insertions(...insertion ? [{ offset: 6, length: 1 }] : []).deletions(...deletion ? [10] : []);
  const state = stateWith([draw(drawStrand(0, 4).to(12), true, true), draw(drawStrand(0, 16).to(0), true, true)]);
  const both = [end5p(0, true, 4), end3p(0, true, 11)];
  expectStrands(state, move(state, 3, ...both), draw(drawStrand(0, 7).to(15), false, true), draw(drawStrand(0, 16).to(0), false, true));
  expectStrands(state, move(state, -3, ...both), draw(drawStrand(0, 1).to(9), true, false), draw(drawStrand(0, 16).to(0), true, false));
});

describe('ends inside a strand', () => {
  test('at a crossover', () => {
    const state = stateWith([drawStrand(0, 0).to(8).cross(1).to(0)]);
    expectStrands(state, move(state, -2, end3p(0, true, 7)), drawStrand(0, 0).to(6).cross(1, 8).to(0));
    expectStrands(state, move(state, 3, end5p(1, false, 7)), drawStrand(0, 0).to(8).cross(1, 11).to(0));
  });

  test('at a loopout', () => {
    const state = stateWith([drawStrand(0, 0).to(8).loopout(1, 3).to(0)]);
    expectStrands(state, move(state, 2, end5p(1, false, 7)), drawStrand(0, 0).to(8).loopout(1, 3, 10).to(0));
    expectStrands(state, move(state, -2, end3p(0, true, 7)), drawStrand(0, 0).to(6).loopout(1, 3, 8).to(0));
  });

  test('in a circular strand', () => {
    const state = stateWith([drawStrand(0, 0).to(8).cross(1).to(0).circular()]);
    expectStrands(state, move(state, 2, end5p(0, true, 0)), drawStrand(0, 2).to(8).cross(1, 8).to(0).circular());
    expectStrands(state, move(state, 2, end3p(1, false, 0)), drawStrand(0, 0).to(8).cross(1).to(2).circular());
  });

  test('next to extensions', () => {
    const draw = (start: number, end: number, sequence: string): Drawing =>
      drawStrand(0, start).extension(3).to(end).extension(2).sequence(sequence);
    const state = stateWith([draw(4, 12, 'TTTACGTACGTGG')]);
    expectStrands(state, move(state, 2, end5p(0, true, 4)), draw(6, 12, 'TTTGTACGTGG'));
    expectStrands(state, move(state, 2, end3p(0, true, 11)), draw(4, 14, 'TTTACGTACGT??GG'));
  });
});

describe('DNA and modifications stay on their bases', () => {
  // the modified base is the one at offset 7
  const draw = (forward: boolean, start: number, end: number, sequence: string, modified: number): Drawing =>
    (forward ? drawStrand(0, start).to(end) : drawStrand(0, end).to(start)).sequence(sequence).modificationInt(cy3, modified);

  test.for<[string, boolean, DomainEnd, number, Drawing]>([
    ["going right, 5' end shrinks", true, end5p(0, true, 4), 2, draw(true, 6, 12, 'GTACGT', 1)],
    ["going right, 5' end grows", true, end5p(0, true, 4), -2, draw(true, 2, 12, '??ACGTACGT', 5)],
    ["going right, 3' end shrinks", true, end3p(0, true, 11), -2, draw(true, 4, 10, 'ACGTAC', 3)],
    ["going right, 3' end grows", true, end3p(0, true, 11), 2, draw(true, 4, 14, 'ACGTACGT??', 3)],
    ["going left, 5' end shrinks", false, end5p(0, false, 11), -2, draw(false, 4, 10, 'GTACGT', 2)],
    ["going left, 5' end grows", false, end5p(0, false, 11), 2, draw(false, 4, 14, '??ACGTACGT', 6)],
    ["going left, 3' end shrinks", false, end3p(0, false, 4), 2, draw(false, 6, 12, 'ACGTAC', 4)],
    ["going left, 3' end grows", false, end3p(0, false, 4), -2, draw(false, 2, 12, 'ACGTACGT??', 4)],
  ])('%s', ([, forward, end, delta, expected]) => {
    const state = stateWith([draw(forward, 4, 12, 'ACGTACGT', forward ? 3 : 4)]);
    expectStrands(state, move(state, delta, end), expected);
  });

  test('with insertions and deletions, which are removed on both strands when passed', () => {
    // going right: 4 A, 5 C, 6 deleted, 7 G, 8 TAC, 9 G, 10 T, 11 A; going left the complement
    const draw = (forward: boolean, start: number, sequence: string, deletion: boolean, insertion: boolean, modified?: number) => {
      const drawing = (forward ? drawStrand(0, start).to(12) : drawStrand(0, 12).to(start)).sequence(sequence)
        .deletions(...deletion ? [6] : []).insertions(...insertion ? [{ offset: 8, length: 2 }] : []);
      return modified === undefined ? drawing : drawing.modificationInt(cy3, modified);
    };
    const state = stateWith([draw(true, 4, 'ACGTACGTA', true, true, 2), draw(false, 4, 'TACGTACGT', true, true)]);
    expectStrands(state, move(state, 2, end5p(0, true, 4)),
      draw(true, 6, 'GTACGTA', true, true, 0), draw(false, 4, 'TACGTACGT', true, true));
    expectStrands(state, move(state, 4, end5p(0, true, 4)),
      draw(true, 8, 'TACGTA', false, true), draw(false, 4, 'TACGTAC?GT', false, true));
    expectStrands(state, move(state, 5, end5p(0, true, 4)),
      draw(true, 9, 'GTA', false, false), draw(false, 4, 'TACAC?GT', false, false));
  });
});

describe('insertions and deletions passed over (issue 92)', () => {
  test.for(['insertion', 'deletion'] as const)('%s', (kind) => {
    const having = (drawing: Drawing): Drawing =>
      kind === 'insertion' ? drawing.insertions({ offset: 15, length: 1 }) : drawing.deletions(15);
    const state = stateWith([having(drawStrand(0, 0).to(32)), having(drawStrand(0, 32).to(0))], { maxOffset: 32 });
    expectStrands(state, move(state, 16, end5p(0, true, 0)), drawStrand(0, 16).to(32), drawStrand(0, 32).to(0));
    // one that the end stops on stays
    expectStrands(state, move(state, 15, end5p(0, true, 0)), having(drawStrand(0, 15).to(32)), having(drawStrand(0, 32).to(0)));
    expectStrands(state, move(state, -16, end3p(0, true, 31)), having(drawStrand(0, 0).to(16)), having(drawStrand(0, 32).to(0)));
  });

  test('deletions that would leave no base are removed', () => {
    const opposite = (...deletions: number[]): Drawing => drawStrand(0, 16).to(0).deletions(...deletions);
    const state = stateWith([drawStrand(0, 4).to(12).deletions(5, 10, 11), opposite(5, 10, 11)]);
    expectStrands(state, move(state, 6, end5p(0, true, 4)), drawStrand(0, 10).to(12).deletions(11), opposite(11));
    expectStrands(state, move(state, 5, end5p(0, true, 4)), drawStrand(0, 9).to(12).deletions(10, 11), opposite(10, 11));
    // a domain whose other end moves too
    expectStrands(state, move(state, -1, end3p(0, true, 11)), drawStrand(0, 4).to(11).deletions(5, 10), opposite(5, 10));
  });

  test('the opposite strand has an extension and a loopout before that domain', () => {
    const opposite = (deletion: boolean): Drawing =>
      drawStrand(1, 0).extension(2).to(16).deletions(6).loopout(0, 3, 16).to(0).deletions(...deletion ? [6] : []);
    const state = stateWith([drawStrand(0, 4).to(12).deletions(6), opposite(true)]);
    expectStrands(state, move(state, 4, end5p(0, true, 4)), drawStrand(0, 8).to(12), opposite(false));
  });
});

describe('found in review', () => {
  test.for([3, -3])('domains with one base next to each other, moving together by %i, stop at the one that does not move', (delta) => {
    const step = Math.sign(delta), at = [10, 10 + step], one = (offset: number) => drawStrand(0, offset).to(offset + 1);
    const state = stateWith([...at, 10 + 3 * step].map(one));
    const after = move(state, delta, ...at.flatMap((offset) => [end5p(0, true, offset), end3p(0, true, offset)]));
    expectStrands(state, after, ...[...at.map((offset) => offset + step), 10 + 3 * step].map(one));
  });

  test('ends moving to the end of the helix leave room for each other', () => {
    const state = stateWith([drawStrand(0, 5).to(10), drawStrand(0, 12).to(16)]);
    expectStrands(state, move(state, -100, end5p(0, true, 5), end3p(0, true, 9), end5p(0, true, 12)),
      drawStrand(0, 0).to(2), drawStrand(0, 2).to(16));
    expectStrands(state, move(state, 100, end3p(0, true, 9), end5p(0, true, 12), end3p(0, true, 15)),
      drawStrand(0, 5).to(14), drawStrand(0, 14).to(16));
  });

  test('the other end of a domain with one base does not move with the selected one', () => {
    const state = stateWith([drawStrand(0, 5).to(8), drawStrand(0, 10).to(11)]);
    expectStrands(state, move(state, 5, end3p(0, true, 7), end5p(0, true, 10)), drawStrand(0, 5).to(10), drawStrand(0, 10).to(11));
  });

  test('an insertion or deletion at the end that does not move stays on both strands', () => {
    const forward = (start: number, end: number): Drawing => drawStrand(0, start).to(end).insertions({ offset: 9, length: 2 }).deletions(2);
    const reverse = drawStrand(0, 16).to(0).insertions({ offset: 9, length: 2 }).deletions(2);
    const state = stateWith([forward(2, 10), reverse]);
    expectStrands(state, move(state, -2, end5p(0, true, 2)), forward(0, 10), reverse);
    expectStrands(state, move(state, 2, end3p(0, true, 9)), forward(2, 12), reverse);
  });

  test('nothing changes on the opposite strand if the end cannot move', () => {
    const state = stateWith([drawStrand(0, 0).to(10).deletions(9), drawStrand(0, 10).to(16), drawStrand(0, 16).to(0).deletions(9)]);
    expect(move(state, 2, end3p(0, true, 9))).toBe(state);
  });

  test('removing an insertion leaves a deletion at another offset of the same domain', () => {
    const reverse = (insertion: boolean): Drawing =>
      drawStrand(0, 16).to(0).insertions(...insertion ? [{ offset: 3, length: 1 }] : []).deletions(7);
    const state = stateWith([drawStrand(0, 2).to(12).insertions({ offset: 3, length: 1 }), reverse(true)]);
    expectStrands(state, move(state, 2, end5p(0, true, 2)), drawStrand(0, 4).to(12), reverse(false));
  });
});

describe('DNA changes only next to the end that moves', () => {
  test('trimming', () => {
    const state = stateWith([drawStrand(0, 0).to(8).cross(1).to(0).sequence('AAAAAAAAGGGGGGGG')]);
    expect(sequences(move(state, 4, end5p(0, true, 0)))).toEqual(['AAAAGGGGGGGG']);
  });

  test('padding at the 5\' end, not the 3\' end of the domain as in scadnano', () => {
    const state = stateWith([drawStrand(1, 8).to(0).cross(0).to(8).sequence('GGGGGGGGAAAAAAAA')]);
    expect(sequences(move(state, 3, end5p(1, false, 7)))).toEqual(['???GGGGGGGGAAAAAAAA']);
  });
});
