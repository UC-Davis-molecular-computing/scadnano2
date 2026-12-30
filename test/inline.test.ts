import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Grid, Helix, Insertion, ModificationInternal } from '../src/state/design.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;
type Fields = Partial<Omit<Helix, 'idx'>>;

/** All helices have these fields, and end at offset 24 if not given. */
const stateWith = (numHelices: number, drawings: readonly Drawing[], fields: Fields = {}, grid: Grid = 'square'): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({
    helices: createHelices(numHelices, grid).map((helix) => ({ ...helix, maxOffset: 24, ...fields })), grid,
    strands: drawings.map((drawing) => drawing.build()),
  }),
});

const inline = (state: AppState): AppState => appReducer(state, { type: 'inlineInsertionsDeletions' });

/** Only the strands and these helices may change. */
function expectInlined(before: AppState, drawings: readonly Drawing[], changedHelices: Readonly<Record<number, Fields>>): void {
  const design = before.design!;
  const helices = new Map([...design.helices].map(([idx, helix]) => [idx, { ...helix, ...changedHelices[idx] }]));
  expect(inline(before).design).toEqual({ ...design, helices, strands: drawings.map((drawing) => drawing.build()) });
}

const ins = (offset: number, length: number): Insertion => ({ offset, length });

describe('one domain', () => {
  test.for<{ name: string; end: number; deletions?: number[]; insertions?: Insertion[]; newEnd: number; ticks: number[] }>([
    { name: 'one deletion', end: 8, deletions: [4], newEnd: 7, ticks: [0, 7, 15, 23] },
    { name: 'two deletions', end: 8, deletions: [2, 4], newEnd: 6, ticks: [0, 6, 14, 22] },
    { name: 'one insertion', end: 8, insertions: [ins(4, 1)], newEnd: 9, ticks: [0, 9, 17, 25] },
    { name: 'two insertions', end: 8, insertions: [ins(2, 3), ins(4, 1)], newEnd: 12, ticks: [0, 12, 20, 28] },
    { name: 'a deletion and an insertion', end: 8, deletions: [4], insertions: [ins(2, 3)], newEnd: 10, ticks: [0, 10, 18, 26] },
    { name: 'both at one offset', end: 8, deletions: [4], insertions: [ins(4, 3)], newEnd: 10, ticks: [0, 10, 18, 26] },
    { name: 'a deletion right of a major tick', end: 12, deletions: [9], newEnd: 11, ticks: [0, 8, 15, 23] },
    { name: 'a deletion on a major tick', end: 12, deletions: [8], newEnd: 11, ticks: [0, 8, 15, 23] },
    { name: 'a deletion left of a major tick', end: 12, deletions: [7], newEnd: 11, ticks: [0, 7, 15, 23] },
    { name: 'an insertion right of a major tick', end: 12, insertions: [ins(9, 1)], newEnd: 13, ticks: [0, 8, 17, 25] },
    { name: 'an insertion on a major tick', end: 12, insertions: [ins(8, 1)], newEnd: 13, ticks: [0, 8, 17, 25] },
    { name: 'an insertion left of a major tick', end: 12, insertions: [ins(7, 1)], newEnd: 13, ticks: [0, 9, 17, 25] },
    { name: 'between several major ticks', end: 24, deletions: [19], insertions: [ins(5, 2), ins(11, 1)], newEnd: 26, ticks: [0, 10, 19, 26] },
  ])('$name', ({ end, deletions = [], insertions = [], newEnd, ticks }) => {
    const state = stateWith(1, [drawStrand(0, 0).to(end).deletions(...deletions).insertions(...insertions)], { majorTickPeriodicDistances: [8] });
    expectInlined(state, [drawStrand(0, 0).to(newEnd)], { 0: { maxOffset: ticks.at(-1)!, majorTicks: ticks } });
  });
});

describe('several domains on a helix', () => {
  test('two strands', () => {
    const state = stateWith(1, [
      drawStrand(0, 0).to(14).deletions(2).insertions(ins(5, 2), ins(10, 1)), drawStrand(0, 14).to(24).deletions(19),
    ]);
    expectInlined(state, [drawStrand(0, 0).to(16), drawStrand(0, 16).to(25)], { 0: { maxOffset: 25, majorTicks: [0, 9, 18, 25] } });
  });

  test('they move along with what is to their left, whatever the order of the strands', () => {
    const state = stateWith(1, [
      drawStrand(0, 24).to(18).insertions(ins(20, 1)), drawStrand(0, 8).to(2).deletions(4), drawStrand(0, 16).to(10).deletions(12),
    ]);
    expectInlined(state, [drawStrand(0, 23).to(16), drawStrand(0, 7).to(2), drawStrand(0, 14).to(9)],
      { 0: { maxOffset: 23, majorTicks: [0, 7, 14, 23] } });
  });

  test('matching insertions and deletions in both directions count once', () => {
    const state = stateWith(1, [
      drawStrand(0, 0).to(24).deletions(4).insertions(ins(10, 3)), drawStrand(0, 24).to(0).deletions(4).insertions(ins(10, 3)),
    ]);
    expectInlined(state, [drawStrand(0, 0).to(26), drawStrand(0, 26).to(0)], { 0: { maxOffset: 26, majorTicks: [0, 7, 18, 26] } });
  });
});

