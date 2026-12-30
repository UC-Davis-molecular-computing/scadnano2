// Rope select: with Shift, Ctrl or Cmd held, each press in the main view adds a corner to a polygon, and releasing the
// key selects what is inside it. Shift adds to the selection, and Ctrl or Cmd toggles, as with a selection box. These
// differ from the Dart version:
// - What is inside is found from the lines and shapes drawn, on the page. The Dart version tests the rectangle around each
//   part, and in the wrong place in a helix group that is moved or tilted (scadnano#1221).
// - A press only adds a corner. In the Dart version it also selects the part under it, whether or not the rope goes around
//   it, or toggles it, so that Ctrl toggles it twice. Here the presses count as clicks if they have made fewer than
//   three corners when the key is released, which is no polygon, so that Shift+click and Ctrl+click still select.
// - The rope starts at the first press, not when the key goes down, and pressing a second key doesn't start it over.
// - A press within a few pixels of the last corner adds none, so that a double click doesn't.
// - Dragging after a press doesn't pan, which the Dart version does over empty space. The wheel still zooms.
// - Presses in the side view add no corners. In the Dart version they start a rope that isn't shown and selects nothing.

import type { Point } from '../geometry/layout.ts';
import { canAddCorner } from '../geometry/polygon.ts';
import type { Drag, Keys } from '../view/canvas.svelte.ts';
import { app } from './store.svelte.ts';

/** A press, also one that added no corner, for when they turn out to be clicks. */
interface Press { readonly at: Point; readonly slop: number }

export interface FinishedRope {
  readonly corners: readonly Point[];
  readonly presses: readonly Press[];
  /** The keys held at the first press. */
  readonly keys: Keys;
}

class Rope {
  /** On the page. None if there is no rope. */
  corners: readonly Point[] = $state.raw([]);
  /** Where the pointer is, and so where the next corner would be. */
  pointer: Point | undefined = $state.raw();
  presses: readonly Press[] = [];
  keys: Keys | undefined;
}
export const rope = new Rope();

export function cancelRope() {
  if (rope.keys) Object.assign(rope, { corners: [], pointer: undefined, presses: [], keys: undefined });
}

// Turning off the rope select mode drops the rope.
const unsubscribe = app.subscribe((state) => { if (rope.keys && !state.editModes.has('ropeSelect')) cancelRope(); });
import.meta.hot?.dispose(unsubscribe);

/**
 * A press with a key held in the rope select mode: adds a corner, unless the rope would cross itself, or it is a second
 * click at the last corner. `slop` is 2 pixels on the page.
 */
export function pressRope(at: Point, slop: number, { ctrlKey, metaKey, shiftKey, altKey }: Keys): Drag {
  rope.keys ??= { ctrlKey, metaKey, shiftKey, altKey };
  rope.presses = [...rope.presses, { at, slop }];
  const last = rope.corners.at(-1), again = last && Math.hypot(at[0] - last[0], at[1] - last[1]) < 2 * slop;
  if (!again && canAddCorner(rope.corners, at)) rope.corners = [...rope.corners, at];
  rope.pointer = at;
  return { clicks: false, move: hoverRope, drop() {}, cancel() {} };
}

/** The pointer moves. When it leaves the view, the rope stays as it is. */
export function hoverRope(at: Point | undefined) {
  if (rope.keys && at) rope.pointer = at;
}

/** Ends the rope, when no key is held any more, and returns it if there was one. */
export function finishRope(): FinishedRope | undefined {
  const { corners, presses, keys } = rope;
  if (!keys) return undefined;
  cancelRope();
  return { corners, presses, keys };
}
