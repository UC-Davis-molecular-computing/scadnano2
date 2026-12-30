import { expect, test } from 'vitest';
import { describeAction, type EditAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GEOMETRY, type Design } from '../src/state/design.ts';
import { helixPosition, nearestGridPosition } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

const edit = (design: Design, action: EditAction): Design => {
  const after = appReducer({ ...INITIAL_STATE, design }, action).design!;
  checkDesign(after);
  expect(readDesign(writeDesign(after))).toEqual(after);
  return after;
};

// helices 0 to 2 on a square grid, 0 to 63; a strand from 10 to 20 on helix 0 and from 5 to 30 on helix 1
const design = createDesign({
  helices: createHelices(3, 'square').map((h) => ({ ...h, maxOffset: 64 })),
  grid: 'square',
  strands: [drawStrand(0, 10).to(20).build(), drawStrand(1, 30).to(5).build()],
});
const helix = (d: Design, idx: number) => d.helices.get(idx)!;

test('setting offsets refuses any that would cut a domain', () => {
  expect(edit(design, { type: 'setHelixOffsets', helices: [0], minOffset: 11 })).toBe(design);
  expect(edit(design, { type: 'setHelixOffsets', helices: 'all', maxOffset: 25 })).toBe(design);
  expect(edit(design, { type: 'setHelixOffsets', helices: [0], minOffset: 64 })).toBe(design);
  const set = edit(design, { type: 'setHelixOffsets', helices: [0, 2], minOffset: -4, maxOffset: 20 });
  expect([0, 1, 2].map((i) => [helix(set, i).minOffset, helix(set, i).maxOffset])).toEqual([[-4, 20], [0, 64], [-4, 20]]);
  expect(edit(design, { type: 'setHelixOffsets', helices: [0], maxOffset: 64 })).toBe(design);
});

test('fitting helices to domains leaves helices without domains alone, and same-max uses every helix', () => {
  const min = edit(design, { type: 'fitHelicesToDomains', helices: 'all', side: 'min' });
  expect([0, 1, 2].map((i) => helix(min, i).minOffset)).toEqual([10, 5, 0]);
  const max = edit(design, { type: 'fitHelicesToDomains', helices: [0], side: 'max' });
  expect([0, 1, 2].map((i) => helix(max, i).maxOffset)).toEqual([20, 64, 64]);
  const same = edit(design, { type: 'fitHelicesToDomains', helices: [0], side: 'max', sameMax: true });
  expect([0, 1, 2].map((i) => helix(same, i).maxOffset)).toEqual([30, 30, 30]);
  expect(edit(same, { type: 'fitHelicesToDomains', helices: 'all', side: 'max', sameMax: true })).toBe(same);
});

test('major ticks: distances replace exact ticks and the other way round', () => {
  const ticks = edit(design, { type: 'setMajorTicks', helices: [1], change: { ticks: [3, 9] } });
  expect(helix(ticks, 1)).toMatchObject({ majorTicks: [3, 9], majorTickPeriodicDistances: [] });
  const distance = edit(ticks, { type: 'setMajorTicks', helices: 'all', change: { distance: 7, start: 2 } });
  expect([0, 1].map((i) => helix(distance, i))).toMatchObject([0, 1].map(() => ({ majorTicks: undefined, majorTickPeriodicDistances: [7], majorTickStart: 2 })));
  expect(edit(distance, { type: 'setMajorTicks', helices: 'all', change: { distance: 7 } })).toBe(distance);
});

test('rolls', () => {
  expect(helix(edit(design, { type: 'setHelixRoll', helix: 2, roll: 35 }), 2).roll).toBe(35);
  expect(edit(design, { type: 'setHelixRoll', helix: 2, roll: 0 })).toBe(design);
});

test('new idxs go to domains and groups; a swap is allowed; a clash is refused', () => {
  const swapped = edit(design, { type: 'changeHelixIdxs', replacements: [[0, 1], [1, 0]] });
  expect(swapped.strands.map((s) => s.substrands.map((ss) => ss.type === 'domain' && ss.helix))).toEqual([[1], [0]]);
  expect(helix(swapped, 1).gridPosition).toEqual({ h: 0, v: 0 });
  expect(swapped.groups.get('default_group')!.helicesViewOrder).toEqual([0, 1, 2]);
  expect(edit(design, { type: 'changeHelixIdxs', replacements: [[0, 2]] })).toBe(design);
  const moved = edit(design, { type: 'changeHelixIdxs', replacements: [[0, 9]] });
  expect([...moved.helices.keys()]).toEqual([9, 1, 2]);
  expect(moved.groups.get('default_group')!.helicesViewOrder).toEqual([1, 2, 9]);
});

