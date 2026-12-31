// Writing cadnano version 2 files.

import { expect, test } from 'vitest';
import { createDesign, createGroup, createStrand } from '../src/state/createDesign.ts';
import type { Design, Domain, Grid, Strand } from '../src/state/design.ts';
import { readCadnano } from '../src/state/readCadnano.ts';
import { writeCadnano } from '../src/state/writeCadnano.ts';

const domain = (helix: number, forward: boolean, start: number, end: number, more: Partial<Domain> = {}): Domain =>
  ({ type: 'domain', helix, forward, start, end, insertions: [], deletions: [], unknownFields: {}, ...more });
const strand = (domains: readonly Domain[], more: Partial<Strand> = {}) => createStrand({ substrands: domains, isScaffold: true, color: '#0066cc', ...more });
const designOf = (strands: readonly Strand[], idxs = [0, 1], { grid = 'square', maxOffset = 32, cols = idxs.map(() => 0), rows = idxs }:
{ grid?: Grid; maxOffset?: number; rows?: readonly number[]; cols?: readonly number[] } = {}) =>
  createDesign({ grid, helices: idxs.map((idx, i) => ({ idx, maxOffset, gridPosition: { h: cols[i]!, v: rows[i]! } })), strands });
const written = (design: Design) => JSON.parse(writeCadnano(design, 'x.json')) as { name: string; vstrands: Record<string, unknown[]>[] };
/** The links of helix number `i` in the file, as `offset: from helix, from offset, to helix, to offset`. */
const links = (design: Design, i: number, kind = 'scaf') =>
  (written(design).vstrands[i]![kind] as number[][]).flatMap((link, offset) => link.some((n) => n !== -1) ? [`${offset}: ${link}`] : []);

test('a scaffold and a staple, with a crossover, insertions, deletions and colors', () => {
  const design = designOf([
    strand([domain(0, true, 2, 5, { insertions: [{ offset: 3, length: 2 }] }), domain(1, false, 3, 5, { deletions: [4] })]),
    strand([domain(0, false, 2, 4, { insertions: [{ offset: 3, length: 2 }] })], { isScaffold: false, color: '#0a0b0c' }),
  ]);
  const { name, vstrands } = written(design);
  expect(name).toBe('x.json');
  expect(vstrands.map(({ num, row, col, scafLoop, stapLoop }) => [num, row, col, scafLoop, stapLoop])).toEqual([[0, 0, 0, [], []], [1, 1, 0, [], []]]);
  expect(links(design, 0)).toEqual(['2: -1,-1,0,3', '3: 0,2,0,4', '4: 0,3,1,4']);
  expect(links(design, 1)).toEqual(['3: 1,4,-1,-1', '4: 0,4,1,3']);
  expect(links(design, 0, 'stap')).toEqual(['2: 0,3,-1,-1', '3: -1,-1,0,2']);
  expect(vstrands[0]!.loop![3]).toBe(2);
  expect(vstrands[1]!.skip![4]).toBe(-1);
  expect(vstrands[0]!.stap_colors).toEqual([[3, 0x0a0b0c]]);
  for (const key of ['scaf', 'stap', 'loop', 'skip']) expect(vstrands[1]![key]).toHaveLength(32);
});

test('scaffolds of another color than the usual one keep it', () => {
  const [red, usual] = [strand([domain(0, true, 2, 6), domain(1, false, 2, 6)], { color: '#ff0000' }), strand([domain(1, false, 10, 16)])];
  const design = designOf([red, usual]);
  expect(written(design).vstrands.map((helix) => helix.scaf_colors)).toEqual([[[2, 0xff0000]], [[5, 0xff0000]]]);
  expect(readCadnano(written(design)).strands.map(({ color }) => color)).toEqual(['#ff0000', '#0066cc']);
  // the field is only there if needed
  expect(Object.keys(written(designOf([usual])).vstrands[1]!)).not.toContain('scaf_colors');
});

test('crossovers between domains in the same direction are linked both ways', () => {
  expect(links(designOf([strand([domain(0, true, 2, 4), domain(0, true, 8, 10)])]), 0)).toEqual(['2: -1,-1,0,3', '3: 0,2,0,8', '8: 0,3,0,9', '9: 0,8,-1,-1']);
  expect(links(designOf([strand([domain(1, false, 8, 10), domain(1, false, 2, 4)])]), 1)).toEqual(['2: 1,3,-1,-1', '3: 1,8,1,2', '8: 1,9,1,3', '9: -1,-1,1,8']);
});

