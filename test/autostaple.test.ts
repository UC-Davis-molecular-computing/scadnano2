import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { describeAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { autostapleOrProblem } from '../src/reducers/autostaple.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_STRAND_COLOR, type Design, type Grid, type Strand } from '../src/state/design.ts';
import { domainsByHelix, domainsOf } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const scaffold = (drawing: Drawing): Strand => ({ ...drawing.build(), isScaffold: true });
const row = (count: number, grid: Grid, strands: Strand[]): Design => createDesign({ helices: createHelices(count, grid), grid, strands });
/** Two helices next to each other, with positions given as [h, v]. */
const pair = (first: [number, number], second: [number, number], grid: Grid, ...strands: Strand[]): Design => createDesign({
  helices: [first, second].map(([h, v], idx) => ({ idx, maxOffset: 128, gridPosition: { h, v } })), grid, strands,
});

const staple = (design: Design): Design => appReducer({ ...INITIAL_STATE, design }, { type: 'autostaple' }).design!;
const problem = (design: Design): Design | string => autostapleOrProblem(design, () => DEFAULT_STRAND_COLOR);

/** Each staple as its domains from 5' to 3', such as `1>24-56 0<24-56`; circular ones start with `o` and are turned to start at the smallest. */
function staples(design: Design): string[] {
  return design.strands.filter((strand) => !strand.isScaffold).map((strand) => {
    const domains = domainsOf(strand).map(({ helix, forward, start, end }) => `${helix}${forward ? '>' : '<'}${start}-${end}`);
    if (!strand.circular) return domains.join(' ');
    const first = domains.indexOf([...domains].sort()[0]!);
    return `o ${[...domains.slice(first), ...domains.slice(0, first)].join(' ')}`;
  }).sort();
}

const PAIRS: Readonly<Record<string, string>> = { A: 'T', C: 'G', G: 'C', T: 'A', '?': '?' };
/** Checks that the DNA of each staple domain is the complement of the scaffold, by reading both along each helix. */
function expectPaired(design: Design): void {
  for (const all of domainsByHelix(design).values()) {
    const read = (isScaffold: boolean) => all.filter(({ strand }) => strand.isScaffold === isScaffold)
      .map(({ domain: { forward, dnaSequence } }) => forward ? dnaSequence! : [...dnaSequence!].reverse().join('')).join('');
    expect(read(false)).toBe([...read(true)].map((base) => PAIRS[base]).join(''));
  }
}
const bases = (length: number): string => Array.from({ length }, (_, i) => 'ACGT'[(i * i + (i >> 2)) % 4]).join('');

describe('crossovers', () => {
  test('on two helices next to each other on the square grid', () => {
    const design = staple(row(2, 'square', [scaffold(drawStrand(0, 0).to(64).cross(1).to(0))]));
    expect(staples(design)).toEqual(['0<56-64 1>56-64', '1>0-24 0<0-24', 'o 0<24-56 1>24-56'].sort());
  });

  test('are the same wherever the helices are on the square grid, and whichever way the scaffold goes first', () => {
    const drawing = () => scaffold(drawStrand(0, 0).to(64).cross(1).to(0));
    for (const v of [7, 8]) expect(staples(staple(pair([4, v], [5, v], 'square', drawing())))).toEqual(['o 0<0-32 1>0-32', 'o 0<32-64 1>32-64']);
    // seen from helix 1, where the scaffold goes forward, the other is now to the left
    const reversed = scaffold(drawStrand(0, 64).to(0).cross(1).to(64));
    for (const v of [7, 8]) expect(staples(staple(pair([4, v], [5, v], 'square', reversed)))).toEqual(['0>0-16 1<0-16', '1<48-64 0>48-64', 'o 0>16-48 1<16-48']);
  });

  test('depend on the direction to the neighbor', () => {
    const cuts = (second: [number, number]) => {
      const design = staple(pair([4, 4], second, 'square', scaffold(drawStrand(0, 0).to(128)), scaffold(drawStrand(1, 128).to(0))));
      return domainsByHelix(design).get(0)!.filter(({ strand }) => !strand.isScaffold).map(({ domain }) => domain.start).slice(1);
    };
    expect(cuts([5, 4])).toEqual([32, 64, 96]);
    expect(cuts([4, 5])).toEqual([24, 56, 88, 120]);
    expect(cuts([3, 4])).toEqual([16, 48, 80, 112]);
    expect(cuts([4, 3])).toEqual([8, 40, 72, 104]);
    expect(cuts([5, 5])).toEqual([]);
  });

  test('on the honeycomb grid', () => {
    const cuts = (second: [number, number]) => {
      const design = staple(pair([4, 4], second, 'honeycomb', scaffold(drawStrand(0, 0).to(84)), scaffold(drawStrand(1, 84).to(0))));
      return domainsByHelix(design).get(0)!.filter(({ strand }) => !strand.isScaffold).map(({ domain }) => domain.start).slice(1);
    };
    expect(cuts([5, 4])).toEqual([7, 28, 49, 70]);
    expect(cuts([4, 3])).toEqual([14, 35, 56, 77]);
    expect(cuts([3, 4])).toEqual([21, 42, 63]);
    expect(cuts([4, 5])).toEqual([]);
  });

  test('are not put next to those of the scaffold', () => {
    // the scaffold crosses over at 28|29, five offsets right of the staple position 23|24
    const design = staple(pair([4, 4], [4, 5], 'square', scaffold(drawStrand(0, 0).to(29).cross(1).to(0)), scaffold(drawStrand(1, 128).to(29).cross(0).to(128))));
    expect(staples(design).join(' ')).not.toContain('24');
    expect(staples(design).join(' ')).toContain('56');
  });

  test('join staples where the scaffold ends just there', () => {
    // Dart crashes here: "Cannot add half crossover at (helix=1, offset=24). There is no Domain there."
    const design = pair([4, 4], [4, 5], 'square', scaffold(drawStrand(0, 0).to(24).cross(1).to(0)));
    expect(staples(staple(design))).toEqual(['1>0-24 0<0-24']);
  });

  test('do not count the ends of the scaffold as its crossovers', () => {
    // offset 11 is four left of the position 15|16, where a crossover of the scaffold would keep staples from crossing over
    const design = (joined: boolean) => pair([4, 4], [3, 4], 'square', ...joined
      ? [scaffold(drawStrand(1, 64).to(11).cross(0).to(64))]
      : [scaffold(drawStrand(0, 11).to(64)), scaffold(drawStrand(1, 64).to(11))]);
    expect(staples(staple(design(false))).join(' ')).toContain('0<11-16');
    expect(staples(staple(design(true))).join(' ')).not.toContain('0<11-16');
  });

  test('see crossovers of the scaffold at both ends of a domain in its middle', () => {
    // the middle domain, on helix 1, goes in reverse, so its right end is where the scaffold comes in, at 27 = 31 - 4
    const middle = scaffold(drawStrand(2, 0).to(28).cross(1).to(0).cross(0).to(28));
    const design = createDesign({
      grid: 'square', strands: [middle, scaffold(drawStrand(0, 28).to(64).cross(1).to(28))],
      helices: [[4, 4], [5, 4], [6, 4]].map(([h, v], idx) => ({ idx, maxOffset: 64, gridPosition: { h: h!, v: v! } })),
    });
    expect(staples(staple(design)).join(' ')).not.toMatch(/0<32|0<[0-9]+-32/);
  });

  /** The staples if the scaffold is on two helices from `start0` and `start1` to `end0` and `end1`, not joined. */
  const ofFree = (start0: number, end0: number, start1: number, end1: number) =>
    staples(staple(pair([4, 4], [4, 5], 'square', scaffold(drawStrand(0, start0).to(end0)), scaffold(drawStrand(1, end1).to(start1)))));

  test('leave more than one base at a free end of the scaffold', () => {
    // there is a position at 23|24
    const isCut = (end0: number, end1: number) => ofFree(0, end0, 0, end1).includes('1>0-24 0<0-24');
    expect([isCut(25, 25), isCut(26, 26), isCut(25, 40), isCut(40, 25)]).toEqual([false, true, false, false]);
    expect(ofFree(23, 64, 23, 64)).toEqual(['0<56-64 1>56-64', '1>23-56 0<23-56']);
    expect(ofFree(22, 64, 22, 64)).toContain('1>22-24 0<22-24');
  });

  test('leave more bases where the scaffold crosses over at its end', () => {
    const right = [25, 26, 27].map((end) => staples(staple(pair([4, 4], [4, 5], 'square', scaffold(drawStrand(0, 0).to(end).cross(1).to(0))))));
    expect(right.map((all) => all.includes('1>0-24 0<0-24'))).toEqual([false, false, true]);
    const left = [23, 22, 21, 20].map((start) => staples(staple(pair([4, 4], [4, 5], 'square', scaffold(drawStrand(1, 64).to(start).cross(0).to(64))))));
    expect(left.map((all) => all.includes('o 0<24-56 1>24-56'))).toEqual([false, false, false, true]);
  });

  test('go on over a seam of the scaffold', () => {
    const design = pair([4, 4], [4, 5], 'square', scaffold(drawStrand(0, 0).to(40).cross(1).to(0)), scaffold(drawStrand(1, 64).to(40).cross(0).to(64)));
    expect(staples(staple(design))).toEqual(['0<56-64 1>56-64', '1>0-24 0<0-24', 'o 0<24-56 1>24-56']);
  });

  test('not between helices where the scaffold goes the same way', () => {
    const design = pair([4, 4], [4, 5], 'square', scaffold(drawStrand(0, 0).to(64)), scaffold(drawStrand(1, 0).to(64)));
    expect(staples(staple(design))).toEqual(['0<0-64', '1<0-64']);
  });

  test('see where a circular scaffold is closed, and that an extension is not a crossover', () => {
    const circular = { ...scaffold(drawStrand(1, 26).to(0).cross(0).to(26)), circular: true };
    expect(staples(staple(pair([4, 4], [4, 5], 'square', circular)))).toEqual(['0<0-26', '1>0-26']);
    const extended = pair([4, 4], [4, 5], 'square', scaffold(drawStrand(0, 0).to(26)), scaffold(drawStrand(1, 26).extension(4).to(0)));
    expect(staples(staple(extended))).toEqual(['0<24-26 1>24-26', '1>0-24 0<0-24']);
  });

  test('at negative offsets too', () => {
    const helices = [4, 5].map((v, idx) => ({ idx, minOffset: -64, maxOffset: 0, gridPosition: { h: 4, v } }));
    const design = createDesign({ helices, grid: 'square', strands: [scaffold(drawStrand(0, -64).to(0).cross(1).to(-64))] });
    expect(staples(staple(design))).toEqual(['0<-8-0 1>-8-0', '1>-64--40 0<-64--40', 'o 0<-40--8 1>-40--8'].sort());
  });
});

describe('what the staples have', () => {
  const drawing = () => drawStrand(0, 0).to(64).deletions(20).insertions({ offset: 30, length: 2 }).cross(1).to(0).deletions(40).insertions({ offset: 10, length: 1 });

  test('the deletions and insertions of the scaffold, and the complement of its DNA', () => {
    const design = staple(row(2, 'square', [scaffold(drawing().sequence(bases(129)))]));
    const domains = design.strands.filter((strand) => !strand.isScaffold).flatMap(domainsOf);
    expect(domains.flatMap(({ helix, deletions }) => deletions.map((offset) => [helix, offset])).sort()).toEqual([[0, 20], [1, 40]]);
    expect(domains.flatMap(({ helix, insertions }) => insertions.map(({ offset, length }) => [helix, offset, length])).sort()).toEqual([[0, 30, 2], [1, 10, 1]]);
    expectPaired(design);
  });

  test('no DNA if the scaffold has none', () => {
    const design = staple(row(2, 'square', [scaffold(drawing())]));
    expect(design.strands.flatMap((strand) => strand.substrands).every((ss) => ss.dnaSequence === undefined)).toBe(true);
  });

  test('different colors', () => {
    const colors = staple(row(2, 'square', [scaffold(drawing())])).strands.filter((strand) => !strand.isScaffold).map(({ color }) => color);
    expect(new Set(colors).size).toBe(3);
  });

  test('nothing of the old staples', () => {
    const old = drawStrand(0, 64).to(40).loopout(1, 4).to(60).extension(5).name('old').build();
    expect(staples(staple(row(2, 'square', [scaffold(drawing()), old])))).toHaveLength(3);
  });
});

describe('scaffolds of any shape', () => {
  test('helices without scaffold, with any numbers', () => {
    const helices = [7, 2, 5].map((idx, h) => ({ idx, maxOffset: 64, gridPosition: { h, v: 0 } }));
    const design = createDesign({ helices, grid: 'square', strands: [scaffold(drawStrand(7, 0).to(64).cross(2).to(0)), drawStrand(5, 0).to(64).build()] });
    expect(staples(staple(design)).join(' ')).not.toContain('5>');
    expect(staples(staple(design))).toEqual(['o 2>0-32 7<0-32', 'o 2>32-64 7<32-64']);
  });

  test('groups with their own grids are not joined', () => {
    const helices = ['a', 'a', 'b', 'b'].map((group, idx) => ({ idx, group, maxOffset: 64, gridPosition: { h: idx % 2, v: 0 } }));
    const groups = new Map([['a', createGroup({ grid: 'square' })], ['b', createGroup({ grid: 'honeycomb' })]]);
    const design = staple(createDesign({ helices, groups, strands: [0, 2].map((idx) => scaffold(drawStrand(idx, 0).to(64).cross(idx + 1).to(0))) }));
    for (const strand of design.strands) expect(new Set(domainsOf(strand).map(({ helix }) => helix < 2)).size).toBe(1);
    expect(staples(design).length).toBeGreaterThan(4);
  });

  test('loopouts and extensions', () => {
    const design = staple(row(2, 'square', [scaffold(drawStrand(0, 0).extension(4).to(64).loopout(1, 5).to(0).sequence(bases(137)))]));
    expect(staples(design)).toHaveLength(3);
    expectPaired(design);
  });

  test('every example design with a scaffold', () => {
    for (const name of ['16_helix_origami_rectangle', '16_helix_origami_rectangle_idt', '16_helix_origami_rectangle_no_twist',
      '2_staple_2_helix_origami_deletions_insertions_mods', '6_helix_bundle_honeycomb', '6_helix_origami_rectangle', 'very_large_origami']) {
      const before = readDesign(readFileSync(`public/examples/${name}.sc`, 'utf8')), after = staple(before);
      expect(after.strands.filter(({ isScaffold }) => isScaffold)).toEqual(before.strands.filter(({ isScaffold }) => isScaffold));
      for (const [helix, all] of domainsByHelix(after)) {
        const covers = (isScaffold: boolean) => all.filter(({ strand }) => strand.isScaffold === isScaffold)
          .reduce((sum, { domain }) => sum + domain.end - domain.start, 0);
        expect(covers(false), `helix ${helix} of ${name}`).toBe(covers(true));
      }
      if (before.strands.find(({ isScaffold }) => isScaffold)!.substrands[0]!.dnaSequence) expectPaired(after);
    }
  });
});

describe('problems', () => {
  const line = () => drawStrand(0, 0).to(64);
  test('are told', () => {
    expect(problem(row(1, 'square', [line().build()]))).toMatch(/no scaffold/);
    expect(problem(row(1, 'hex', [scaffold(line())]))).toMatch(/square or honeycomb/);
    expect(problem(row(1, 'square', [scaffold(line()), scaffold(drawStrand(0, 64).to(0))]))).toMatch(/both directions on helix 0/);
    expect(problem(pair([1, 0], [2, 0], 'honeycomb', scaffold(line())))).toMatch(/helix 0, which is at \(1, 0\)/);
  });

  test('change nothing', () => {
    const state = { ...INITIAL_STATE, design: row(1, 'square', [line().build()]) };
    expect(appReducer(state, { type: 'autostaple' })).toBe(state);
  });

  test('description for undoing', () => expect(describeAction({ type: 'autostaple' })).toBe('autostaple'));
});
