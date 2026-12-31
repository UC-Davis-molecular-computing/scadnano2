// Loading designs from files, dropped files and the examples, and saving them.

import { settings } from '../view/settings.svelte.ts';
import { IllegalDesignError, type Design } from '../state/design.ts';
import { writeCadnano } from '../state/writeCadnano.ts';
import { writeDesign } from '../state/writeDesign.ts';
import { isCadnano, isNewerCadnano, readCadnano } from '../state/readCadnano.ts';
import { readDesign } from '../state/readDesign.ts';
import { contextMenu } from './contextMenu.svelte.ts';
import { dialogs } from './dialog.svelte.ts';
import { canSaveToFiles, digest, fileTypes, isCanceled, storeFile, type DiskFile } from './fileHandles.ts';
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

/** Whether saving writes to the file that the design was opened from. Otherwise it downloads the design. */
export const savesToFile = (): boolean => settings.saveToOpenedFile && canSaveToFiles();

class OpenedFile {
  /** The design's file, or null if it has none. Only `link` changes it. */
  file: DiskFile | null = $state.raw(null);
  /** The number under which the browser keeps the file for the next visit. It comes a little after the file. */
  id: number | undefined = $state.raw();
  /** Whether the browser lets scadnano look at the file only after the user agreed again. */
  isLocked = $state(false);
  /** Whether something else has put a text into the file that is no design, so that the design shown is in no file. */
  isBroken = $state(false);
  /** What is wrong with the file, for the footer. */
  problem: string | undefined = $state.raw();
}
export const opened = new OpenedFile();

/** Makes this the design's file, or with null, leaves the design without one. */
export function link(file: DiskFile | null) {
  Object.assign(opened, { file, id: undefined, isLocked: false, isBroken: false, problem: undefined });
  if (!file) return;
  storeFile(file).then((id) => { if (opened.file === file) opened.id = id; },
    (error: unknown) => { console.error('The browser could not store the file for the next visit:', error); });
}

/** Whether the design was edited since it was loaded or saved. Undoing back to what the file has counts as not, unlike in the Dart version. */
export const isEdited = (): boolean => app.state.design !== inFile.design;
/** Whether something would be lost with the design: edits, or all of it if its file is broken. */
export const hasEdits = (): boolean => isEdited() || opened.isBroken;
/** Whether the design is not as in its file, also because it has none, although it may be one of the examples without edits. */
export const isUnsaved = (): boolean => hasEdits() || (savesToFile() && !!app.state.design && !opened.file);

/** For a design that the browser kept, with edits that its file doesn't have. */
export function markUnsaved() { inFile.design = null; }
/** For the design that is in the file now. */
export function markSaved(design: Design | null) { inFile.design = design; }

/** Offers the design as a download, where scadnano can't or shouldn't write to the file it was loaded from. */
export function downloadDesign() {
  const { design } = app.state;
  if (!design) return;
  download(writeDesign(design), loaded.filename ?? 'design.sc');
  inFile.design = design;
}

/** Offers a file to save, with this text or these bytes. */
export function download(content: string | Uint8Array<ArrayBuffer>, filename: string) {
  const type = filename.endsWith('.svg') ? 'image/svg+xml' : typeof content === 'string' ? 'text/plain' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  // the browser may read it a little later
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The name of the design's file, with another extension, and something added before it. */
export const nameWithExtension = (extension: string, added = ''): string =>
  `${(loaded.filename ?? 'design').replace(/\.[^.]*$/, '')}${added}.${extension}`;

/** The design stays unsaved, because cadnano can't store all of it. */
export function exportCadnano(whitespace: boolean) {
  const { design } = app.state;
  if (!design) return;
  const filename = nameWithExtension('json');
  try {
    download(writeCadnano(design, filename, whitespace), filename);
  } catch (error) {
    alert(`Could not export the design to cadnano v2: ${(error as Error).message}`);
  }
}

/**
 * The design of a file, and the name to save it under. Files of cadnano version 2 are recognized by what is in them. `isOwn`
 * is false for them, because saving should not replace them by a file that cadnano can't read.
 */
function readFile(text: string, filename: string): { design: Design; filename: string; isOwn: boolean } {
  // most files are not from cadnano, and need not be parsed twice
  if (/"(vstrands|parts)"/.test(text)) {
    let json: unknown;
    try { json = JSON.parse(text); } catch { /* readDesign says so */ }
    if (isNewerCadnano(json)) {
      throw new IllegalDesignError('This file is in the format of cadnano 2.5. Only the format of cadnano version 2 can be read, which cadnano 2.5 can export.');
    }
    if (isCadnano(json)) return { design: readCadnano(json), filename: filename.replace(/\.json$/i, '') + '.sc', isOwn: false };
  }
  return { design: readDesign(text), filename, isOwn: true };
}

/**
 * Shows the design with this text. If it comes from a file with a `handle`, that becomes the design's file. Shows an error
 * instead of throwing, because the text comes from the user, and returns whether there was none.
 */
export function loadText(text: string, nameOfFile: string, handle?: FileSystemFileHandle): boolean {
  const isFirst = !app.state.design;
  try {
    const { design, filename, isOwn } = readFile(text, nameOfFile);
    app.dispatch({ type: 'loadDesign', design });
    markSaved(app.state.design);
    link(handle && isOwn && savesToFile() ? { handle, known: digest(text) } : null);
    if (settings.clearHelixSelectionWhenLoading) app.dispatch({ type: 'clearSelection' });
    // it was drawn over the design before, and would be fitted into the view with the new one
    cancelRope();
    // and these are about the design before
    dialogs.open?.answer(undefined);
    contextMenu.open = undefined;
    Object.assign(loaded, { filename, error: null, count: loaded.count + 1 });
    if (isFirst || settings.autofit) fitViews();
    return true;
  } catch (error) {
    loaded.error = `Could not load ${nameOfFile}: ${(error as Error).message}`;
    return false;
  }
}


/** Asks the user before edits are lost by loading another design. */
export const mayReplace = (): boolean =>
  !app.state.design || !hasEdits() || confirm('The design has edits that are not saved to a file, and would be lost.\n\nDo you want to replace it anyway?');

/** Loads a file if `mayLoad` agrees, which it asks once nothing is left to wait for, because the design may be edited until then. */
export async function loadFile(file: File, handle: FileSystemFileHandle | undefined, mayLoad: () => boolean) {
  const text = await file.text().catch((error: Error) => { alert(`Could not read ${file.name}: ${error.message}`); });
  if (text !== undefined && mayLoad()) loadText(text, file.name, handle);
}

export async function loadExample(name: string, mayLoad = () => true) {
  const response = await fetch(`${import.meta.env.BASE_URL}examples/${name}.sc`);
  if (response.ok) {
    const text = await response.text();
    if (mayLoad()) loadText(text, `${name}.sc`);
  } else loaded.error = `Could not load the example ${name}: ${response.statusText}`;
}

/** Asks the user for a file, with one of these extensions, and loads it. */
export async function chooseFile(extensions: readonly string[] = ['.sc', '.dna', '.json']) {
  if (savesToFile()) {
    try {
      const [handle] = await window.showOpenFilePicker!({ types: fileTypes(extensions)! });
      await loadFile(await handle!.getFile(), handle, mayReplace);
    } catch (error) {
      if (!isCanceled(error)) alert(`Could not open the file: ${(error as Error).message}`);
    }
    return;
  }
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: extensions.join(',') });
  input.onchange = () => { if (input.files?.[0]) void loadFile(input.files[0], undefined, mayReplace); };
  input.click();
}
