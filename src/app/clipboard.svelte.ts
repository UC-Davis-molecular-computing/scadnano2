// Copying and pasting strands, as in the Dart version, with these differences:
// - With the pointer in the main view, the strands to paste are there from the start. In the Dart version they are at the
//   place they were copied from until it moves.
// - A click where they can't go does nothing, instead of ending the paste. Dragging pans the view meanwhile, and never
//   starts moving a strand.
// - Copying strands of several helix groups, which can't be pasted, says so at once, and leaves the clipboard as it is.
// - Pasting something else says so.
// - Ctrl+V takes what the browser pastes, so that it doesn't ask for permission to read the clipboard. The menu has to.

import type { Point } from '../geometry/layout.ts';
import { isSameAddress, placeStrands } from '../reducers/moveStrands.ts';
import { readCopiedStrands, writeCopiedStrands, type CopiedStrands } from '../state/copiedStrands.ts';
import type { Design } from '../state/design.ts';
import { strandsAt, type Address } from '../state/queries.ts';
import { designBase, type MainScene, type Preview } from '../view/drawMain.ts';
import { closestAddress } from '../view/pick.ts';
import { settings } from '../view/settings.svelte.ts';
import { cancelRope } from './rope.svelte.ts';
import { app } from './store.svelte.ts';

interface Pasting {
  /** The design it started in; any change stops it. */
  readonly design: Design;
  readonly text: string;
  readonly copied: CopiedStrands;
  /** Whether the y-axis was inverted when it started, which decides what `copied.from` is. */
  readonly bottomUp: boolean;
  /** Where a click would put `copied.from`, and what it would add there. Undefined until there is such a place. */
  readonly place?: { readonly to: Address; readonly extendHelices: boolean; readonly preview: Preview } | undefined;
}

class Clipboard {
  pasting: Pasting | undefined = $state.raw();
}
export const clipboard = new Clipboard();

const unsubscribe = app.subscribe((state) => { if (clipboard.pasting && state.design !== clipboard.pasting.design) cancelPaste(); });
import.meta.hot?.dispose(unsubscribe);

export function cancelPaste() { clipboard.pasting = undefined; }

export const selectedStrands = () => [...app.state.selection.values()].filter((part) => part.kind === 'strand');

/** Copies the selected strands. Returns whether there are any. */
export function copyStrands(): boolean {
  const { design } = app.state, parts = selectedStrands();
  if (!design || parts.length === 0) return false;
  const text = writeCopiedStrands(design, [...strandsAt(design, parts)]);
  if (text === undefined) alert('Cannot copy strands unless they are all on the same helix group.');
  else navigator.clipboard.writeText(text).catch((error: Error) => alert(`Could not copy: ${error.message}`));
  return true;
}

const options = () => ({ keepColor: settings.pastedStrandsKeepColor, extendHelices: settings.dynamicallyUpdateHelices, bottomUp: settings.invertY });

/** Pastes `text`: at the next click, or if `automatic`, at once, at a place that the reducer chooses. */
export function pasteText(text: string, automatic: boolean) {
  const { design } = app.state;
  if (!design) return;
  const copied = readCopiedStrands(text, settings.invertY);
  if (!copied) return alert('There are no strands on the clipboard. Copy some first.');
  if (!automatic) {
    // releasing the key would finish it, with clicks that now paste
    cancelRope();
    clipboard.pasting = { design, text, copied, bottomUp: settings.invertY };
    return;
  }
  app.dispatch({ type: 'pasteStrands', text, ...options() });
  if (app.state.design === design) alert('Found no free place for the strands. Paste them where you want them instead.');
}

/** For the menu, which has no text from the browser. */
export async function pasteFromClipboard(automatic: boolean) {
  let text: string;
  try {
    text = await navigator.clipboard.readText();
  } catch (error) {
    return alert(`Could not read the clipboard: ${(error as Error).message}\nPress Ctrl+V instead.`);
  }
  pasteText(text, automatic);
}

/** Moves the strands to be pasted to the pointer. Before it is in the main view, they are where they were copied from. */
export function hoverPaste(scene: MainScene | undefined, at?: Point) {
  const { pasting } = clipboard;
  if (!pasting || !scene || (!at && pasting.place)) return;
  const { copied, design, place } = pasting, { extendHelices } = options();
  const to = at ? closestAddress(scene.places.values(), designBase(design), at, extendHelices) : copied.from;
  if (!to || (place?.extendHelices === extendHelices && isSameAddress(to, place.to))) return;
  const move = { ...copied, to, extendHelices };
  // past the helices they stay where they were
  const anywhere = placeStrands(design, move, new Set(design.strands));
  if (!anywhere) {
    // unless the setting changed, and they can't be there anymore
    if (place && place.extendHelices !== extendHelices) clipboard.pasting = { ...pasting, place: undefined };
    return;
  }
  const allowed = placeStrands(design, move) !== undefined;
  clipboard.pasting = { ...pasting, place: { to, extendHelices, preview: { strands: anywhere.strands, allowed } } };
}

/** A click during a paste. Returns whether there is one. */
export function clickPaste(scene: MainScene | undefined, at: Point): boolean {
  if (!clipboard.pasting) return false;
  hoverPaste(scene, at);
  const { text, place, bottomUp } = clipboard.pasting;
  if (place?.preview.allowed) {
    cancelPaste();
    app.dispatch({ type: 'pasteStrands', text, to: place.to, ...options(), bottomUp });
  }
  return true;
}
