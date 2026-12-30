// Edit modes say what clicks and drags in the views do. Some can be on together; see EXCLUDED.

export type EditMode = 'select' | 'ropeSelect' | 'pencil' | 'nick' | 'ligate' | 'insertion' | 'deletion' | 'moveGroup';

export const EDIT_MODES: readonly EditMode[] = ['select', 'ropeSelect', 'pencil', 'nick', 'ligate', 'insertion', 'deletion', 'moveGroup'];

const ALONE: readonly EditMode[] = ['select', 'ropeSelect', 'ligate', 'moveGroup'];

/** The modes that turning on a mode turns off, as in the Dart version: only pencil goes with nick, insertion or deletion. */
const EXCLUDED: Readonly<Record<EditMode, readonly EditMode[]>> = {
  select: EDIT_MODES, ropeSelect: EDIT_MODES, ligate: EDIT_MODES, moveGroup: EDIT_MODES,
  pencil: ALONE,
  nick: [...ALONE, 'insertion', 'deletion'],
  insertion: [...ALONE, 'nick', 'deletion'],
  deletion: [...ALONE, 'nick', 'insertion'],
};

export const DEFAULT_EDIT_MODES: ReadonlySet<EditMode> = new Set(['select']);

/** Turns the mode off if it is on, which can leave none on. Else turns it on, and turns off those it doesn't go with. */
export function toggleEditMode(modes: ReadonlySet<EditMode>, mode: EditMode): ReadonlySet<EditMode> {
  if (modes.has(mode)) return new Set([...modes].filter((m) => m !== mode));
  return new Set([...[...modes].filter((m) => !EXCLUDED[mode].includes(m)), mode]);
}

/** Whether clicks select. */
export const isSelecting = (modes: ReadonlySet<EditMode>): boolean => modes.has('select') || modes.has('ropeSelect');
