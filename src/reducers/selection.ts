// Selecting strands, parts of strands, and helices.

import type { AppState } from '../state/appState.ts';
import type { Design, Modification, Strand } from '../state/design.ts';
import {
  findParts, isStrandSelectable, modeOf, partKey, partsOf, turnOnMode, type Part, type SelectMode,
} from '../state/parts.ts';
import { domainsOf, groupOfStrands, strandDnaSequence, strandsAt } from '../state/queries.ts';

/** Whether to select only these, or also keep what was selected, or to unselect those that were selected already. */
export type SelectHow = 'only' | 'add' | 'toggle';

/** What strands can have in common. */
export type StrandTrait =
  | 'name' | 'label' | 'color' | 'modification5p' | 'modification3p' | 'modificationsInt' | 'dnaSequence'
  | 'vendorFields' | 'circular' | 'helices';

function change<T>(old: ReadonlyMap<string, T>, items: ReadonlyMap<string, T>, how: SelectHow): ReadonlyMap<string, T> {
  const selected = new Map(how === 'only' ? [] : old);
  for (const [key, item] of items) {
    if (how === 'toggle' && old.has(key)) selected.delete(key);
    else selected.set(key, item);
  }
  const isSame = selected.size === old.size && [...selected.keys()].every((key) => old.has(key));
  return isSame ? old : selected;
}

/** Leaves out parts that the select modes do not allow, or that do not exist. Does nothing if none are left. */
export function select(state: AppState, parts: readonly Part[], how: SelectHow): AppState {
  const { design, selectModes } = state;
  if (!design) return state;
  const allowed = new Map<string, Part>();
  for (const [strand, found] of findParts(design, parts.filter(({ kind }) => selectModes.has(modeOf(kind))))) {
    if (!isStrandSelectable(design, selectModes, strand)) continue;
    for (const { part } of found) allowed.set(partKey(part), part);
  }
  if (allowed.size === 0) return state;
  return withSelection(state, change(state.selection, allowed, how));
}

/** Also selects everything that the select modes allow, in the whole design or only in one group. */
export function selectAll(state: AppState, group: string | undefined): AppState {
  const { design, selectModes } = state;
  if (!design) return state;
  const inGroup = group === undefined ? undefined : design.groups.get(group);
  const strands = design.strands.filter((strand) => isStrandSelectable(design, selectModes, strand) &&
    (group === undefined || (inGroup && groupOfStrands(design, [strand]) === inGroup)));
  const parts = strands.flatMap((strand) => [...selectModes].flatMap((mode) => partsOf(strand, mode)));
  return withSelection(state, change(state.selection, new Map(parts.map(({ part }) => [partKey(part), part])), 'add'));
}

export const selectStrands = (state: AppState, strands: readonly Strand[], how: SelectHow): AppState =>
  select(state, strands.flatMap((strand) => partsOf(strand, 'strand')).map(({ part }) => part), how);

/** Also selects the strands that, for each of the traits, have the same as at least one of the selected strands. */
export function selectSimilarStrands(state: AppState, traits: readonly StrandTrait[], excludeScaffolds: boolean): AppState {
  const { design } = state;
  if (!design) return state;
  const templates = [...strandsAt(design, [...state.selection.values()].filter(({ kind }) => kind === 'strand'))];
  if (templates.length === 0) return state;
  const wanted = traits.map((trait) => ({ trait, values: new Set(templates.flatMap((strand) => traitValues(strand, trait))) }));
  const similar = design.strands.filter((strand) => !(excludeScaffolds && strand.isScaffold) &&
    wanted.every(({ trait, values }) => traitValues(strand, trait).some((value) => values.has(value))));
  return selectStrands(state, similar, 'add');
}

/** Two strands have a trait in common if one of these is the same. */
function traitValues(strand: Strand, trait: StrandTrait): readonly unknown[] {
  const code = (modification: Modification | undefined): string | undefined => modification?.vendorCode;
  switch (trait) {
    case 'modification5p': return [code(strand.modification5p)];
    case 'modification3p': return [code(strand.modification3p)];
    case 'modificationsInt': return [...strand.modificationsInt.values()].map(code);
    case 'dnaSequence': return [strandDnaSequence(strand)];
    case 'vendorFields': {
      const fields = strand.vendorFields;
      return [fields && JSON.stringify([fields.scale, fields.purification, fields.plate, fields.well, fields.unknownFields])];
    }
    case 'helices': return domainsOf(strand).map((domain) => domain.helix);
    default: return [strand[trait]];
  }
}

/** Turns these select modes on, and unselects everything, because it may not be allowed anymore. */
export function addSelectModes(state: AppState, modes: readonly SelectMode[]): AppState {
  const selectModes = modes.reduce(turnOnMode, state.selectModes);
  const cleared = clearParts(state);
  const isSame = selectModes.size === state.selectModes.size && [...selectModes].every((mode) => state.selectModes.has(mode));
  return isSame ? cleared : { ...cleared, selectModes };
}

export function toggleSelectMode(state: AppState, mode: SelectMode): AppState {
  if (!state.selectModes.has(mode)) return addSelectModes(state, [mode]);
  return { ...clearParts(state), selectModes: new Set([...state.selectModes].filter((other) => other !== mode)) };
}

/** Leaves out helices that do not exist. */
export function selectHelices(state: AppState, helices: readonly number[], how: SelectHow): AppState {
  const existing = helices.filter((idx) => state.design?.helices.has(idx));
  const [old, items] = [state.selectedHelices, existing].map((idxs) => new Map([...idxs].map((idx) => [`${idx}`, idx])));
  const selected = change(old!, items!, how);
  return selected === old ? state : { ...state, selectedHelices: new Set(selected.values()) };
}

export function clearSelection(state: AppState): AppState {
  const cleared = clearParts(state);
  return state.selectedHelices.size === 0 ? cleared : { ...cleared, selectedHelices: new Set() };
}

export const clearParts = (state: AppState): AppState => withSelection(state, new Map());

const withSelection = (state: AppState, selection: ReadonlyMap<string, Part>): AppState =>
  selection === state.selection || (selection.size === 0 && state.selection.size === 0) ? state : { ...state, selection };

/**
 * The state with another design. This unselects all strands and their parts, because they may not exist anymore, but
 * keeps the helices that still exist selected.
 */
export function withDesign(state: AppState, design: Design): AppState {
  const helices = [...state.selectedHelices].filter((idx) => design.helices.has(idx));
  const selectedHelices = helices.length === state.selectedHelices.size ? state.selectedHelices : new Set(helices);
  return { ...clearParts(state), design, selectedHelices };
}
