import { expect, test } from 'vitest';
import { describeAction, type Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import { STAPLE_COLORS } from '../src/state/design.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

const state: AppState = {
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(2, 'square').map((h) => ({ ...h, maxOffset: 64 })), grid: 'square', strands: [drawStrand(0, 10).to(20).build()] }),
};
const add = (s: AppState, helix: number, forward: boolean, start: number, end: number): AppState =>
  appReducer(s, { type: 'addStrand', helix, forward, start, end });

test('adds a staple with one domain and the next staple color', () => {
  const one = add(state, 0, false, 12, 30);
  const two = add(one, 1, true, 0, 5);
  expect(two.design!.strands.slice(1).map((s) => [s.substrands, s.color, s.isScaffold])).toEqual([
    [[{ type: 'domain', helix: 0, forward: false, start: 12, end: 30, deletions: [], insertions: [], unknownFields: {} }], STAPLE_COLORS[0], false],
    [[{ type: 'domain', helix: 1, forward: true, start: 0, end: 5, deletions: [], insertions: [], unknownFields: {} }], STAPLE_COLORS[1], false],
  ]);
  expect(two.nextStapleColor).toBe(2);
  checkDesign(two.design!);
  expect(readDesign(writeDesign(two.design!))).toEqual(two.design);
});

test('touching a domain going the same way is fine; overlapping it, leaving the helix or no bases are refused', () => {
  expect(add(state, 0, true, 20, 25).design!.strands).toHaveLength(2);
  expect(add(state, 0, true, 0, 10).design!.strands).toHaveLength(2);
  const { maxOffset } = state.design!.helices.get(0)!;
  for (const [start, end] of [[19, 25], [0, 11], [12, 15], [0, 30], [-1, 5], [maxOffset - 2, maxOffset + 1], [5, 5], [6, 5]]) {
    expect(add(state, 0, true, start!, end!)).toBe(state);
  }
  expect(add(state, 7, true, 0, 5)).toBe(state);
});

test('the Edit menu, and undo', () => {
  const action: Action = { type: 'addStrand', helix: 0, forward: true, start: 0, end: 5 };
  expect(describeAction(action)).toBe('create strand');
  const added = appReducer(state, action);
  expect(added.undoRedo.undo).toEqual([{ description: 'create strand', design: state.design }]);
  expect(appReducer(added, { type: 'undo', times: 1 }).design).toBe(state.design);
});
