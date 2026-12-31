import type { Design } from './design.ts';
import { DEFAULT_EDIT_MODES, type EditMode } from './editModes.ts';
import { DEFAULT_SELECT_MODES, type Part, type SelectMode } from './parts.ts';
import type { Address, AddressStep } from './queries.ts';

export interface AppState {
  /** Null until a design is loaded. */
  readonly design: Design | null;
  readonly undoRedo: UndoRedo;
  /** Which of STAPLE_COLORS the next new staple gets. */
  readonly nextStapleColor: number;
  /** Null if nothing was pasted yet. */
  readonly lastPaste: LastPaste | null;
  readonly editModes: ReadonlySet<EditMode>;
  readonly selectModes: ReadonlySet<SelectMode>;
  /** The selected strands and parts of strands. Keys are from `partKey`. */
  readonly selection: ReadonlyMap<string, Part>;
  readonly selectedHelices: ReadonlySet<number>;
}

export interface LastPaste {
  /** The clipboard at that time. If it has changed, the rest does not matter anymore. */
  readonly text: string;
  readonly to: Address;
  /** How far the next copy goes from this one. Undefined if there was no place for it. */
  readonly step: AddressStep | undefined;
  /** Whether the y-axis was inverted, which changes what `to` is for. */
  readonly bottomUp: boolean;
}

export interface UndoRedo {
  /** The most recent edit is last. */
  readonly undo: readonly UndoItem[];
  readonly redo: readonly UndoItem[];
}

export interface UndoItem {
  /** The edit, as shown in the Edit menu. */
  readonly description: string;
  /** The design to go back to. */
  readonly design: Design;
  /** The old and new indices of helices, if the edit changed them, so that the same helices stay selected. */
  readonly helixIdxs?: readonly (readonly [number, number])[];
}

export const EMPTY_UNDO_REDO: UndoRedo = { undo: [], redo: [] };

export const INITIAL_STATE: AppState = {
  design: null, undoRedo: EMPTY_UNDO_REDO, nextStapleColor: 0, lastPaste: null,
  editModes: DEFAULT_EDIT_MODES, selectModes: DEFAULT_SELECT_MODES, selection: new Map(), selectedHelices: new Set(),
};
