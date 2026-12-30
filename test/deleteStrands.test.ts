import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { removeSubstrands } from '../src/reducers/removeSubstrands.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design, Modification3Prime, Modification5Prime, ModificationInternal } from '../src/state/design.ts';
import type { Address } from '../src/state/queries.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const designOf = (numHelices: number, ...drawings: Drawing[]): Design =>
  createDesign({ helices: createHelices(numHelices, 'square'), grid: 'square', strands: drawings.map((drawing) => drawing.build()) });

const deleteStrands = (state: AppState, ...strands: Address[]): AppState =>
  appReducer(state, { type: 'deleteStrands', strands });

describe('three strands on two helices', () => {
  const design = designOf(2,
    drawStrand(0, 0).to(16), drawStrand(0, 16).to(0).cross(1).to(16), drawStrand(1, 16).to(0));
  const state = { ...INITIAL_STATE, design };

  test.for<[string, Address[]]>([
    ['one base of each', [{ helix: 0, offset: 5, forward: true }, { helix: 1, offset: 5, forward: true }]],
    ['several ends, two of them of the same strand', [
      { helix: 0, offset: 15, forward: true }, { helix: 0, offset: 15, forward: false }, { helix: 1, offset: 15, forward: true },
    ]],
  ])('two are deleted, given %s', ([, addresses]) => {
    const deleted = deleteStrands(state, ...addresses);
    expect(deleted.design).toEqual({ ...design, strands: [design.strands[2]] });
    expect(appReducer(deleted, { type: 'undo', times: 1 }).design).toBe(design);
  });

  test('nothing happens where there is no strand', () => {
    expect(deleteStrands(state, { helix: 0, offset: 16, forward: true })).toBe(state);
  });
});

test('deleting the only strand also removes its modifications from the file, and keeps the helices', () => {
  const common = { connectorLength: 4, unknownFields: {} };
  const biotin: Modification5Prime = { ...common, location: "5'", displayText: 'B', vendorCode: '/5Biosg/' };
  const cy33p: Modification3Prime = { ...common, location: "3'", displayText: 'Cy3', vendorCode: '/3Cy3Sp/' };
  const cy3: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/' };
  const design = designOf(8, drawStrand(0, 0).to(16).deletions(11, 12)
    .cross(1).to(0).deletions(12).insertions({ offset: 4, length: 1 })
    .cross(2).to(16).cross(3).to(0).cross(4).to(16).cross(5).to(0).cross(6).to(16).cross(7).to(0)
    .sequence('T'.repeat(126)).modification5p(biotin).modification3p(cy33p).modificationInt(cy3, 5).modificationInt(cy3, 117));
  expect(writeDesign(design)).toContain('Cy3');

  const after = deleteStrands({ ...INITIAL_STATE, design }, { helix: 6, offset: 3, forward: true }).design!;
  expect(after).toEqual({ ...design, strands: [] });
  expect([...after.helices.values()].map((helix) => helix.maxOffset)).toEqual(Array(8).fill(16));
  expect(writeDesign(after)).not.toMatch(/modification|Cy3/);
});

describe('removing a domain makes a circular strand linear', () => {
  const { strands } = designOf(3,
    drawStrand(0, 20).to(30),
    drawStrand(0, 30).to(40).loopout(1, 5).to(30).cross(2).to(40).circular(),
    drawStrand(0, 40).to(50).cross(1).to(40).circular());

  test.for<{ name: string; strandIdx: number; removed: number; expected: Drawing }>([
    { name: 'first of 2 domains', strandIdx: 2, removed: 0, expected: drawStrand(1, 50).to(40) },
    { name: 'last of 2 domains', strandIdx: 2, removed: 1, expected: drawStrand(0, 40).to(50) },
    { name: 'domain before a loopout', strandIdx: 1, removed: 0, expected: drawStrand(1, 40).to(30).cross(2).to(40) },
    { name: 'domain after a loopout', strandIdx: 1, removed: 2, expected: drawStrand(2, 30).to(40).cross(0, 30).to(40) },
    { name: 'domain not next to a loopout', strandIdx: 1, removed: 3, expected: drawStrand(0, 30).to(40).loopout(1, 5).to(30) },
  ])('$name', ({ strandIdx, removed, expected }) => {
    const after = removeSubstrands(strands, new Map([[strands[strandIdx]!, { substrands: new Set([removed]) }]]));
    expect(after).toEqual(strands.with(strandIdx, expected.build()));
  });
});
