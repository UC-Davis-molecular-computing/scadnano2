import { describeAction, type Action, type EditAction } from '../actions.ts';
import { EMPTY_UNDO_REDO, INITIAL_STATE, type AppState, type UndoItem } from '../state/appState.ts';
import { toggleEditMode } from '../state/editModes.ts';
import { STAPLE_COLORS, type Color, type Design } from '../state/design.ts';
import { autobreak } from './autobreak.ts';
import { autostaple } from './autostaple.ts';
import { deleteParts } from './deleteSelected.ts';
import {
  addGroup, addHelix, changeGroup, changeHelixIdxs, fitHelicesToDomains, moveHelicesToGroup, removeGroup, removeHelices, setGeometry, setGrid,
  setHelixOffsets, setHelixPosition, setHelixRoll, setMajorTicks,
} from './helices.ts';
import { reflectStrands } from './reflect.ts';
import { setHelixCoordinates } from './helixCoordinates.ts';
import { relaxRolls, rollTowards } from './rolls.ts';
import { inlineInsertionsDeletions } from './inlineInsertionsDeletions.ts';
import { addInsertionOrDeletion, removeInsertionOrDeletion, setInsertionLengths } from './insertionsDeletions.ts';
import { addExtension, changeExtensions, setLoopoutLengths } from './loopoutsExtensions.ts';
import {
  assignDna, assignDnaComplementsFromBoundStrands, assignDomainNameComplementsFromBoundDomains,
  assignDomainNameComplementsFromBoundStrands, removeAllDna, removeDna,
} from './dna.ts';
import { removeModifications, setModifications } from './modifications.ts';
import { convertExtensionsToDomains } from './convertExtensions.ts';
import { removeVendorFields, setScaffold, setStrandFields, setSubstrandFields, setVendorFields } from './strandFields.ts';
import { moveDomains, moveEnds } from './moveDomainsEnds.ts';
import { moveStrands } from './moveStrands.ts';
import { paste } from './paste.ts';
import {
  addSelectModes, clearParts, clearSelection, select, selectAll, selectHelices, selectSimilarStrands, selectStrands, toggleSelectMode,
  withDesign,
} from './selection.ts';
import { addStrand, deleteStrands, joinEndsByCrossovers, joinStrandsByCrossover, ligate, moveLinker, nick } from './strands.ts';

