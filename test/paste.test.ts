// Copying and pasting strands.

import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { writeCopiedStrands } from '../src/state/copiedStrands.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { Design, Strand } from '../src/state/design.ts';
import { firstDomain, type Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

/** Square lattice helices 0, 1, 2, … that all have the same length. */
const designWith = (helixCount: number, maxOffset: number, ...strands: Strand[]): Design => createDesign({
  helices: createHelices(helixCount, 'square').map((helix) => ({ ...helix, maxOffset })), grid: 'square', strands,
});

const stateWith = (design: Design): AppState => ({ ...INITIAL_STATE, design });
const load = (state: AppState, design: Design): AppState => appReducer(state, { type: 'loadDesign', design });
const copy = (design: Design, ...strands: Strand[]): string => writeCopiedStrands(design, strands)!;
const forward = (helix: number, offset: number): Address => ({ helix, offset, forward: true });

/** Without `to`, this is what Dart calls autopaste. */
const paste = (state: AppState, text: string, to?: Address, keepColor = true): AppState =>
  appReducer(state, { type: 'pasteStrands', text, ...(to && { to }), keepColor, extendHelices: false });

/** Pastes once for each strand, which should be the only one added. After that, there should be no place left. */
function expectPastesUntilFull(state: AppState, text: string, ...expected: Strand[]): void {
  for (const strand of expected) {
    const before = state.design!.strands;
    state = paste(state, text);
    expect(state.design!.strands).toEqual([...before, strand]);
  }
  expect(paste(state, text)).toBe(state);
}

describe('pasting into another design', () => {
  const first = drawStrand(0, 0).to(10).build();
  const second = drawStrand(0, 20).to(30).cross(1).to(25).build();
  const original = designWith(2, 40, first, second);

  /** From top to bottom, the helices are 5, 3 and 7. */
  const reordered = (maxOffset: number, ...strands: Strand[]): Design => createDesign({
    helices: [[3, 1], [5, 0], [7, 2]].map(([idx, v]) => ({ idx: idx!, gridPosition: { h: 0, v: v! }, maxOffset })),
    groups: new Map([['default_group', createGroup({ grid: 'square', helicesViewOrder: [5, 3, 7] })]]),
    strands,
  });

  test('at a chosen place', () => {
    const state = paste(load(stateWith(original), designWith(2, 40)), copy(original, first), forward(1, 10));
    expect(state.design!.strands).toEqual([drawStrand(1, 10).to(20).build()]);
    expect(state.lastPaste).toMatchObject({
      to: forward(1, 10), step: { rowsDown: 1, offsetsRight: 10, flip: false },
    });
  });

  test('follows the order in which its helices are shown', () => {
    const state = paste(load(stateWith(original), reordered(40)), copy(original, first, second), forward(3, 10));
    expect(state.design!.strands).toEqual([
      drawStrand(3, 10).to(20).build(),
      drawStrand(3, 30).to(40).cross(7).to(35).build(),
    ]);
    expect(state.lastPaste!.to).toEqual(forward(3, 10));
    expect(state.lastPaste!.step).toBeUndefined();
  });

  test.for([
    { problem: 'a helix is too short', design: reordered(30), copied: [first, second] },
    { problem: 'a strand is in the way', design: reordered(40, drawStrand(3, 12).to(16).build()), copied: [first] },
  ])('does nothing if $problem', ({ design, copied }) => {
    const state = load(stateWith(original), design);
    expect(paste(state, copy(original, ...copied), forward(3, 10))).toBe(state);
  });

  test('without choosing a place, starts where the strand was copied from', () => {
    expectPastesUntilFull(load(stateWith(original), designWith(2, 50)), copy(original, first),
      drawStrand(0, 0).to(10).build(), drawStrand(1, 0).to(10).build());
  });
});

test('pasting into another group follows the order of its helices', () => {
  const strand = drawStrand(0, 0).to(10).cross(1).to(0).build();
  const design = createDesign({
    helices: createHelices(8, 'square').map((helix) =>
      ({ ...helix, maxOffset: 40, group: helix.idx < 4 ? 'group1' : 'group2' })),
    groups: new Map([
      ['group1', createGroup({ grid: 'square', helicesViewOrder: [0, 1, 2, 3] })],
      ['group2', createGroup({ grid: 'square', helicesViewOrder: [5, 4, 7, 6] })],
    ]),
    strands: [strand],
  });
  const state = paste(stateWith(design), copy(design, strand), forward(4, 10));
  expect(state.design!.strands).toEqual([strand, drawStrand(4, 10).to(20).cross(7).to(10).build()]);
  expect(state.lastPaste!.to).toEqual(forward(4, 10));
});

describe('pasting several times', () => {
  const strand = drawStrand(0, 0).to(10).build();
  const design = designWith(4, 40, strand);
  const text = copy(design, strand);

  test('repeats the step to the chosen place, until the edge', () => {
    const state = paste(stateWith(design), text, forward(1, 10));
    expect(state.design!.strands).toEqual([strand, drawStrand(1, 10).to(20).build()]);
    expectPastesUntilFull(state, text, drawStrand(2, 20).to(30).build(), drawStrand(3, 30).to(40).build());
  });

  // Dart has this test twice.
  test('goes down if no place was chosen', () => {
    expectPastesUntilFull(stateWith(design), text,
      drawStrand(1, 0).to(10).build(), drawStrand(2, 0).to(10).build(), drawStrand(3, 0).to(10).build());
  });

  test('goes right if there is no place below', () => {
    const full = designWith(4, 40, strand, ...[1, 2, 3].map((helix) => drawStrand(helix, 0).to(10).build()));
    expectPastesUntilFull(stateWith(full), text,
      drawStrand(0, 10).to(20).build(), drawStrand(0, 20).to(30).build(), drawStrand(0, 30).to(40).build());
  });

  test('gives each copy another color if colors are not kept', () => {
    const state = paste(paste(stateWith(design), text, undefined, false), text, undefined, false);
    const colors = state.design!.strands.map(({ color }) => color);
    expect(colors).toHaveLength(3);
    expect(new Set(colors).size).toBe(3);
  });

  test('works after undoing a paste and pasting there again', () => {
    const pasted = paste(stateWith(design), text, forward(1, 10));
    const undone = appReducer(pasted, { type: 'undo', times: 1 });
    expect(undone.design).toEqual(design);
    const again = paste(undone, text, forward(1, 10));
    expect(again.design).toEqual(pasted.design);
    expect(paste(again, text).design!.strands).toEqual([...again.design!.strands, drawStrand(2, 20).to(30).build()]);
  });
});

// From issue #114. The Dart test is skipped, with a note that the test itself needs fixing.
test('copies a strand to the left on the same helix', () => {
  const strands = [
    drawStrand(0, 0).to(16).build(),
    drawStrand(0, 32).to(16).cross(1).to(32).build(),
    drawStrand(1, 32).to(16).build(),
  ];
  const design = designWith(2, 32, ...strands);
  const state = paste(stateWith(design), copy(design, strands[2]!), { helix: 1, offset: 0, forward: false });
  expect(state.design).toEqual(designWith(2, 32, ...strands, drawStrand(1, 16).to(0).build()));
});

describe('unusual cases', () => {
  const strandOn = (helix: number) => drawStrand(helix, 0).to(8).build();
  const full = (strands: readonly Strand[]): Design => createDesign({
    helices: createHelices(4, 'square').map((helix) => ({ ...helix, maxOffset: 8, group: helix.idx < 2 ? 'a' : 'b' })),
    groups: new Map([['a', createGroup({ grid: 'square', helicesViewOrder: [0, 1] })], ['b', createGroup({ grid: 'square', helicesViewOrder: [2, 3] })]]),
    strands,
  });
  const pasteText = (state: AppState, text: string, to?: Address): AppState =>
    appReducer(state, { type: 'pasteStrands', text, keepColor: true, extendHelices: false, ...(to && { to }) });
  const remove = (state: AppState, helix: number): AppState =>
    appReducer(state, { type: 'deleteStrands', strands: [{ helix, offset: 0, forward: true }] });
  const helicesOf = (state: AppState): number[] => state.design!.strands.map((strand) => firstDomain(strand).helix);

  test('a place that becomes free after the first paste is found', () => {
    const design = full([strandOn(0), strandOn(1)]);
    const text = writeCopiedStrands(design, design.strands.slice(0, 1))!;
    const pastedBack = pasteText(remove({ ...INITIAL_STATE, design }, 0), text);
    expect(helicesOf(pasteText(remove(pastedBack, 1), text))).toEqual([0, 1]);
    const pastedInB = pasteText({ ...INITIAL_STATE, design }, text, { helix: 3, offset: 0, forward: true });
    expect(helicesOf(pasteText(remove(pastedInB, 1), text))).toEqual([0, 3, 1]);
  });

  test('two modifications can have the same vendor code at different ends', () => {
    const common = { displayText: 'X', vendorCode: '/X/', connectorLength: 4, unknownFields: {} };
    const strand = drawStrand(0, 0).to(8)
      .modification5p({ ...common, location: "5'" }).modification3p({ ...common, location: "3'" }).build();
    const design = full([strand]);
    const pasted = pasteText({ ...INITIAL_STATE, design }, writeCopiedStrands(design, design.strands)!).design!.strands[1]!;
    expect([pasted.modification5p?.location, pasted.modification3p?.location]).toEqual(["5'", "3'"]);
  });

  test('text with overlapping strands is refused', () => {
    const design = full([]);
    const text = JSON.stringify({
      strands: [[0, 6], [4, 8]].map(([start, end]) => ({ domains: [{ helix: 0, forward: true, start, end }] })),
      helices_view_order: [0, 1], modifications_in_design: [{}],
    });
    const state = { ...INITIAL_STATE, design };
    expect(pasteText(state, text)).toBe(state);
  });
});
