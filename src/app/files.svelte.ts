// Loading designs from files, dropped files and the examples, and saving them.

import { settings } from '../view/settings.svelte.ts';
import type { Design } from '../state/design.ts';
import { writeDesign } from '../state/writeDesign.ts';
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

/**
 * `filename` is that of the design shown, or null before one is loaded. `count` goes up on every load, and `fits` whenever
 * the design is to be fitted into the views.
 */
export const loaded = $state({ filename: null as string | null, error: null as string | null, count: 0, fits: 0 });

export function fitViews() { loaded.fits++; }

class InFile {
  design: Design | null = $state.raw(null);
}
/** The design as it is in the file: when it was loaded, or saved to a file last. */
const inFile = new InFile();

/** Whether the design is not as in its file. Unlike in the Dart version, undoing back to what the file has counts as saved. */
export const isUnsaved = (): boolean => app.state.design !== inFile.design;

/** For a design that the browser kept, with edits that its file doesn't have. */
export function markUnsaved() { inFile.design = null; }

/** Offers the design as a download, because a page can't write to the file it was loaded from. */
export function saveFile() {
  const { design } = app.state;
  if (!design) return;
  const url = URL.createObjectURL(new Blob([writeDesign(design)], { type: 'text/plain' }));
  Object.assign(document.createElement('a'), { href: url, download: loaded.filename ?? 'design.sc' }).click();
  // the browser may read it a little later
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  inFile.design = design;
}

/** Shows an error instead of throwing, because the text comes from the user. */
export function loadText(text: string, filename: string) {
  const isFirst = !app.state.design;
  try {
    app.dispatch({ type: 'loadDesign', design: readDesign(text) });
    inFile.design = app.state.design;
    if (settings.clearHelixSelectionWhenLoading) app.dispatch({ type: 'clearSelection' });
    // it was drawn over the design before, and would be fitted into the view with the new one
    cancelRope();
    // and these are about the design before
    dialogs.open?.answer(undefined);
    contextMenu.open = undefined;
    Object.assign(loaded, { filename, error: null, count: loaded.count + 1 });
    if (isFirst || settings.autofit) fitViews();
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