test('a domain of one base is written only where cadnano can read it', () => {
  const linksOf = (...domains: Domain[]) => links(designOf([strand(domains)]), 1);
  expect(linksOf(domain(0, true, 2, 4), domain(1, false, 3, 4))).toEqual(['3: 0,3,-1,-1']);
  expect(linksOf(domain(1, false, 3, 4), domain(0, true, 3, 6))).toEqual(['3: -1,-1,0,3']);
  // no crossover, so that it is one domain in cadnano
  expect(linksOf(domain(1, false, 3, 4), domain(1, false, 1, 3))).toEqual(['1: 1,2,-1,-1', '2: 1,3,1,1', '3: -1,-1,1,2']);
  const message = 'offset 3 of helix 1 has only one base';
  expect(() => linksOf(domain(0, true, 2, 4), domain(1, false, 3, 4), domain(0, true, 6, 8))).toThrow(message);
  expect(() => linksOf(domain(1, false, 8, 10), domain(1, false, 3, 4))).toThrow(message);
  expect(() => linksOf(domain(1, false, 3, 4))).toThrow(message);
});

/** `[helix, row, column]` of each helix in the file. */
const positions = (design: Design) => written(design).vstrands.map(({ num, row, col }) => [num, row, col]);

test('helices stay where they are, or move so that cadnano has them in the right direction', () => {
  expect(positions(designOf([], [3, 0], { rows: [2, 1], cols: [5, 7] }))).toEqual([[0, 1, 7], [3, 2, 5]]);
  // all in places for the other parity
  expect(positions(designOf([], [0, 1], { rows: [1, 2] }))).toEqual([[0, 1, 1], [1, 2, 1]]);
  expect(positions(designOf([], [0, 1], { rows: [-3, -2], cols: [-1, -1] }))).toEqual([[0, 1, 1], [1, 2, 1]]);
  expect(positions(designOf([], [0, 1], { rows: [0, 0], cols: [-1, 0] }))).toEqual([[0, 0, 0], [1, 0, 1]]);
  expect(() => positions(designOf([], [0, 1], { rows: [0, 2] }))).toThrow('Helix 1 is at grid position (0, 2)');
  // moving by one column would change the shape
  expect(() => positions(designOf([], [0, 1], { grid: 'honeycomb', rows: [1, 2] }))).toThrow('Helix 0 is at grid position (0, 1)');
});

test('helices are in the order in which they are shown, which reading the file keeps', () => {
  const helices = [0, 1, 2, 3].map((idx) => ({ idx, maxOffset: 32, gridPosition: { h: 0, v: idx } }));
  const design = createDesign({ helices, groups: new Map([['default_group', createGroup({ grid: 'square', helicesViewOrder: [3, 1, 0, 2] })]]), strands: [strand([domain(1, false, 0, 8)])] });
  expect(positions(design).map(([num]) => num)).toEqual([3, 1, 0, 2]);
  expect(readCadnano(written(design)).groups.get('default_group')!.helicesViewOrder).toEqual([3, 1, 0, 2]);
});

test('a helix group moves only if it is where another one is', () => {
  const design = (h: number) => createDesign({
    helices: [0, 1, 2, 3].map((idx) => ({ idx, group: idx < 2 ? 'a' : 'b', maxOffset: 32, gridPosition: { h: idx < 2 ? 0 : h, v: idx % 2 } })),
    groups: new Map([['a', createGroup({ grid: 'square', helicesViewOrder: [0, 1] })], ['b', createGroup({ grid: 'square', helicesViewOrder: [2, 3] })]]),
  });
  expect(positions(design(4))).toEqual([[0, 0, 0], [1, 1, 0], [2, 0, 4], [3, 1, 4]]);
  expect(positions(design(0))).toEqual([[0, 0, 0], [1, 1, 0], [2, 0, 2], [3, 1, 2]]);
});

test('a circular strand is closed, whatever the numbers of its helices', () => {
  const design = designOf([strand([domain(4, true, 2, 4), domain(7, false, 2, 4)], { circular: true })], [7, 4], { rows: [3, 4] });
  expect(links(design, 0)).toEqual(['2: 7,2,4,3', '3: 4,2,7,3']);
  expect(links(design, 1)).toEqual(['2: 7,3,4,2', '3: 4,3,7,2']);
});

