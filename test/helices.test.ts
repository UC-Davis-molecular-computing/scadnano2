import { expect, test } from 'vitest';
import type { EditAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { Design, GridPosition } from '../src/state/design.ts';
import { drawStrand } from './drawStrand.ts';

const edit = (design: Design, action: EditAction): Design => appReducer({ ...INITIAL_STATE, design }, action).design!;

const addHelix = (design: Design, gridPosition: GridPosition, group = 'default_group'): Design =>
  edit(design, { type: 'addHelix', group, gridPosition });

/** Removes helices like the Dart app removes the selected ones: all in one action. */
const removeHelices = (design: Design, ...idxs: number[]): Design => edit(design, {
  type: 'batch', description: 'delete helices', actions: idxs.map((helix) => ({ type: 'removeHelix', helix })),
});

const viewOrder = (design: Design, group: string): readonly number[] => design.groups.get(group)!.helicesViewOrder;

const range = (count: number): number[] => Array.from({ length: count }, (_, i) => i);

/** Groups with these helices, from top to bottom. */
const designWithGroups = (groups: Record<string, number[]>): Design => createDesign({
  groups: new Map(Object.entries(groups).map(([name, helicesViewOrder]) =>
    [name, createGroup({ grid: 'square', helicesViewOrder })])),
  helices: Object.entries(groups).flatMap(([group, idxs]) =>
    idxs.map((idx, v) => ({ idx, group, gridPosition: { h: 0, v } }))),
});

/** Two helices, each with a forward and a reverse strand along its whole length. */
const twoHelices = (secondIdx: number): Design => createDesign({
  grid: 'square',
  helices: [{ idx: 0, gridPosition: { h: 0, v: 0 } }, { idx: secondIdx, gridPosition: { h: 0, v: 1 } }],
  strands: [0, secondIdx].flatMap((helix) => [drawStrand(helix, 0).to(16).build(), drawStrand(helix, 16).to(0).build()]),
});

test('the first helix added to an empty design has the default length', () => {
  const design = addHelix(createDesign({ grid: 'square' }), { h: 5, v: 10 });
  expect(design).toEqual(createDesign({
    grid: 'square', helices: [{ idx: 0, gridPosition: { h: 5, v: 10 }, minOffset: 0, maxOffset: 64 }],
  }));
});

test('removing the only helix leaves an empty design', () => {
  const empty = createDesign({ grid: 'square' });
  expect(removeHelices(addHelix(empty, { h: 5, v: 10 }), 0)).toEqual(empty);
});

test.for([
  { idxs: [0, 1], newIdx: 2 },
  { idxs: [0, 4], newIdx: 5 },
])('a helix added to helices $idxs gets idx $newIdx and their length', ({ idxs, newIdx }) => {
  const before = twoHelices(idxs[1]!);
  const after = addHelix(before, { h: 0, v: 2 });
  expect([...after.helices.keys()]).toEqual([...idxs, newIdx]);
  for (const idx of idxs) expect(after.helices.get(idx)).toEqual(before.helices.get(idx));
  expect(after.helices.get(newIdx)).toMatchObject({ idx: newIdx, gridPosition: { h: 0, v: 2 }, minOffset: 0, maxOffset: 16 });
  expect(after.strands).toEqual(before.strands);
});

test('removing a helix that was just added gives back the same design', () => {
  const design = twoHelices(1);
  expect(removeHelices(addHelix(design, { h: 0, v: 2 }), 2)).toEqual(design);
});

test('removing the first helix removes its strands and leaves the other helix as it was', () => {
  const before = twoHelices(1);
  const after = removeHelices(before, 0);
  expect([...after.helices.values()]).toEqual([before.helices.get(1)]);
  expect(after.strands).toEqual(before.strands.slice(2));
});

test.for([
  { removed: [0, 2], kept: 1, strands: [
    drawStrand(1, 16).to(0).sequence('CCGGAATTCCGGAATT').build(),
    drawStrand(1, 0).to(16).sequence('AATTCCGGAATTCCGG').build(),
  ] },
  { removed: [0, 1], kept: 2, strands: [
    drawStrand(2, 0).to(16).sequence('AAAATTTTCCCCGGGG').build(),
    drawStrand(2, 16).to(0).sequence('CCCCGGGGAAAATTTT').build(),
  ] },
])('removing helices $removed keeps the parts of strands on helix $kept, with their DNA', ({ removed, kept, strands }) => {
  const before = createDesign({
    helices: createHelices(3, 'square'),
    grid: 'square',
    strands: [
      drawStrand(0, 0).to(16).cross(1).to(0).cross(2).to(16)
        .sequence('AGTCAGTCAGTCAGTCCCGGAATTCCGGAATTAAAATTTTCCCCGGGG').build(),
      drawStrand(0, 16).to(0).cross(1).to(16).cross(2).to(0)
        .sequence('GACTGACTGACTGACTAATTCCGGAATTCCGGCCCCGGGGAAAATTTT').build(),
    ],
  });
  const after = removeHelices(before, ...removed);
  expect([...after.helices.values()]).toEqual([before.helices.get(kept)]);
  expect(after.strands).toEqual(strands);
});

const upTo5 = range(6);
const upTo9 = range(10);
const from9 = upTo9.toReversed();

test.for<{ name: string; groups: Record<string, number[]>; removed: number[]; expected: Record<string, number[]> }>([
  { name: 'two of one group', groups: { A: upTo5 }, removed: [3, 4], expected: { A: [0, 1, 2, 5] } },
  { name: 'one', groups: { A: upTo9 }, removed: [6], expected: { A: [0, 1, 2, 3, 4, 5, 7, 8, 9] } },
  { name: 'two of one group in decreasing order', groups: { A: from9 }, removed: [3, 6],
    expected: { A: [9, 8, 7, 5, 4, 2, 1, 0] } },
  { name: 'one of each group', groups: { A: [0, 1, 2, 3, 4], B: [5, 6, 7, 8, 9] }, removed: [3, 6],
    expected: { A: [0, 1, 2, 4], B: [5, 7, 8, 9] } },
  { name: 'one of each group in decreasing order', groups: { A: [9, 8, 7, 6, 5], B: [4, 3, 2, 1, 0] }, removed: [3, 6],
    expected: { A: [9, 8, 7, 5], B: [4, 2, 1, 0] } },
])('removing helices keeps the view order of the others: $name', ({ groups, removed, expected }) => {
  const after = removeHelices(designWithGroups(groups), ...removed);
  for (const [group, idxs] of Object.entries(expected)) expect(viewOrder(after, group)).toEqual(idxs);
});

const fourGroups = designWithGroups({ north: [0, 1, 2, 3, 4, 5], south: [7, 6], west: [8, 9], east: [13, 15] });

test('a new helix goes to the bottom of the given group', () => {
  const design = addHelix(fourGroups, { h: 0, v: 2 }, 'south');
  expect(design.helices.size).toBe(13);
  expect(Math.max(...design.helices.keys())).toBe(16);
  expect(design.helices.get(16)).toMatchObject({ group: 'south', gridPosition: { h: 0, v: 2 } });
  expect(viewOrder(design, 'south')).toEqual([7, 6, 16]);
});

test('a removed helix disappears from its group', () => {
  const design = removeHelices(fourGroups, 7);
  expect(design.helices.size).toBe(11);
  expect(Math.max(...design.helices.keys())).toBe(15);
  expect(viewOrder(design, 'south')).toEqual([6]);
});
