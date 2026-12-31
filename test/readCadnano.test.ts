// Reading cadnano version 2 files, made here from the paths of their strands.

import { expect, test } from 'vitest';
import { IllegalDesignError, type Design } from '../src/state/design.ts';
import { isCadnano, readCadnano } from '../src/state/readCadnano.ts';

type Base = readonly [helix: number, offset: number];
type Kind = 'scaf' | 'stap';

/** The bases of a helix from an offset to another, both included. */
const run = (helix: number, from: number, to: number): Base[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => [helix, from + Math.sign(to - from) * i]);

class Cadnano {
  readonly vstrands;
  constructor(nums: readonly number[], length = 32) {
    const row = <T>(value: () => T) => Array.from({ length }, value), none = () => [-1, -1, -1, -1];
    this.vstrands = nums.map((num, i) => ({
      num, row: i, col: 2, scaf: row(none), stap: row(none), loop: row(() => 0), skip: row(() => 0), stap_colors: [] as number[][], scaf_colors: undefined as number[][] | undefined,
    }));
  }
  at(num: number) { return this.vstrands.find((helix) => helix.num === num)!; }
  strand(kind: Kind, path: readonly Base[], circular = false): this {
    path.forEach(([helix, offset], i) => {
      const before = path[i - 1] ?? (circular ? path.at(-1)! : [-1, -1]), after = path[i + 1] ?? (circular ? path[0]! : [-1, -1]);
      this.at(helix)[kind][offset] = [...before, ...after];
    });
    return this;
  }
  read(): Design { return readCadnano(JSON.parse(JSON.stringify({ name: 'x', vstrands: this.vstrands }))); }
}

/** Each strand's domains, as [helix, 5' offset, 3' offset, deletions, insertions]. */
const domainsOf = (design: Design) => design.strands.map(({ substrands }) => substrands.map((ss) => {
  if (ss.type !== 'domain') throw new Error('not a domain');
  const [left, right] = [ss.start, ss.end - 1];
  return [ss.helix, ...ss.forward ? [left, right] : [right, left], ss.deletions, ss.insertions.map(({ offset, length }) => [offset, length])];
}));

test('helices keep their numbers, order, places and length', () => {
  const design = new Cadnano([1, 0, 5]).read(), group = design.groups.get('default_group')!;
  expect([...design.helices.keys()]).toEqual([1, 0, 5]);
  expect(group.helicesViewOrder).toEqual([1, 0, 5]);
  expect(group.grid).toBe('square');
  expect(design.helices.get(5)).toMatchObject({ gridPosition: { h: 2, v: 2 }, minOffset: 0, maxOffset: 32 });
  expect(new Cadnano([0], 42).read().groups.get('default_group')!.grid).toBe('honeycomb');
});

test('scaffolds and staples get their domains and colors', () => {
  const file = new Cadnano([0, 1])
    .strand('scaf', [...run(0, 2, 20), ...run(1, 20, 5)])
    .strand('stap', [...run(0, 9, 2), ...run(1, 2, 9)])
    .strand('stap', run(0, 20, 12));
  file.at(0).stap_colors.push([9, 0x0a0b0c], [2, 0xffffff]);
  const design = file.read();
  expect(domainsOf(design)).toEqual([[[0, 2, 20, [], []], [1, 20, 5, [], []]], [[0, 9, 2, [], []], [1, 2, 9, [], []]], [[0, 20, 12, [], []]]]);
  expect(design.strands.map(({ isScaffold, circular, color }) => [isScaffold, circular, color]))
    .toEqual([[true, false, '#0066cc'], [false, false, '#0a0b0c'], [false, false, '#bfbfbf']]);
});

test('scaffolds get the colors that newer versions of cadnano write', () => {
  const file = new Cadnano([0, 1]).strand('scaf', run(0, 2, 9)).strand('scaf', run(0, 12, 20)).strand('scaf', run(1, 9, 2), true).strand('stap', run(0, 9, 2));
  file.at(0).scaf_colors = [[2, 0x0a0b0c]];
  file.at(1).scaf_colors = [[5, 0x112233]];
  expect(file.read().strands.map(({ isScaffold, color }) => [isScaffold, color]))
    .toEqual([[true, '#0a0b0c'], [true, '#0066cc'], [false, '#bfbfbf'], [true, '#112233']]);
});

