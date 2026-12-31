import { expect, test } from 'vitest';
import { describeAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { rotationForward } from '../src/reducers/rolls.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GEOMETRY, type Design, type Geometry } from '../src/state/design.ts';
import type { EditAction } from '../src/actions.ts';
import { drawStrand } from './drawStrand.ts';

const edit = (design: Design, action: EditAction): Design => appReducer({ ...INITIAL_STATE, design }, action).design!;

// helix 1 is right below helix 0; a crossover from offset 9 on helix 0 (forward) to offset 9 on helix 1 (reverse);
// helix 2 has no crossovers
const design = createDesign({
  helices: createHelices(3, 'square'),
  grid: 'square',
  strands: [drawStrand(0, 0).to(10).cross(1).to(0).build(), drawStrand(2, 0).to(10).build()],
});
const roll = (d: Design, idx: number) => d.helices.get(idx)!.roll;
const unstrain: EditAction = {
  type: 'unstrainCrossover', rolls: [
    { helix: 0, other: 1, forward: true, anchor: 9 },
    { helix: 1, other: 0, forward: false, anchor: 9 },
  ],
};

test('unstraining a crossover points the backbone of each helix at the other one', () => {
  const after = edit(design, unstrain);
  // down, toward helix 1
  expect(rotationForward(after, after.helices.get(0)!, 9)).toBeCloseTo(180);
  // the reverse backbone is 150 degrees past the forward one, so this points up, toward helix 0
  expect(rotationForward(after, after.helices.get(1)!, 9) + 150).toBeCloseTo(360);
  expect(roll(after, 2)).toBe(0);
});

test('relaxing rolls with one crossover per helix gives the same rolls as unstraining it', () => {
  const relaxed = edit(design, { type: 'relaxRolls', helices: 'all' });
  const unstrained = edit(design, unstrain);
  for (const idx of [0, 1]) expect(roll(relaxed, idx)).toBeCloseTo(roll(unstrained, idx));
  expect(roll(relaxed, 2)).toBe(0);
  expect(edit(relaxed, { type: 'relaxRolls', helices: 'all' })).toBe(relaxed);
  expect(roll(edit(design, { type: 'relaxRolls', helices: [1] }), 0)).toBe(0);
});

test('a circular strand also counts the crossover between its last and first domains', () => {
  const circle = createDesign({
    helices: createHelices(2, 'square'),
    grid: 'square',
    strands: [{ ...drawStrand(0, 0).to(10).cross(1).to(0).build(), circular: true }],
  });
  // crossovers at both ends of helix 0, at offsets 0 and 9, which both point down at helix 1
  const relaxed = roll(edit(circle, { type: 'relaxRolls', helices: [0] }), 0);
  const linear = roll(edit({ ...circle, strands: [{ ...circle.strands[0]!, circular: false }] }, { type: 'relaxRolls', helices: [0] }), 0);
  expect(linear).toBeCloseTo(180 - 360 * 9 / 10.5 + 360);
  // the backbone at offsets 0 and 9 is at 0 and 308.6 degrees past the roll; the angle halfway between them is 334.3
  const halfway = 360 * 9 / 10.5 + (360 - 360 * 9 / 10.5) / 2;
  expect(relaxed).toBeCloseTo(180 - halfway + 360);
});

test('descriptions', () => {
  expect(describeAction({ type: 'relaxRolls', helices: 'all' })).toBe('set helix rolls to unstrain crossovers');
  expect(describeAction(unstrain)).toBe('unstrain backbone at crossover');
});

test('relaxed rolls do not depend on the order of strands, even when two angles tie', () => {
  // helix 0 in the middle, with crossovers 21 bases apart (two turns) to the four helices around it
  const helices = [[0, 0], [0, 1], [1, 0], [0, -1], [-1, 0]].map(([h, v], idx) => ({ idx, gridPosition: { h: h!, v: v! }, maxOffset: 100 }));
  const others = [1, 3, 2, 4];
  const strands = others.map((other, k) => drawStrand(0, 21 * k + 1).to(21 * k + 6).cross(other).to(21 * k + 1).build());
  const relax = (order: number[]) => roll(edit(createDesign({ helices, grid: 'square', strands: order.map((k) => strands[k]!) }), { type: 'relaxRolls', helices: [0] }), 0);
  expect(relax([0, 1, 3, 2])).toBe(relax([0, 1, 2, 3]));
});

test('relaxing rolls counts insertions, deletions and the smallest offset, as unstraining does', () => {
  const shifted = createDesign({
    helices: createHelices(2, 'square').map((h) => ({ ...h, minOffset: 2 })),
    grid: 'square',
    strands: [drawStrand(0, 2).to(10).deletions(4).insertions({ offset: 6, length: 3 }).cross(1).to(2).build()],
  });
  const relaxed = edit(shifted, { type: 'relaxRolls', helices: 'all' });
  const unstrained = edit(shifted, { type: 'unstrainCrossover', rolls: [{ helix: 0, other: 1, forward: true, anchor: 9 }, { helix: 1, other: 0, forward: false, anchor: 9 }] });
  expect(rotationForward(relaxed, relaxed.helices.get(0)!, 9)).toBeCloseTo(180);
  for (const idx of [0, 1]) expect(roll(relaxed, idx)).toBeCloseTo(roll(unstrained, idx));
});

// scadnano-python-package#361: the Python package relaxes rolls with the design's geometry even in a group with its own
test.for([3, 9])('rolls are the same after inlining an insertion or deletion at offset %i, also next to the crossover', (offset) => {
  const insertion = { offset, length: 2 };
  for (const strand of [
    drawStrand(0, 0).to(10).deletions(offset).cross(1).to(0).deletions(offset), drawStrand(0, 0).to(10).insertions(insertion).cross(1).to(0).insertions(insertion),
    drawStrand(1, 0).to(10).insertions(insertion).cross(0).to(0).insertions(insertion),
  ]) {
    const before = createDesign({ helices: createHelices(2, 'square'), strands: [strand.build()] });
    const inlined = edit(before, { type: 'inlineInsertionsDeletions' });
    const last = Math.max(...inlined.strands[0]!.substrands.flatMap((ss) => ss.type === 'domain' ? [ss.end - 1] : []));
    const unstrainAt = (anchor: number): EditAction => ({ ...unstrain, rolls: [0, 1].map((helix) => ({
      helix, other: 1 - helix, anchor, forward: strand.build().substrands.some((ss) => ss.type === 'domain' && ss.helix === helix && ss.forward),
    })) } as EditAction);
    for (const [a, b] of [[edit(before, { type: 'relaxRolls', helices: 'all' } as EditAction), edit(inlined, { type: 'relaxRolls', helices: 'all' } as EditAction)], [edit(before, unstrainAt(9)), edit(inlined, unstrainAt(last))]]) {
      for (const idx of [0, 1]) expect(roll(a!, idx)).toBeCloseTo(roll(b!, idx), 6);
    }
  }
});

test('relaxing rolls uses the geometry of the helix group when it has one', () => {
  const geometry = { ...DEFAULT_GEOMETRY, basesPerTurn: 12 };
  const strands = [drawStrand(0, 0).to(8).cross(1).to(0).build()];
  const helices = createHelices(2, 'square').map((helix) => ({ ...helix, group: 'g' }));
  const relaxedRolls = (designGeometry: Geometry, groupGeometry: Geometry | undefined) => {
    const d = createDesign({ helices, strands, geometry: designGeometry, groups: new Map([['g', createGroup({ grid: 'square', geometry: groupGeometry })]]) });
    const relaxed = edit(d, { type: 'relaxRolls', helices: 'all' });
    return [roll(relaxed, 0), roll(relaxed, 1)];
  };
  const inDesign = relaxedRolls(geometry, undefined);
  expect(relaxedRolls(DEFAULT_GEOMETRY, geometry)).toEqual(inDesign);
  expect(relaxedRolls(DEFAULT_GEOMETRY, undefined)).not.toEqual(inDesign);
});
