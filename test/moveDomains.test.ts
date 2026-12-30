import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GROUP_NAME, type HelixGroup, type Modification3Prime, type Modification5Prime, type ModificationInternal } from '../src/state/design.ts';
import type { Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const common = { connectorLength: 4, unknownFields: {} };
const biotin5p: Modification5Prime = { ...common, location: "5'", displayText: 'B', vendorCode: '/5Biosg/' };
const cy33p: Modification3Prime = { ...common, location: "3'", displayText: 'Cy3', vendorCode: '/3Cy3Sp/' };
const cy3: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/' };

/** Helices 0 to `numHelices` - 1 with offsets from `minOffset` to 32, by default in one group, in the order of their idx. */
const stateWith = (
  drawings: Drawing[], { numHelices = 3, minOffset = 0, groups }: { numHelices?: number; minOffset?: number; groups?: Map<string, HelixGroup> } = {},
): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({
    helices: createHelices(numHelices, 'square').map((helix) => ({
      ...helix, minOffset, maxOffset: 32,
      group: [...groups?.entries() ?? []].find(([, group]) => group.helicesViewOrder.includes(helix.idx))?.[0],
    })),
    groups, strands: drawings.map((drawing) => drawing.build()),
  }),
});

const at = (helix: number, forward: boolean, offset: number): Address => ({ helix, forward, offset });

const move = (state: AppState, domains: Address[], from: Address, to: Address): AppState =>
  appReducer(state, { type: 'moveDomains', domains, from, to });
/** Moves the domains with a base at these addresses, `rowsDown` and `offsetsRight` from the first of them. */
const moveBy = (state: AppState, rowsDown: number, offsetsRight: number, ...domains: Address[]): AppState => {
  const from = domains[0]!;
  return move(state, domains, from, at(from.helix + rowsDown, from.forward, from.offset + offsetsRight));
};

/** Only the strands may change. */
function expectStrands(before: AppState, after: AppState, ...expected: Drawing[]): void {
  expect(after.design).toEqual({ ...before.design, strands: expected.map((drawing) => drawing.build()) });
}

describe('one domain of a strand with a crossover', () => {
  // the domain on helix 1 stays where it is
  const draw = (helix: number, start: number, otherHelix = 1): Drawing =>
    drawStrand(helix, start).to(start + 8).cross(otherHelix, 12).to(4).sequence('ACGTACGTTTGGCCAA');
  const state = stateWith([draw(0, 8)]);

  test.for<[string, number, number, Drawing]>([
    ['right', 0, 5, draw(0, 13)],
    ['left', 0, -8, draw(0, 0)],
    ['down', 2, 0, draw(2, 8)],
    ['down and left', 1, -3, draw(1, 5)], // onto helix 1 going right, which has only the other domain going left
  ])('%s', ([, rowsDown, offsetsRight, expected]) => {
    expectStrands(state, moveBy(state, rowsDown, offsetsRight, at(0, true, 10)), expected);
  });

  test('up', () => {
    const below = stateWith([draw(2, 8, 0)]);
    expectStrands(below, moveBy(below, -2, 1, at(2, true, 15)), draw(0, 9, 0));
  });

  test('changing direction keeps the DNA of the domain as it is', () => {
    const after = move(state, [at(0, true, 8)], at(0, true, 8), at(2, false, 10));
    expectStrands(state, after, drawStrand(2, 18).to(10).cross(1, 12).to(4).sequence('ACGTACGTTTGGCCAA'));
  });

  test('changing direction onto a domain that does not move is refused', () => {
    expect(move(state, [at(0, true, 8)], at(0, true, 8), at(1, false, 4))).toBe(state);
  });
});

test('several domains of one strand, also onto where one of them was', () => {
  const draw = (top: number, offset: number): Drawing =>
    drawStrand(top, offset).to(offset + 8).cross(1, 12).to(4).cross(top + 2, offset).to(offset + 8);
  const state = stateWith([draw(0, 0)], { numHelices: 5 });
  const domains = [at(0, true, 0), at(2, true, 0)];
  expectStrands(state, moveBy(state, 0, 6, ...domains), draw(0, 6));
  expectStrands(state, moveBy(state, 2, 3, ...domains), draw(2, 3));
});

