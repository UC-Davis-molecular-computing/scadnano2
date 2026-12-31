import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { setHelixCoordinatesOrProblem, type HelixCoordinatesOptions } from '../src/reducers/helixCoordinates.ts';
import { angleAtEnd } from '../src/reducers/rolls.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup } from '../src/state/createDesign.ts';
import { DEFAULT_GEOMETRY, type Design, type Domain, type Strand } from '../src/state/design.ts';
import { partsOf } from '../src/state/parts.ts';
import { drawStrand } from './drawStrand.ts';

const scaffold = (strand: Strand): Strand => ({ ...strand, isScaffold: true });
/** Helices 0, 1, 2 of a group without a grid; the first one is not at the origin. */
const helices = [0, 1, 2].map((idx) => ({ idx, position: { x: 3 + idx, y: 4, z: 5 + idx }, roll: 20 * idx, maxOffset: 40 }));
const designOf = (strands: Strand[], more: Partial<Parameters<typeof createDesign>[0]> = {}): Design => createDesign({ helices, grid: 'none', strands, ...more });
const ALL: HelixCoordinatesOptions = { group: 'default_group', helices: 'all', selected: [], scaffold: true, staple: true };
const set = (design: Design, options: Partial<HelixCoordinatesOptions> = {}): Design => {
  const result = setHelixCoordinatesOrProblem(design, { ...ALL, ...options });
  if (typeof result === 'string') throw new Error(result);
  return result;
};
const at = (design: Design, idx: number) => design.helices.get(idx)!.position!;
const crossover = (strand: Strand, i = 0) => partsOf(strand, 'crossover')[i]!.part;

/** Checks that these helices are next to each other, and that both ends of the crossover point at the other helix. */
function expectStraight(design: Design, strand: Strand, i = 0, minorGroove = DEFAULT_GEOMETRY.minorGrooveAngle, distance = 3) {
  const [a, b] = [strand.substrands[i] as Domain, strand.substrands[(i + 1) % strand.substrands.length] as Domain];
  for (const [domain, other, is5p] of [[a, b, false], [b, a, true]] as const) {
    const from = at(design, domain.helix), to = at(design, other.helix);
    expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeCloseTo(distance);
    const angle = (angleAtEnd(design, design.helices.get(domain.helix)!, domain, is5p) + (domain.forward ? 0 : minorGroove)) * Math.PI / 180;
    expect(Math.sin(angle)).toBeCloseTo((to.x - from.x) / distance);
    expect(-Math.cos(angle)).toBeCloseTo((to.y - from.y) / distance);
  }
}

const down = drawStrand(0, 0).to(10).cross(1).to(0).build(), up = drawStrand(2, 5).to(17).cross(1).to(12).build();

test('crossovers point straight at the other helix, and the first helix stays', () => {
  const before = designOf([down, up]), after = set(before);
  expectStraight(after, down);
  expectStraight(after, up);
  expect(after.helices.get(0)).toEqual(before.helices.get(0));
  expect([1, 2].map((idx) => at(after, idx).z)).toEqual([6, 7]);
  // a known angle: offset 9 of helix 0 is 9 bases along
  expect(at(after, 1).x).toBeCloseTo(3 + 3 * Math.sin(9 / 10.5 * 2 * Math.PI));
  expect(at(after, 1).y).toBeCloseTo(4 - 3 * Math.cos(9 / 10.5 * 2 * Math.PI));
});

test('one undo step', () => {
  const state = appReducer({ ...INITIAL_STATE, design: designOf([down, up]) }, { type: 'setHelixCoordinates', ...ALL });
  expect(state.undoRedo.undo.map(({ description }) => description)).toEqual(['set helix coordinates based on crossovers']);
  expect(state.design).toEqual(set(designOf([down, up])));
  // nothing is left to do
  expect(appReducer(state, { type: 'setHelixCoordinates', ...ALL })).toBe(state);
});

test('insertions and deletions, also at the crossover, and smallest offsets', () => {
  const bent = drawStrand(0, 3).to(20).insertions({ offset: 19, length: 2 }).deletions(7).cross(1).to(5).deletions(19).build();
  const after = set(createDesign({ helices: helices.slice(0, 2).map((h) => ({ ...h, minOffset: 2 })), grid: 'none', strands: [bent] }));
  expectStraight(after, bent);
});

test('inlining insertions and deletions, also at the crossover, changes nothing', () => {
  const inline = (design: Design) => appReducer({ ...INITIAL_STATE, design }, { type: 'inlineInsertionsDeletions' }).design!;
  for (const offset of [3, 9]) {
    for (const drawing of [drawStrand(0, 0).to(10).insertions({ offset, length: 2 }), drawStrand(0, 0).to(10).deletions(offset)]) {
      const strand = drawing.cross(1).to(0).build();
      const design = createDesign({ helices: helices.slice(0, 2), grid: 'none', strands: [strand] });
      const [a, b] = [set(design), set(inline(design))].map((d) => d.helices.get(1)!);
      expect(a!.roll).toBeCloseTo(b!.roll);
      expect(a!.position!.x).toBeCloseTo(b!.position!.x);
      expect(a!.position!.y).toBeCloseTo(b!.position!.y);
    }
  }
});

