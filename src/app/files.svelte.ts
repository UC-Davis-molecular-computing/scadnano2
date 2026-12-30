// Loading designs from files, dropped files and the examples.

import { readDesign } from '../state/readDesign.ts';
import { contextMenu } from './contextMenu.svelte.ts';
import { dialogs } from './dialog.svelte.ts';
import { cancelRope } from './rope.svelte.ts';
import { app } from './store.svelte.ts';

/** The examples in the Dart version's menu, in the same order. Their files are in public/examples. */
export const EXAMPLES = [
  'empty', '2_staple_2_helix_origami_deletions_insertions_mods', '6_helix_origami_rectangle', '6_helix_bundle_honeycomb',
  '16_helix_origami_rectangle_no_twist', '16_helix_origami_rectangle', '16_helix_origami_rectangle_idt', 'very_large_origami',
] as const;

/** `filename` is that of the design shown, or null before one is loaded. `count` goes up on every load. */
export const loaded = $state({ filename: null as string | null, error: null as string | null, count: 0 });

/** Shows an error instead of throwing, because the text comes from the user. */
export function loadText(text: string, filename: string) {
  try {
    app.dispatch({ type: 'loadDesign', design: readDesign(text) });
    // it was drawn over the design before, and would be fitted into the view with the new one
    cancelRope();
    // and these are about the design before
    dialogs.open?.answer(undefined);
    contextMenu.open = undefined;
    Object.assign(loaded, { filename, error: null, count: loaded.count + 1 });
  } catch (error) {
    loaded.error = `Could not load ${filename}: ${(error as Error).message}`;
  }
}

export const loadFile = async (file: File) => loadText(await file.text(), file.name);

export async function loadExample(name: string) {
  const response = await fetch(`${import.meta.env.BASE_URL}examples/${name}.sc`);
  if (response.ok) loadText(await response.text(), `${name}.sc`);
  else loaded.error = `Could not load the example ${name}: ${response.statusText}`;
}

/** Asks the user for a file. */
export function chooseFile() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.sc,.dna,.json' });
  input.onchange = () => { if (input.files?.[0]) void loadFile(input.files[0]); };
  input.click();
}
