// Unusual files, some of which the Dart version reads or saves wrongly.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

const domain = { helix: 0, forward: true, start: 0, end: 8 };
const file = (strand: object, design: object = {}): string => JSON.stringify({
  version: '0.22.0', grid: 'square', helices: [{ grid_position: [0, 0] }, { grid_position: [0, 1] }],
  strands: [{ domains: [domain], ...strand }], ...design,
});
const save = (text: string): any => JSON.parse(writeDesign(readDesign(text)));
const internal = (code: string) => ({ display_text: code, vendor_code: code, location: 'internal' });

test.for(['vendor_fields', 'vendor', 'idt'])('vendor fields are read from "%s"', (key) => {
  const vendor = { scale: '25nm', purification: 'STD', plate: 'plate1', well: 'A1' };
  expect(save(file({ [key]: vendor })).strands[0].vendor_fields).toEqual(vendor);
});

test('a single group named default_group keeps its position, rotation and geometry', () => {
  const group = { position: { x: 0, y: 5, z: 7 }, pitch: 45, grid: 'square', geometry: { helix_radius: 2 } };
  const saved = save(file({}, { grid: undefined, groups: { default_group: group } }));
  expect(saved.groups.default_group).toEqual(group);
  expect(save(JSON.stringify(saved))).toEqual(saved);
});

test.for([[[0]], [[0, 1, 2]], [[0, 5]], [[0, 0]]])('a wrong order of helices %j is replaced by the increasing order', ([order]) => {
  const design = readDesign(file({}, { helices_view_order: order }));
  expect(design.groups.get('default_group')!.helicesViewOrder).toEqual([0, 1]);
});

test('files from before version 0.7 without a grid have the square one, which they left out', () => {
  const gridOf = (version: string, design: object = {}) => readDesign(file({}, { version, grid: undefined, ...design })).groups.get('default_group')!.grid;
  expect(gridOf('0.6.7')).toBe('square');
  expect(gridOf('0.6.7', { grid: 'hex' })).toBe('hex');
  expect(gridOf('0.6.7', { helices: [{ max_offset: 8, position: { x: 0, y: 0, z: 0 } }] })).toBe('none');
  expect(() => gridOf('0.7.0')).toThrow('the grid is none');
});

test('a third number in a grid position, which some old versions wrote, is not used', () => {
  const read = (position: number[]) => readDesign(file({}, { helices: [{ grid_position: position }] })).helices.get(0)!.gridPosition;
  expect(read([3, 4, 0])).toEqual({ h: 3, v: 4 });
  for (const wrong of [[3], [3, 4, 0, 0]]) expect(() => read(wrong)).toThrow('must have two numbers');
});

test.for([['#12345678', '#123456'], ['#aBc', '#aabbcc'], ['nonsense', '#000000']])('color %s is read as %s', ([color, expected]) => {
  expect(readDesign(file({ color })).strands[0]!.color).toBe(expected);
});

test('a "sequence" of a domain is not known, so it is kept as it is', () => {
  const saved = save(file({ domains: [{ ...domain, sequence: 'ACGT' }] }));
  expect(saved.strands[0].domains[0].sequence).toBe('ACGT');
  expect(saved.strands[0].sequence).toBeUndefined();
});

test('an internal modification beyond the end of the strand is left out', () => {
  const lists = { modifications_int_in_design: { x: internal('x') } };
  expect([...readDesign(file({ internal_modifications: { 3: 'x', 8: 'x' } }, lists)).strands[0]!.modificationsInt.keys()]).toEqual([3]);
});

test.for(['abc', '', '1.5', '-1'])('an internal modification at "%s" is refused', (idx) => {
  const lists = { modifications_int_in_design: { x: internal('x') } };
  expect(() => readDesign(file({ internal_modifications: { [idx]: 'x' } }, lists))).toThrow('not the index of a base');
});

test('two modifications with the same vendor code are refused in the single list of older files', () => {
  const lists = { modifications_in_design: { a: internal('x'), b: internal('x') } };
  expect(() => readDesign(file({}, lists))).toThrow('same vendor code');
});

test('an extension with a negative length is refused', () => {
  expect(() => readDesign(file({ domains: [domain, { extension_num_bases: -2 }] }))).toThrow('cannot be negative');
});

test('nothing happens when ligating at an extension, or adding a helix where there already is one', () => {
  const design = readDesign(file({}, { strands: [
    { domains: [{ ...domain, end: 4 }, { extension_num_bases: 3 }] },
    { domains: [{ ...domain, start: 4 }] },
  ] }));
  const state = { ...INITIAL_STATE, design };
  expect(appReducer(state, { type: 'ligate', end: { helix: 0, forward: true, offset: 4, is5p: true } })).toBe(state);
  expect(appReducer(state, { type: 'addHelix', group: 'default_group', gridPosition: { h: 0, v: 1 } })).toBe(state);
});