describe('the two directions differ', () => {
  test.for<{ name: string; before: [Drawing, Drawing, Drawing]; after: [number, number, number]; maxOffset: number; ticks: number[] }>([
    {
      name: 'the longer of two insertions counts',
      before: [drawStrand(0, 0).to(8).insertions(ins(4, 2)), drawStrand(0, 8).to(16), drawStrand(0, 16).to(0).insertions(ins(4, 1))],
      after: [10, 18, 17], maxOffset: 26, ticks: [0, 10, 18, 26],
    },
    {
      name: 'an insertion counts rather than a deletion',
      before: [drawStrand(0, 0).to(8).deletions(4), drawStrand(0, 8).to(16), drawStrand(0, 16).to(0).insertions(ins(4, 2))],
      after: [7, 15, 18], maxOffset: 26, ticks: [0, 10, 18, 26],
    },
    {
      name: 'those at different offsets all count',
      before: [drawStrand(0, 0).to(8).insertions(ins(2, 1)), drawStrand(0, 8).to(16), drawStrand(0, 16).to(0).insertions(ins(10, 1))],
      after: [9, 17, 17], maxOffset: 26, ticks: [0, 9, 18, 26],
    },
    {
      name: 'the helix does not get shorter than a domain without the deletion',
      before: [drawStrand(0, 0).to(8).deletions(4), drawStrand(0, 8).to(24), drawStrand(0, 24).to(0)],
      after: [7, 23, 24], maxOffset: 24, ticks: [0, 7, 15, 23],
    },
  ])('$name', ({ before, after: [middle, end, oppositeEnd], maxOffset, ticks }) => {
    expectInlined(stateWith(1, before), [drawStrand(0, 0).to(middle), drawStrand(0, middle).to(end), drawStrand(0, oppositeEnd).to(0)],
      { 0: { maxOffset, majorTicks: ticks } });
  });
});

test('other helices do not change, and DNA and modifications stay', () => {
  const cy3: ModificationInternal = {
    connectorLength: 4, unknownFields: {}, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/',
  };
  const finish = (drawing: Drawing): Drawing =>
    drawing.sequence('ACGTTGCAACGGTTTT').modificationInt(cy3, 3).modificationInt(cy3, 12).name('strand').label('label');
  // 8 bases on helix 0, a loopout of 2 bases, 6 bases on helix 1
  const state = stateWith(2, [finish(drawStrand(0, 0).to(8).deletions(2).insertions(ins(4, 1)).loopout(1, 2, 6).to(0))]);
  expectInlined(state, [finish(drawStrand(0, 0).to(8).loopout(1, 2, 6).to(0))], { 0: { maxOffset: 24, majorTicks: [0, 8, 16, 24] } });
  const after = inline(state);
  expect(after.design!.helices.get(1)).toBe(state.design!.helices.get(1));
  expect(after.design!.helices.get(1)!.majorTicks).toBeUndefined();
  expect(after.undoRedo.undo).toEqual([{ description: 'inline insertions/deletions', design: state.design }]);
  expect(appReducer(after, { type: 'undo', times: 1 }).design).toBe(state.design);
});

describe('major ticks', () => {
  test.for<{ name: string; fields?: Fields; grid?: Grid; ticks: number[] }>([
    { name: 'from the default distance of the square grid', ticks: [0, 8, 17, 25] },
    { name: 'from the default distance of the honeycomb grid', grid: 'honeycomb', ticks: [0, 7, 15, 22] },
    { name: 'from a start and one distance', fields: { majorTickStart: 3, majorTickPeriodicDistances: [10] }, ticks: [3, 14, 24] },
    { name: 'from periodic distances', fields: { majorTickStart: 2, majorTickPeriodicDistances: [5, 3] }, ticks: [2, 7, 11, 16, 19, 24] },
    { name: 'from a given list', fields: { majorTicks: [4, 8, 9, 20], majorTickPeriodicDistances: [5] }, ticks: [4, 8, 10, 21] },
    { name: 'from a given list that is not sorted', fields: { majorTicks: [20, 4, 12] }, ticks: [4, 13, 21] },
    { name: 'none', fields: { majorTicks: [] }, ticks: [] },
  ])('$name', ({ fields, grid, ticks }) => {
    const state = stateWith(1, [drawStrand(0, 0).to(16).insertions(ins(8, 1))], fields, grid);
    expectInlined(state, [drawStrand(0, 0).to(17)], { 0: { maxOffset: 25, majorTicks: ticks } });
  });

  test('with negative offsets', () => {
    const state = stateWith(1, [drawStrand(0, -16).to(8).deletions(-12)], { minOffset: -16 });
    expectInlined(state, [drawStrand(0, -16).to(7)], { 0: { maxOffset: 23, majorTicks: [-16, -9, -1, 7, 15, 23] } });
  });
});

test.for<[string, Drawing[]]>([
  ['there are no insertions or deletions', [drawStrand(0, 0).to(16), drawStrand(1, 16).to(0)]],
  ['a domain would become empty', [drawStrand(0, 0).to(16).insertions(ins(4, 1)), drawStrand(1, 0).to(2).deletions(0, 1).cross(0, 24).to(18)]],
])('nothing changes if %s', ([, drawings]) => {
  const state = stateWith(2, drawings);
  expect(inline(state)).toBe(state);
});