test('the length tells the grid', () => {
  const lengthOf = (grid: Grid, maxOffset: number) => written(designOf([], [0], { grid, maxOffset })).vstrands[0]!.scaf!.length;
  expect([1, 32, 33, 671, 672].map((n) => lengthOf('square', n))).toEqual([32, 32, 64, 704, 704]);
  expect([1, 21, 22, 672].map((n) => lengthOf('honeycomb', n))).toEqual([21, 21, 42, 693]);
  for (const grid of ['square', 'honeycomb'] as const) {
    expect(readCadnano(written(designOf([], [0], { grid, maxOffset: 672 }))).groups.get('default_group')!.grid).toBe(grid);
  }
});

test('reading the file gives the same strands', () => {
  const change = { insertions: [{ offset: 10, length: 3 }], deletions: [15] };
  const design = designOf([
    strand([domain(0, true, 2, 20, { deletions: [15, 19], insertions: [{ offset: 5, length: 3 }, ...change.insertions] }), domain(1, false, 8, 20, change)]),
    strand([domain(0, false, 8, 16, change), domain(1, true, 8, 16, change)], { isScaffold: false, circular: true, color: '#112233' }),
  ]);
  const again = readCadnano(written(design));
  expect(again.strands).toEqual(design.strands);
  expect(again.helices).toEqual(design.helices);
});

test('without whitespace, also in the name', () => {
  expect(writeCadnano(designOf([]), 'my design.json')).toMatch(/\s/);
  const text = writeCadnano(designOf([]), 'my design.json', false);
  expect(text).not.toMatch(/\s/);
  expect(JSON.parse(text)).toEqual({ ...written(designOf([])), name: 'mydesign.json' });
});

test('designs that cadnano cannot have are refused with a reason', () => {
  const refused = (design: Design) => expect(() => writeCadnano(design, 'x'));
  refused(designOf([], [0], { grid: 'hex' })).toThrow('square or honeycomb grid');
  refused(designOf([strand([domain(1, true, 2, 8)])])).toThrow('on helix 1 from offset 2 to 8 goes forward, in a scaffold');
  refused(designOf([strand([domain(0, true, 2, 8)], { isScaffold: false })])).toThrow('goes forward, in a staple');
  refused(createDesign({ grid: 'square' })).toThrow('without helices');
  // a scaffold and a staple that differ
  const both = (scaffold: Partial<Domain>, staple: Partial<Domain>) =>
    designOf([strand([domain(0, true, 2, 8, scaffold)]), strand([domain(0, false, 4, 10, staple)], { isScaffold: false })]);
  const insertion = (offset: number, length = 2) => ({ insertions: [{ offset, length }] });
  refused(both(insertion(5), {})).toThrow('At offset 5 of helix 0, they are different');
  refused(both(insertion(5), insertion(5, 3))).toThrow('At offset 5');
  refused(both(insertion(5), { deletions: [5] })).toThrow('At offset 5');
  writeCadnano(both(insertion(5), insertion(5)), 'x');
  writeCadnano(both({ deletions: [2] }, { deletions: [9] }), 'x'); // where the other one is not
  const loopout = { type: 'loopout', numBases: 5, unknownFields: {} } as const;
  refused(designOf([createStrand({ substrands: [domain(0, true, 2, 8), loopout, domain(1, false, 2, 8)], isScaffold: true })])).toThrow('loopouts or extensions');
  refused(createDesign({
    helices: [{ idx: 0, minOffset: -8, maxOffset: 32, gridPosition: { h: 0, v: 0 } }], grid: 'square', strands: [strand([domain(0, true, -4, 8)])],
  })).toThrow('negative offsets');
  refused(createDesign({
    helices: [{ idx: 0, group: 'a', maxOffset: 32, gridPosition: { h: 0, v: 0 } }, { idx: 1, group: 'b', maxOffset: 32, gridPosition: { h: 0, v: 0 } }],
    groups: new Map([['a', createGroup({ grid: 'square', helicesViewOrder: [0] })], ['b', createGroup({ grid: 'honeycomb', helicesViewOrder: [1] })]]),
  })).toThrow('only if all groups have the same grid');
});
