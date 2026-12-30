import type { Design } from './design.ts';

export interface AppState {
  /** Null until a design is loaded. */
  readonly design: Design | null;
  readonly undoRedo: UndoRedo;
  /** Which of STAPLE_COLORS the next new staple gets. */
  readonly nextStapleColor: number;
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
}

export const EMPTY_UNDO_REDO: UndoRedo = { undo: [], redo: [] };

export const INITIAL_STATE: AppState = { design: null, undoRedo: EMPTY_UNDO_REDO, nextStapleColor: 0 };
