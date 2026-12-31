// Keyboard shortcuts of the views, as in the Dart version. Ctrl and Cmd are the same.

import { EDIT_MODES, isSelecting, type EditMode } from '../state/editModes.ts';
import { END_MODES, type SelectMode } from '../state/parts.ts';
import { domainsByHelix } from '../state/queries.ts';
import { cancelPaste, clipboard, copyStrands } from './clipboard.svelte.ts';
import { askSelectSimilar } from './editDialogs.ts';
import { copyImage } from './exportSvg.ts';
import { cancelPencil } from './pencil.svelte.ts';
import { cancelRope } from './rope.svelte.ts';
import { app } from './store.svelte.ts';

/** The edit modes by their keys: s, r, p, n, l, i, d and m. */
const EDIT_KEYS: Readonly<Record<string, EditMode>> = Object.fromEntries(EDIT_MODES.map((mode) => [
  { select: 's', ropeSelect: 'r', pencil: 'p', nick: 'n', ligate: 'l', insertion: 'i', deletion: 'd', moveGroup: 'm' }[mode], mode,
]));

/** The select modes by the letters that toggle them with Alt. */
const SELECT_KEYS: Readonly<Record<string, SelectMode>> = {
  s: 'strand', o: 'domain', d: 'domain', c: 'crossover', l: 'loopout', x: 'extension', i: 'insertion', n: 'deletion', m: 'modification',
};

/**
 * The letter of a key, as the Dart version's key codes give it: the letter the layout puts there, or for a key that
 * gives no Latin letter (with Option on a Mac, or a Cyrillic layout), the letter at its place on a US keyboard.
 */
export function letterOf(event: KeyboardEvent): string {
  const key = event.key.toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  return /^Key[A-Z]$/.test(event.code) ? event.code.slice(3).toLowerCase() : key;
}

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

/** Handles a key pressed anywhere but in a text field. Returns whether it did something. */
export function handleKey(event: KeyboardEvent, shownGroup: string): boolean {
  const { target } = event;
  // Before the check below, because the focus can still be on what was used last: the Edit menu's button or the list of
  // groups. In an open menu, Escape closes the menu.
  if (event.key === 'Escape' && clipboard.pasting && !(target instanceof Element && target.closest('[role="menu"], [aria-expanded="true"]'))) {
    cancelPaste();
    return true;
  }
  // nor in an open menu, where letters choose items; after a menu closes, the focus stays on its button
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [role="menubar"]:has([aria-expanded="true"])')) return false;
  const { state } = app, ctrl = event.ctrlKey || event.metaKey, { shiftKey: shift, altKey: alt } = event, key = letterOf(event);
  if (event.key === 'Escape') {
    cancelPencil();
    cancelRope();
    app.dispatch({ type: 'clearSelection' });
    return true;
  }
  if (ctrl && !alt && key === 'z') {
    if (shift) app.dispatch({ type: 'redo', times: 1 });
    else app.dispatch({ type: 'undo', times: 1 });
    return true;
  }
  // not in the Dart version, but usual on Windows
  if (ctrl && !alt && !shift && key === 'y') {
    app.dispatch({ type: 'redo', times: 1 });
    return true;
  }
  // also while held, and without selected strands, because Firefox would open a window of its own
  if (ctrl && !alt && !shift && key === 'i') {
    if (!event.repeat) copyImage();
    return true;
  }
  if (event.repeat) return false;
  // Ctrl+V comes as an event of its own, with what is on the clipboard; see App.svelte
  if (ctrl && !alt && key === 'c') return copyStrands();
  if (alt && shift && !ctrl && key === 'a') {
    void askSelectSimilar();
    return true;
  }
  if (!ctrl && !shift && !alt && EDIT_KEYS[key]) {
    app.dispatch({ type: 'toggleEditMode', mode: EDIT_KEYS[key] });
    return true;
  }
  if (event.key === 'Delete' || (isMac && event.key === 'Backspace')) {
    if (state.selection.size > 0) app.dispatch({ type: 'deleteSelected' });
    else if (state.selectedHelices.size > 0 && state.design) {
      const byHelix = domainsByHelix(state.design);
      const selected = [...state.selectedHelices], used = selected.filter((idx) => (byHelix.get(idx)?.length ?? 0) > 0);
      if (used.length === 0 || confirm(`${used.length === 1 ? `Selected helix ${used[0]} has domains on it.` : `Selected helices ${used.join(', ')} have domains on them.`} `
        + `If you delete the selected helices, the domains will be removed. Are you sure you wish to remove selected ${selected.length === 1 ? 'helix' : 'helices'} ${selected.join(', ')}?`)) {
        app.dispatch({ type: 'deleteSelectedHelices' });
      }
    }
    return true;
  }
  if (!isSelecting(state.editModes)) return false;
  if (ctrl && !alt && key === 'a') {
    app.dispatch(shift ? { type: 'selectAll', group: shownGroup } : { type: 'selectAll' });
    return true;
  }
  if (alt && !ctrl) {
    if (key === 'e') app.dispatch({ type: 'addSelectModes', modes: END_MODES });
    else if (SELECT_KEYS[key]) app.dispatch({ type: 'toggleSelectMode', mode: SELECT_KEYS[key] });
    else return false;
    return true;
  }
  return false;
}
