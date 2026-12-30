import { expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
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
