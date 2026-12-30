// For test/canvas.browser.test.ts: runs LayerCanvas.show inside an effect root, which plain .ts test files can't create.

import { flushSync } from 'svelte';
import type { Drawing, LayerCanvas } from '../src/view/canvas.svelte.ts';

/** Shows `draw` on `canvas` and returns the function that stops it. */
export function showOnCanvas<Layer extends string>(canvas: LayerCanvas<Layer>, draw: (d: Drawing<Layer>) => void): () => void {
  const stop = $effect.root(() => { canvas.show(draw); });
  flushSync();
  return stop;
}