test('a view order that is not in order of idx keeps its order', () => {
  const custom = { ...design, groups: new Map([['default_group', { ...design.groups.get('default_group')!, helicesViewOrder: [2, 0, 1] }]]) };
  const moved = edit(custom, { type: 'changeHelixIdxs', replacements: [[0, 9]] });
  expect(moved.groups.get('default_group')!.helicesViewOrder).toEqual([2, 9, 1]);
});

test('helix positions: grid positions must be free, and the kind of place must match the grid', () => {
  expect(edit(design, { type: 'setHelixPosition', helix: 0, gridPosition: { h: 0, v: 1 } })).toBe(design);
  expect(edit(design, { type: 'setHelixPosition', helix: 0, position: { x: 1, y: 2, z: 3 } })).toBe(design);
  expect(helix(edit(design, { type: 'setHelixPosition', helix: 0, gridPosition: { h: 4, v: -1 } }), 0).gridPosition).toEqual({ h: 4, v: -1 });
});

test('groups: add, rename, reorder, remove', () => {
  const added = edit(design, { type: 'addGroup', name: 'other', fields: { grid: 'honeycomb' } });
  expect(added.groups.get('other')).toMatchObject({ grid: 'honeycomb', helicesViewOrder: [] });
  expect(edit(added, { type: 'addGroup', name: 'other', fields: {} })).toBe(added);
  const renamed = edit(added, { type: 'changeGroup', name: 'default_group', fields: { newName: 'main', pitch: 90 } });
  expect([...renamed.groups.keys()]).toEqual(['main', 'other']);
  expect([...renamed.helices.values()].map((h) => h.group)).toEqual(['main', 'main', 'main']);
  expect(renamed.groups.get('main')!.pitch).toBe(90);
  expect(edit(renamed, { type: 'changeGroup', name: 'main', fields: { newName: 'other' } })).toBe(renamed);
  expect(edit(renamed, { type: 'changeGroup', name: 'main', fields: { helicesViewOrder: [0, 1] } })).toBe(renamed);
  expect(edit(renamed, { type: 'changeGroup', name: 'main', fields: { helicesViewOrder: [2, 1, 0] } }).groups.get('main')!.helicesViewOrder).toEqual([2, 1, 0]);
  const removed = edit(renamed, { type: 'removeGroup', name: 'main' });
  expect([removed.helices.size, removed.strands.length, [...removed.groups.keys()]]).toEqual([0, 0, ['other']]);
  expect(edit(removed, { type: 'removeGroup', name: 'other' })).toBe(removed);
});

test('group geometry: null goes back to the design geometry', () => {
  const geometry = { ...DEFAULT_GEOMETRY, helixRadius: 1.2 };
  const set = edit(design, { type: 'changeGroup', name: 'default_group', what: 'geometry', fields: { geometry } });
  expect(set.groups.get('default_group')!.geometry).toEqual(geometry);
  expect(edit(set, { type: 'changeGroup', name: 'default_group', fields: { geometry: null } }).groups.get('default_group')!.geometry).toBeUndefined();
});

test('changing the grid keeps grid positions, and going to no grid and back gives them again', () => {
  const hex = edit(design, { type: 'setGrid', group: 'default_group', grid: 'hex' });
  expect(helix(hex, 2).gridPosition).toEqual({ h: 0, v: 2 });
  for (const grid of ['square', 'hex', 'honeycomb'] as const) {
    const start = edit(design, { type: 'setGrid', group: 'default_group', grid });
    const none = edit(start, { type: 'setGrid', group: 'default_group', grid: 'none' });
    expect(helix(none, 2).gridPosition).toBeUndefined();
    const back = edit(none, { type: 'setGrid', group: 'default_group', grid });
    expect([0, 1, 2].map((i) => helix(back, i).gridPosition)).toEqual([0, 1, 2].map((i) => helix(start, i).gridPosition));
  }
});