test('the geometry of the group', () => {
  const geometry = { ...DEFAULT_GEOMETRY, minorGrooveAngle: 120, helixRadius: 2, interHelixGap: 0.5 };
  const design = createDesign({ helices: helices.map((h) => ({ ...h, group: 'g' })), groups: new Map([['g', createGroup({ grid: 'none', geometry, helicesViewOrder: [0, 1, 2] })]]), strands: [down, up] });
  const after = set(design, { group: 'g' });
  expectStraight(after, down, 0, 120, 4.5);
  expectStraight(after, up, 0, 120, 4.5);
});

test('helices go in the order of the main view, and only selected ones and those of the group are moved', () => {
  const reversed = createDesign({
    helices: [...helices.map((h) => ({ ...h, group: 'g' })), { idx: 9, position: { x: 0, y: 0, z: 0 }, maxOffset: 9 }],
    groups: new Map([['g', createGroup({ grid: 'none', helicesViewOrder: [2, 1, 0] })], ['default_group', createGroup({ grid: 'none' })]]), strands: [down, up],
  });
  const after = set(reversed, { group: 'g' });
  expect(after.helices.get(2)).toEqual(reversed.helices.get(2));
  expect(after.helices.get(9)).toBe(reversed.helices.get(9));
  expectStraight(after, down);
  expectStraight(after, up);
  const two = set(reversed, { group: 'g', helices: [0, 1, 9] });
  expect([0, 2, 9].filter((idx) => two.helices.get(idx) !== reversed.helices.get(idx))).toEqual([0]);
  expectStraight(two, down);
});

describe('which crossover', () => {
  // at 9, 19, 29, the last also from the reverse strand
  const [a, b, c] = [drawStrand(0, 0).to(10).cross(1).to(0).build(), scaffold(drawStrand(0, 12).to(20).cross(1).to(12).build()), drawStrand(1, 25).to(30).cross(0).to(25).build()];
  const design = createDesign({ helices: helices.slice(0, 2), grid: 'none', strands: [c, b, a] });

  test('the leftmost one of the kinds that are on', () => {
    expectStraight(set(design), a);
    expectStraight(set(design, { staple: false }), b);
    expectStraight(set(design, { scaffold: false }), a);
    // not an origami
    expectStraight(set({ ...design, strands: [c, a] }, { staple: false }), a);
  });

  test('the leftmost one on the helix that comes first', () => {
    const [left, right] = [drawStrand(0, 0).to(8).cross(1, 30).to(22).build(), drawStrand(0, 10).to(18).cross(1, 8).to(0).build()];
    expectStraight(set(createDesign({ helices: helices.slice(0, 2), grid: 'none', strands: [right, left] })), left);
  });

  test('the selected one', () => {
    for (const strand of [a, b, c]) expectStraight(set(design, { selected: [crossover(strand)] }), strand);
    // also of a kind that is off
    expectStraight(set(design, { staple: false, selected: [crossover(a)] }), a);
    expect(setHelixCoordinatesOrProblem(design, { ...ALL, selected: [crossover(a), crossover(c)] })).toContain('multiple crossovers between helices 0 and 1');
  });

  test('the one that closes a circular strand', () => {
    const circle = { ...drawStrand(0, 0).to(10).cross(1).to(0).build(), circular: true };
    const both = createDesign({ helices: helices.slice(0, 2), grid: 'none', strands: [circle] });
    expectStraight(set(both), circle, 1);
    expectStraight(set(both, { selected: [crossover(circle, 0)] }), circle, 0);
  });
});

test('problems, which change nothing', () => {
  const problem = (design: Design, options: Partial<HelixCoordinatesOptions> = {}) => {
    expect(appReducer({ ...INITIAL_STATE, design }, { type: 'setHelixCoordinates', ...ALL, ...options }).design).toBe(design);
    return setHelixCoordinatesOrProblem(design, { ...ALL, ...options });
  };
  expect(problem(designOf([down]))).toBe('There must be at least one crossover between helices 1 and 2.');
  expect(problem(designOf([down, scaffold(up)]), { staple: false })).toBe('There must be at least one scaffold crossover between helices 0 and 1.');
  expect(problem(designOf([down, scaffold(up)]), { scaffold: false })).toBe('There must be at least one staple crossover between helices 1 and 2.');
  expect(problem(designOf([down, up]), { helices: [1] })).toContain('at least two');
  expect(problem(createDesign({ helices: [], grid: 'square', strands: [] }))).toContain('must be none');
  expect(problem(designOf([down, up]), { group: 'x' })).toContain('no helix group');
});