test('insertions and deletions at both ends of a domain are kept', () => {
  const file = new Cadnano([0, 1]).strand('scaf', [...run(0, 2, 9), ...run(1, 9, 2)]);
  for (const helix of file.vstrands) {
    helix.skip[2] = helix.skip[9] = helix.skip[30] = -1;
    helix.loop[3] = 1;
    helix.loop[8] = 2;
  }
  file.at(1).skip[9] = 0;
  file.at(1).loop[9] = 4;
  expect(domainsOf(file.read())).toEqual([[[0, 2, 9, [2, 9], [[3, 1], [8, 2]]], [1, 9, 2, [2], [[3, 1], [8, 2], [9, 4]]]]]);
});

test('insertions and deletions at the same base add up, as in cadnano', () => {
  const file = new Cadnano([0]).strand('scaf', run(0, 2, 9));
  Object.assign(file.at(0).loop, { 4: 1, 6: 3 });
  Object.assign(file.at(0).skip, { 4: -1, 6: -1 });
  expect(domainsOf(file.read())).toEqual([[[0, 2, 9, [], [[6, 2]]]]]);
});

test('a circular strand starts at a crossover and is not cut, and keeps its insertions and deletions', () => {
  const file = new Cadnano([0, 1]).strand('stap', [...run(0, 15, 0), ...run(1, 0, 15)], true);
  file.at(0).skip[5] = -1;
  file.at(0).loop[8] = 1;
  file.at(1).stap_colors.push([7, 0x112233]);
  const design = file.read();
  expect(design.strands[0]).toMatchObject({ circular: true, color: '#112233' });
  expect(domainsOf(design)).toEqual([[[0, 15, 0, [5], [[8, 1]]], [1, 0, 15, [], []]]]);
});

test('a circular strand can stay on one helix', () => {
  const design = new Cadnano([0]).strand('scaf', run(0, 3, 12), true).read();
  expect(design.strands[0]!.circular).toBe(true);
  expect(domainsOf(design)).toEqual([[[0, 3, 12, [], []]]]);
});

test('a crossover to the same helix starts a new domain', () => {
  expect(domainsOf(new Cadnano([0]).strand('scaf', [...run(0, 2, 6), ...run(0, 10, 14)]).read())).toEqual([[[0, 2, 6, [], []], [0, 10, 14, [], []]]]);
});

test('a domain of one base goes in the direction of its helix, longer ones as their bases do', () => {
  const design = new Cadnano([0, 1]).strand('scaf', [...run(0, 2, 6), [1, 6], ...run(0, 12, 16)]).strand('stap', run(0, 20, 25)).read();
  expect(design.strands[0]!.substrands.map((ss) => ss.type === 'domain' && ss.forward)).toEqual([true, false, true]);
  // which a staple does not do in cadnano on an even helix
  expect(domainsOf(design)[1]).toEqual([[0, 20, 25, [], []]]);
});

test('a file that is not right is refused with a reason', () => {
  const broken = (change: (file: Cadnano) => void) => () => {
    const file = new Cadnano([0, 1]).strand('scaf', run(0, 2, 6));
    change(file);
    return file.read();
  };
  expect(broken((f) => { f.at(0).scaf[6] = [0, 5, 7, 6]; })).toThrow('goes to offset 6 of helix 7, which does not exist');
  expect(broken((f) => { f.at(0).scaf[6] = [0, 5, 0, 4]; })).toThrow('comes twice to offset 4 of helix 0');
  expect(broken((f) => { f.at(1).skip.pop(); })).toThrow('must all have the same length');
  expect(broken((f) => { f.at(1).num = 0; })).toThrow(IllegalDesignError);
  expect(broken((f) => { f.at(0).scaf[3] = [1, 2]; })).toThrow('must have four integers');
  // naming the place, instead of printing the whole helix
  expect(broken((f) => { (f.at(1).loop as unknown[])[7] = null; })).toThrow('Number 8 in "loop" of helix number 2 of the cadnano design should be an integer, but it is null');
  expect(broken((f) => { delete (f.at(1) as { skip?: unknown }).skip; })).toThrow(/^"skip" is missing.{0,400}$/s);
  expect(() => readCadnano({ vstrands: [] })).toThrow('has no helices');
  expect(() => readCadnano({ vstrands: 3 })).toThrow('should be a list');
  expect(isCadnano({ strands: [] })).toBe(false);
  expect(isCadnano(null)).toBe(false);
});