/** Returns the state after the action. If the action changes nothing, returns the same state. */
export function appReducer(state: AppState = INITIAL_STATE, action: Action): AppState {
  switch (action.type) {
    case 'loadDesign': return { ...withDesign(state, action.design), undoRedo: EMPTY_UNDO_REDO };
    case 'setModes': return { ...clearParts(state), editModes: new Set(action.editModes), selectModes: new Set(action.selectModes) };
    case 'clearUndo': return { ...state, undoRedo: EMPTY_UNDO_REDO };
    case 'undo': return undo(state, action.times);
    case 'redo': return redo(state, action.times);
    case 'select': return select(state, action.parts, action.how);
    case 'selectAll': return selectAll(state, action.group);
    case 'selectSimilarStrands': return selectSimilarStrands(state, action.traits, action.excludeScaffolds);
    case 'selectHelices': return selectHelices(state, action.helices, action.how);
    case 'clearSelection': return action.partsOnly ? clearParts(state) : clearSelection(state);
    case 'toggleSelectMode': return toggleSelectMode(state, action.mode);
    case 'addSelectModes': return addSelectModes(state, action.modes);
    case 'toggleEditMode': return { ...state, editModes: toggleEditMode(state.editModes, action.mode) };
    default: {
      const { design, undoRedo } = state;
      const edited = edit(state, action);
      if (!design || edited.design === design) return state;
      const item: UndoItem = {
        description: describeAction(action), design, ...(action.type === 'changeHelixIdxs' && { helixIdxs: action.replacements }),
      };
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
    if (!pasted) return state;
    return selectNewStrands(state, { ...withDesign(state, pasted.design), lastPaste: pasted.lastPaste, nextStapleColor });
  }
  const design = editDesign(state, state.design, action, takeStapleColor);
  if (design === state.design) return state;
  // the selected helices keep being selected under their new idxs
  const renumbered = action.type === 'changeHelixIdxs' ? withSelectedRenumbered(state, action.replacements) : state;
  const edited = { ...withDesign(renumbered, design), nextStapleColor };
  // One moved strand is not selected. Otherwise, dragging one strand after another would select more and more of them.
  return action.type === 'moveStrands' && action.strands.length > 1 ? selectNewStrands(state, edited) : edited;
}

/** Selects the strands that were moved or added. */
function selectNewStrands(before: AppState, after: AppState): AppState {
  const old = new Set(before.design!.strands);
  return selectStrands(after, after.design!.strands.filter((strand) => !old.has(strand)), 'only');
}

function editDesign(
  state: AppState, design: Design, action: Exclude<EditAction, { type: 'batch' | 'pasteStrands' }>, takeStapleColor: () => Color,
): Design {
  switch (action.type) {
    case 'nick': return nick(design, action, takeStapleColor);
    case 'ligate': return ligate(design, action.end);
    case 'joinStrandsByCrossover': return joinStrandsByCrossover(design, action.firstEnd, action.secondEnd);
    case 'joinEndsByCrossovers': return joinEndsByCrossovers(design, action.ends);
    case 'reflectStrands': return reflectStrands(design, action.strands, action.horizontal, action.reversePolarity);
    case 'moveLinker': return moveLinker(design, action.fixedEnd, action.to);
    case 'addStrand': return addStrand(design, action, takeStapleColor);
    case 'setHelixOffsets': return setHelixOffsets(design, action.helices, action);
    case 'fitHelicesToDomains': return fitHelicesToDomains(design, action.helices, action.side, action.sameMax);
    case 'setMajorTicks': return setMajorTicks(design, action.helices, action.change);
    case 'setHelixRoll': return setHelixRoll(design, action.helix, action.roll);
    case 'relaxRolls': return relaxRolls(design, action.helices);
    case 'setHelixCoordinates': return setHelixCoordinates(design, action);
    case 'unstrainCrossover':
      return action.rolls.reduce((d, { helix, other, forward, anchor }) => rollTowards(d, helix, other, forward, anchor), design);
    case 'changeHelixIdxs': return changeHelixIdxs(design, new Map(action.replacements));
    case 'setHelixPosition': return setHelixPosition(design, action.helix, action);
    case 'addGroup': return addGroup(design, action.name, action.fields);
    case 'removeGroup': return removeGroup(design, action.name);
    case 'changeGroup': return changeGroup(design, action.name, action.fields);
    case 'setGrid': return setGrid(design, action.group, action.grid);
    case 'moveHelicesToGroup': return moveHelicesToGroup(design, action.helices, action.group);
    case 'setGeometry': return setGeometry(design, action.geometry);
    case 'addHelix': return addHelix(design, action);
    case 'removeHelix': return removeHelices(design, [action.helix]);
    case 'deleteSelectedHelices': return removeHelices(design, state.selectedHelices);
    case 'deleteSelected': return deleteParts(design, state.selection.values());
    case 'deleteStrands': return deleteStrands(design, action.strands);
    case 'moveStrands': return moveStrands(design, action);
    case 'moveDomains': return moveDomains(design, action.domains, action.from, action.to);
    case 'moveEnds': return moveEnds(design, action.ends, action.delta);
    case 'addInsertion': return addInsertionOrDeletion(design, 'insertion', action, action.allHelices);
    case 'addDeletion': return addInsertionOrDeletion(design, 'deletion', action, action.allHelices);
    case 'removeInsertion': return removeInsertionOrDeletion(design, 'insertion', action);
    case 'removeDeletion': return removeInsertionOrDeletion(design, 'deletion', action);
    case 'setInsertionLengths': return setInsertionLengths(design, action.insertions, action.length, action.alsoOpposite);
    case 'inlineInsertionsDeletions': return inlineInsertionsDeletions(design);
    case 'setLoopoutLengths': return setLoopoutLengths(design, action.loopouts, action.length);
    case 'addExtension': return addExtension(design, action.end, action.numBases);
    case 'changeExtensions': return changeExtensions(design, action.extensions, action.fields);
    case 'assignDna': return assignDna(design, action);
    case 'convertExtensionsToDomains': return convertExtensionsToDomains(design, action.extensions);
    case 'setStrandFields': return setStrandFields(design, action.strands, action.fields);
    case 'setSubstrandFields': return setSubstrandFields(design, action.substrands, action.fields);
    case 'setScaffold': return setScaffold(design, action.strands, action.isScaffold, takeStapleColor);
    case 'replaceDesign': return action.design;
    case 'setVendorFields': return setVendorFields(design, action.strands, action.change);
    case 'removeVendorFields': return removeVendorFields(design, action.strands);
    case 'addModifications': case 'editModifications': return setModifications(design, action.targets, action.modification);
    case 'removeModifications': return removeModifications(design, action.targets, action.location);
    case 'assignDnaComplementsFromBoundStrands': return assignDnaComplementsFromBoundStrands(design, action.strands);
    case 'removeDna': return removeDna(design, action.strands, action.alsoBound);
    case 'removeAllDna': return removeAllDna(design);
    case 'autostaple': return autostaple(design, takeStapleColor);
    case 'autobreak': return autobreak(design, action.strands, action, takeStapleColor);
    case 'assignDomainNameComplementsFromBoundStrands': return assignDomainNameComplementsFromBoundStrands(design, action.strands);
    case 'assignDomainNameComplementsFromBoundDomains': return assignDomainNameComplementsFromBoundDomains(design, action.domains);
  }
}

const withSelectedRenumbered = (state: AppState, idxs: readonly (readonly [number, number])[]): AppState =>
  ({ ...state, selectedHelices: new Set([...state.selectedHelices].map((idx) => new Map(idxs).get(idx) ?? idx)) });

function undo(state: AppState, times: number): AppState {
  for (let i = 0; i < times; i++) {
    const { design, undoRedo: { undo, redo } } = state, item = undo.at(-1);
    if (!item || !design) break;
    const back = item.helixIdxs ? withSelectedRenumbered(state, item.helixIdxs.map(([old, now]) => [now, old] as const)) : state;
    state = { ...withDesign(back, item.design), undoRedo: { undo: undo.slice(0, -1), redo: [...redo, { ...item, design }] } };
  }
  return state;
}

function redo(state: AppState, times: number): AppState {
  for (let i = 0; i < times; i++) {
    const { design, undoRedo: { undo, redo } } = state, item = redo.at(-1);
    if (!item || !design) break;
    const forth = item.helixIdxs ? withSelectedRenumbered(state, item.helixIdxs) : state;
    state = { ...withDesign(forth, item.design), undoRedo: { undo: [...undo, { ...item, design }], redo: redo.slice(0, -1) } };
  }
  return state;
}
