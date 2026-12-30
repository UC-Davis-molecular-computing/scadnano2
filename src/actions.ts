// Everything the user can do, as plain objects. An action says what to do; the reducers do it.

import type { Design, GridPosition, Position3D } from './state/design.ts';
import type { Part, SelectMode } from './state/parts.ts';
import type { Address, DomainEnd } from './state/queries.ts';
import type { SelectHow, StrandTrait } from './reducers/selection.ts';

/** An action that edits the design, and that can be undone. */
export type EditAction =
  /** Cuts a domain between `offset - 1` and `offset`. */
  | { readonly type: 'nick'; readonly helix: number; readonly forward: boolean; readonly offset: number }
  /** Joins the strand with this end to the strand that ends right next to it on the same helix. */
  | { readonly type: 'ligate'; readonly end: DomainEnd }
  /**
   * Joins the ends of two strands, or of one. The new strand gets the color of the scaffold if exactly one of them is
   * a scaffold, otherwise that of the strand with `firstEnd`.
   */
  | { readonly type: 'joinStrandsByCrossover'; readonly firstEnd: DomainEnd; readonly secondEnd: DomainEnd }
  /** `gridPosition` if the group has a grid, otherwise `position`. */
  | { readonly type: 'addHelix'; readonly group: string; readonly gridPosition: GridPosition }
  | { readonly type: 'addHelix'; readonly group: string; readonly position: Position3D }
  /** Also deletes the domains on the helix. */
  | { readonly type: 'removeHelix'; readonly helix: number }
  | { readonly type: 'deleteSelectedHelices' }
  /** Deletes the selected strands and parts of strands. */
  | { readonly type: 'deleteSelected' }
  /** `strands` has the address of any one base of each strand. */
  | { readonly type: 'deleteStrands'; readonly strands: readonly Address[] }
  /**
   * Moves strands as far as `to` is from `from`. If these have different directions, all domains change direction.
   * `extendHelices` makes helices longer where needed.
   */
  | {
    readonly type: 'moveStrands'; readonly strands: readonly Address[];
    readonly from: Address; readonly to: Address; readonly extendHelices: boolean;
  }
  /**
   * Adds the strands in `text`, which is from `writeCopiedStrands`. Without `to`, they go where they were copied from if
   * that place is free. Otherwise the first copy goes to the first free place below, or else to the right. Each later
   * copy goes as far from the one before, or again as far if that place is not free.
   */
  | {
    readonly type: 'pasteStrands'; readonly text: string; readonly to?: Address;
    readonly keepColor: boolean; readonly extendHelices: boolean;
  }
  /** Several edits that are undone together. */
  | { readonly type: 'batch'; readonly description: string; readonly actions: readonly EditAction[] };

export type Action =
  | EditAction
  /** Shows another design, for example one from a file, and forgets the edits made to the previous one. */
  | { readonly type: 'loadDesign'; readonly design: Design }
  | { readonly type: 'undo'; readonly times: number }
  | { readonly type: 'redo'; readonly times: number }
  | { readonly type: 'clearUndo' }
  /** Selects strands or parts of strands, but only those that the select modes allow. */
  | { readonly type: 'select'; readonly parts: readonly Part[]; readonly how: SelectHow }
  /** Also selects everything that the select modes allow, in the whole design or only in `group`. */
  | { readonly type: 'selectAll'; readonly group?: string }
  /** Also selects the strands that, for each of the traits, have the same as at least one of the selected strands. */
  | { readonly type: 'selectSimilarStrands'; readonly traits: readonly StrandTrait[]; readonly excludeScaffolds: boolean }
  | { readonly type: 'selectHelices'; readonly helices: readonly number[]; readonly how: SelectHow }
  /** Unselects everything, also helices. */
  | { readonly type: 'clearSelection' }
  /** Changing the select modes unselects all strands and their parts. */
  | { readonly type: 'toggleSelectMode'; readonly mode: SelectMode }
  | { readonly type: 'addSelectModes'; readonly modes: readonly SelectMode[] };

/** What the Edit menu calls an action. */
export function describeAction(action: EditAction): string {
  switch (action.type) {
    case 'nick': return 'nick';
    case 'ligate': return 'ligate';
    case 'joinStrandsByCrossover': return 'add crossover';
    case 'addHelix': return 'create helix';
    case 'removeHelix': return 'delete helix';
    case 'deleteSelectedHelices': return 'delete selected helices';
    case 'deleteSelected': return 'delete selected items';
    case 'deleteStrands': return 'delete strands';
    case 'moveStrands': return 'move strands';
    case 'pasteStrands': return 'paste strands';
    case 'batch': return action.description;
  }
}
