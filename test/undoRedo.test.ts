import { expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign } from '../src/state/createDesign.ts';

const design1 = createDesign({ grid: 'square' });
const design2 = createDesign({ grid: 'hex' });
const design3 = createDesign({ grid: 'honeycomb' });
const design4 = createDesign({ grid: 'none' });

const from1To2 = 'action from 1 to 2';
const from2To3 = 'action from 2 to 3';
const from3To4 = 'action from 3 to 4';

test('undoing twice goes back two designs, and lets both actions be redone', () => {
  const state = {
    ...INITIAL_STATE,
    design: design4,
    undoRedo: {
      undo: [
        { description: from1To2, design: design1 },
        { description: from2To3, design: design2 },
        { description: from3To4, design: design3 },
      ],
      redo: [],
    },
  };
  const { design, undoRedo } = appReducer(state, { type: 'undo', times: 2 });
  expect(design).toEqual(design2);
  expect(undoRedo.undo).toEqual([{ description: from1To2, design: design1 }]);
  expect(undoRedo.redo).toEqual([
    { description: from3To4, design: design4 },
    { description: from2To3, design: design3 },
  ]);
});

test('redoing twice goes forward two designs, and lets both actions be undone', () => {
  const state = {
    ...INITIAL_STATE,
    design: design2,
    undoRedo: {
      undo: [{ description: from1To2, design: design1 }],
      redo: [
        { description: from3To4, design: design4 },
        { description: from2To3, design: design3 },
      ],
    },
  };
  const { design, undoRedo } = appReducer(state, { type: 'redo', times: 2 });
  expect(design).toEqual(design4);
  expect(undoRedo.redo).toEqual([]);
  expect(undoRedo.undo).toEqual([
    { description: from1To2, design: design1 },
    { description: from2To3, design: design2 },
    { description: from3To4, design: design3 },
  ]);
});

test('undoing and redoing new helix indices keeps the same helices selected', () => {
  const design = createDesign({
    grid: 'square', helices: [0, 1, 2].map((v) => ({ idx: v, maxOffset: 40, gridPosition: { h: 0, v } })),
  });
  const chosen = ({ design: d, selectedHelices }: AppState) => [...selectedHelices].map((idx) => d!.helices.get(idx)!.gridPosition!.v);
  let state: AppState = { ...INITIAL_STATE, design, selectedHelices: new Set([0]) };
  state = appReducer(state, { type: 'changeHelixIdxs', replacements: [[0, 1], [1, 0]] });
  state = appReducer(state, { type: 'changeHelixIdxs', replacements: [[1, 2], [2, 1]] });
  expect([...state.selectedHelices]).toEqual([2]);
  state = appReducer(state, { type: 'undo', times: 2 });
  expect([...state.selectedHelices]).toEqual([0]);
  expect(chosen(state)).toEqual([0]);
  state = appReducer(state, { type: 'redo', times: 2 });
  expect([...state.selectedHelices]).toEqual([2]);
  expect(chosen(state)).toEqual([0]);
});
