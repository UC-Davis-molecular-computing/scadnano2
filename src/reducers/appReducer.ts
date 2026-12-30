import { describeAction, type Action, type EditAction } from '../actions.ts';
import { EMPTY_UNDO_REDO, INITIAL_STATE, type AppState, type UndoItem } from '../state/appState.ts';
import { STAPLE_COLORS, type Color, type Design } from '../state/design.ts';
import { addHelix, removeHelix } from './helices.ts';
import { moveStrands } from './moveStrands.ts';
import { paste } from './paste.ts';
import { deleteStrands, joinStrandsByCrossover, ligate, nick } from './strands.ts';

/** Returns the state after the action. If the action changes nothing, returns the same state. */
export function appReducer(state: AppState = INITIAL_STATE, action: Action): AppState {
  switch (action.type) {
    case 'loadDesign': return { ...state, design: action.design, undoRedo: EMPTY_UNDO_REDO };
    case 'clearUndo': return { ...state, undoRedo: EMPTY_UNDO_REDO };
    case 'undo': return undo(state, action.times);
    case 'redo': return redo(state, action.times);
    default: {
      const { design, undoRedo } = state;
      const edited = edit(state, action);
      if (!design || edited.design === design) return state;
      const item: UndoItem = { description: describeAction(action), design };
      return { ...edited, undoRedo: { undo: [...undoRedo.undo, item], redo: [] } };
    }
  }
}

/** Edits the design, without recording how to undo it. */
function edit(state: AppState, action: EditAction): AppState {
  if (action.type === 'batch') return action.actions.reduce(edit, state);
  if (!state.design) return state;
  let { nextStapleColor } = state;
  const takeStapleColor = (): Color => {
    const color = STAPLE_COLORS[nextStapleColor]!;
    nextStapleColor = (nextStapleColor + 1) % STAPLE_COLORS.length;
    return color;
  };
  if (action.type === 'pasteStrands') {
    const pasted = paste(state.design, state.lastPaste, action, takeStapleColor);
    return pasted ? { ...state, ...pasted, nextStapleColor } : state;
  }
  const design = editDesign(state.design, action, takeStapleColor);
  return design === state.design ? state : { ...state, design, nextStapleColor };
}

function editDesign(
  design: Design, action: Exclude<EditAction, { type: 'batch' | 'pasteStrands' }>, takeStapleColor: () => Color,
): Design {
  switch (action.type) {
    case 'nick': return nick(design, action, takeStapleColor);
    case 'ligate': return ligate(design, action.end);
    case 'joinStrandsByCrossover': return joinStrandsByCrossover(design, action.firstEnd, action.secondEnd);
    case 'addHelix': return addHelix(design, action);
    case 'removeHelix': return removeHelix(design, action.helix);
    case 'deleteStrands': return deleteStrands(design, action.strands);
    case 'moveStrands': return moveStrands(design, action);
  }
}

function undo(state: AppState, times: number): AppState {
  let { design, undoRedo: { undo, redo } } = state;
  for (let i = 0; i < times; i++) {
    const item = undo.at(-1);
    if (!item || !design) break;
    redo = [...redo, { description: item.description, design }];
    undo = undo.slice(0, -1);
    design = item.design;
  }
  return design === state.design ? state : { ...state, design, undoRedo: { undo, redo } };
}

function redo(state: AppState, times: number): AppState {
  let { design, undoRedo: { undo, redo } } = state;
  for (let i = 0; i < times; i++) {
    const item = redo.at(-1);
    if (!item || !design) break;
    undo = [...undo, { description: item.description, design }];
    redo = redo.slice(0, -1);
    design = item.design;
  }
  return design === state.design ? state : { ...state, design, undoRedo: { undo, redo } };
}