test('the nearest grid position inverts the position of a grid position', () => {
  for (const grid of ['square', 'hex', 'honeycomb'] as const) {
    for (let h = -3; h <= 3; h++) {
      for (let v = -3; v <= 3; v++) {
        const position = helixPosition({ gridPosition: { h, v }, minOffset: 0 }, grid, DEFAULT_GEOMETRY);
        expect(nearestGridPosition(position, grid, DEFAULT_GEOMETRY), `${grid} ${h} ${v}`).toEqual({ h, v });
      }
    }
  }
});

test('two helices nearest the same grid position refuse the change of grid', () => {
  const none = createDesign({ helices: [{ idx: 0, position: { x: 0, y: 0, z: 0 } }, { idx: 1, position: { x: 0.2, y: 0.3, z: 0 } }], grid: 'none', strands: [] });
  expect(edit(none, { type: 'setGrid', group: 'default_group', grid: 'square' })).toBe(none);
});

test('moving helices to another group puts them at its bottom, and needs both groups to have a grid or neither', () => {
  const groups = new Map([
    ['a', createGroup({ grid: 'square', helicesViewOrder: [0, 1] })],
    ['b', createGroup({ grid: 'square', helicesViewOrder: [2] })],
    ['c', createGroup({ grid: 'none', helicesViewOrder: [] })],
  ]);
  const twoGroups = createDesign({
    helices: [{ idx: 0, group: 'a', gridPosition: { h: 0, v: 0 } }, { idx: 1, group: 'a', gridPosition: { h: 0, v: 1 } }, { idx: 2, group: 'b', gridPosition: { h: 0, v: 5 } }],
    groups, strands: [],
  });
  const moved = edit(twoGroups, { type: 'moveHelicesToGroup', helices: [1, 0], group: 'b' });
  expect(['a', 'b'].map((g) => moved.groups.get(g)!.helicesViewOrder)).toEqual([[], [2, 0, 1]]);
  expect(edit(twoGroups, { type: 'moveHelicesToGroup', helices: [0], group: 'c' })).toBe(twoGroups);
  const clash = edit(twoGroups, { type: 'setHelixPosition', helix: 2, gridPosition: { h: 0, v: 1 } });
  expect(edit(clash, { type: 'moveHelicesToGroup', helices: [1], group: 'b' })).toBe(clash);
});

test('descriptions', () => {
  expect(describeAction({ type: 'setHelixOffsets', helices: 'all', minOffset: 0 })).toBe('change all helix offsets');
  expect(describeAction({ type: 'fitHelicesToDomains', helices: [1], side: 'max' })).toBe('set helix max offset');
  expect(describeAction({ type: 'setMajorTicks', helices: [1], change: { start: 3 } })).toBe('change helix major tick start');
  expect(describeAction({ type: 'changeGroup', name: 'a', what: 'move', fields: { position: { x: 1, y: 0, z: 0 } } })).toBe('move helix group');
  expect(describeAction({ type: 'setGrid', group: 'a', grid: 'hex' })).toBe('change grid');
});

test('selected helices stay selected under their new idxs', () => {
  const state = { ...INITIAL_STATE, design, selectedHelices: new Set([0]) };
  const after = appReducer(state, { type: 'changeHelixIdxs', replacements: [[0, 1], [1, 0]] });
  expect([...after.selectedHelices]).toEqual([1]);
});

test('halves round away from zero to the nearest grid position', () => {
  expect(nearestGridPosition({ x: -1.5, y: -1.5, z: 0 }, 'square', DEFAULT_GEOMETRY)).toEqual({ h: -1, v: -1 });
  expect(nearestGridPosition({ x: 1.5, y: 1.5, z: 0 }, 'square', DEFAULT_GEOMETRY)).toEqual({ h: 1, v: 1 });
});

test('helices moved from two groups go group by group, in the order the groups are first given', () => {
  const groups = new Map([
    ['a', createGroup({ grid: 'square', helicesViewOrder: [0] })],
    ['b', createGroup({ grid: 'square', helicesViewOrder: [1] })],
    ['c', createGroup({ grid: 'square', helicesViewOrder: [2] })],
  ]);
  const three = createDesign({
    helices: [0, 1, 2].map((idx) => ({ idx, group: 'abc'[idx]!, gridPosition: { h: 0, v: idx } })), groups, strands: [],
  });
  expect(edit(three, { type: 'moveHelicesToGroup', helices: [1, 0], group: 'c' }).groups.get('c')!.helicesViewOrder).toEqual([2, 1, 0]);
});