describe('several strands', () => {
  const a = (helix: number, offset: number): Drawing => drawStrand(helix, offset).to(offset + 8).sequence('AAAACCCC');
  const b = (helix: number, offset: number): Drawing => drawStrand(helix, offset).to(offset + 8).sequence('GGGGTTTT');
  const c = drawStrand(1, 16).to(0); // going left, does not move

  test('move together, also onto where the other was', () => {
    const state = stateWith([a(0, 0), b(1, 0), c]);
    expectStrands(state, moveBy(state, 1, 4, at(0, true, 0), at(1, true, 7)), a(1, 4), b(2, 4), c);
    expectStrands(state, moveBy(state, 0, 8, at(0, true, 0), at(1, true, 7)), a(0, 8), b(1, 8), c);
  });

  test('a domain that does not move stops them', () => {
    const state = stateWith([a(0, 0), b(0, 10), c]);
    expectStrands(state, moveBy(state, 0, 2, at(0, true, 3)), a(0, 2), b(0, 10), c);
    expect(moveBy(state, 0, 3, at(0, true, 3))).toBe(state);
    // c goes left, so it does not stop them
    expectStrands(state, moveBy(state, 1, 0, at(0, true, 3), at(0, true, 12)), a(1, 0), b(1, 10), c);
  });

  test('moving domains do not overlap the fixed ones when moving together', () => {
    const state = stateWith([a(0, 0), b(0, 10), a(1, 20)]);
    expect(moveBy(state, 1, 12, at(0, true, 0), at(0, true, 10))).toBe(state);
    expectStrands(state, moveBy(state, 1, 2, at(0, true, 0), at(0, true, 10)), a(1, 2), b(1, 12), a(1, 20));
  });
});

describe('staying inside the helices', () => {
  const draw = (helix: number, offset: number): Drawing => drawStrand(helix, offset).to(offset + 8);

  test.for<[string, number, number, number | undefined]>([
    ['up to the max offset', 0, 24, 24], ['past the max offset', 0, 25, undefined],
    ['down to the min offset', 0, -4, -4], ['past the min offset', 0, -5, undefined],
    ['past the last helix', 3, 0, undefined], ['past the first helix', -1, 0, undefined],
  ])('%s', ([, rowsDown, offsetsRight, offset]) => {
    const state = stateWith([draw(0, 0), draw(2, 0)], { minOffset: -4 });
    const after = moveBy(state, rowsDown, offsetsRight, at(0, true, 0));
    if (offset === undefined) expect(after).toBe(state);
    else expectStrands(state, after, draw(0, offset), draw(2, 0));
    // each of several domains has to stay inside
    if (rowsDown === 0) {
      const both = moveBy(state, rowsDown, offsetsRight, at(0, true, 0), at(2, true, 0));
      if (offset === undefined) expect(both).toBe(state);
      else expectStrands(state, both, draw(0, offset), draw(2, offset));
    }
  });

  test('the lowest domain must not leave the last helix', () => {
    const state = stateWith([draw(0, 0), draw(2, 0)]);
    expect(moveBy(state, 1, 0, at(0, true, 0), at(2, true, 0))).toBe(state);
  });
});

describe('helix groups', () => {
  const groups = new Map([
    ['A', createGroup({ helicesViewOrder: [0, 1] })], ['B', createGroup({ helicesViewOrder: [2, 3] })],
  ]);
  const state = stateWith([drawStrand(0, 0).to(8).cross(2).to(0)], { numHelices: 4, groups });

  test('a domain moves inside its group', () => {
    expectStrands(state, moveBy(state, 1, 2, at(2, false, 0)), drawStrand(0, 0).to(8).cross(3, 10).to(2));
  });

  test('domains in several groups do not move', () => {
    expect(moveBy(state, 0, 2, at(0, true, 0), at(2, false, 0))).toBe(state);
    expect(moveBy(state, 1, 0, at(0, true, 0), at(2, false, 0))).toBe(state);
  });

  test('domains can move to another group, at the same row there', () => {
    for (const [from, to] of [[0, 2], [1, 3], [0, 3]] as const) {
      const domain = move(state, [at(0, true, 0)], at(from, true, 0), at(to, true, 0)).design!.strands[0]!.substrands[0];
      expect(domain).toMatchObject({ helix: to - from, forward: true, start: 0, end: 8 });
    }
    expect(move(state, [at(0, true, 0)], at(1, true, 0), at(2, true, 0))).toBe(state); // above the first row of B
  });
});

test('rows follow the view order of the helices, not their idx', () => {
  const groups = new Map([[DEFAULT_GROUP_NAME, createGroup({ helicesViewOrder: [2, 0, 1] })]]);
  const draw = (helix: number): Drawing => drawStrand(helix, 0).to(8);
  const state = stateWith([draw(2)], { groups });
  expectStrands(state, move(state, [at(2, true, 0)], at(2, true, 0), at(0, true, 0)), draw(0));
  expectStrands(state, move(state, [at(2, true, 0)], at(0, true, 0), at(1, true, 0)), draw(0)); // one row down
  expectStrands(state, move(state, [at(2, true, 0)], at(2, true, 0), at(1, true, 0)), draw(1));
  expect(move(state, [at(2, true, 0)], at(0, true, 0), at(2, true, 0))).toBe(state); // above the first row
});

test('insertions and deletions move with the domain', () => {
  const draw = (helix: number, start: number): Drawing => drawStrand(helix, start).to(start + 8)
    .deletions(start + 2).insertions({ offset: start + 5, length: 2 }).sequence('ACGTACGTT');
  const state = stateWith([draw(0, 0)]);
  expectStrands(state, moveBy(state, 2, 11, at(0, true, 0)), draw(2, 11));
});

test('DNA, modifications, names, labels, colours and the other substrands stay', () => {
  const draw = (helix: number, start: number): Drawing => drawStrand(0, 4).extension(2).to(12)
    .domainName('a').domainLabel('first').domainColor('#ff0000').modificationInt(cy3, 4)
    .loopout(helix, 3, start + 8).to(start).domainName('b').domainLabel('second').domainColor('#00ff00').modificationInt(cy3, 15)
    .extension(3).sequence('CCAAAACCCCGGGTTTTGGGGTTT').name('strand').label('label').color('#0000ff')
    .vendorFields({ scale: '25nm', purification: 'STD', unknownFields: {} })
    .modification5p(biotin5p).modification3p(cy33p);
  const state = stateWith([draw(1, 8)]);
  expectStrands(state, moveBy(state, 1, -6, at(1, false, 8)), draw(2, 2));
});

test('a move to the same place, or of no domain, returns the same state', () => {
  const state = stateWith([drawStrand(0, 0).to(8)]);
  expect(move(state, [at(0, true, 3)], at(0, true, 3), at(0, true, 3))).toBe(state);
  expect(move(state, [at(0, true, 3)], at(1, true, 5), at(1, true, 5))).toBe(state);
  expect(moveBy(state, 1, 2, at(0, false, 3))).toBe(state);
  expect(moveBy(state, 1, 2, at(0, true, 8))).toBe(state);
});

test('a move can be undone and redone', () => {
  const state = stateWith([drawStrand(0, 0).to(8).cross(1).to(0)]);
  const moved = moveBy(state, 0, 4, at(0, true, 0));
  expect(moved.undoRedo.undo).toEqual([{ description: 'move domains', design: state.design }]);
  const undone = appReducer(moved, { type: 'undo', times: 1 });
  expect(undone.design).toBe(state.design);
  expect(appReducer(undone, { type: 'redo', times: 1 }).design).toBe(moved.design);
});

test('a domain does not move onto another domain of its own strand that does not move', () => {
  const hairpin = stateWith([drawStrand(0, 0).to(8).loopout(0, 3).to(0)]);
  expect(move(hairpin, [at(0, true, 0)], at(0, true, 0), at(0, false, 4))).toBe(hairpin);
  expectStrands(hairpin, move(hairpin, [at(0, true, 0)], at(0, true, 0), at(0, false, 8)),
    drawStrand(0, 16).to(8).loopout(0, 3, 8).to(0));
});
