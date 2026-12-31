// Saving to the file that the design was opened from, and noticing when something else, such as a Python script, changes it.
// REWRITE_PLAN.md says what should happen when.

import type { Design } from '../state/design.ts';
import { readDesign } from '../state/readDesign.ts';
import { writeDesign } from '../state/writeDesign.ts';
import { clipboard } from './clipboard.svelte.ts';
import { contextMenu } from './contextMenu.svelte.ts';
import { choose, dialogs } from './dialog.svelte.ts';
import { dragging } from './drags.svelte.ts';
import { canSaveToFiles, digest, fileTypes, isCanceled, isNotAllowed, isNotFound, type DiskFile } from './fileHandles.ts';
import { downloadDesign, hasEdits, isEdited, link, loaded, loadText, markSaved, markUnsaved, opened, savesToFile } from './files.svelte.ts';
import { pencil } from './pencil.svelte.ts';
import { rope } from './rope.svelte.ts';
import { settings } from '../view/settings.svelte.ts';
import { app } from './store.svelte.ts';

const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
const textOf = async (handle: FileSystemFileHandle): Promise<string> => (await handle.getFile()).text();

// ---- Saving

/** Whether a file is being saved, or the user is choosing one. */
let isSaving = false;
/** What was asked for meanwhile. */
let waiting: 'save' | 'saveAs' | undefined;
/** Whether leaving the page now could leave a file unfinished. */
export const isWriting = (): boolean => isSaving;

/** Saves to the design's file. Without one, asks for it. */
export const saveFile = (): Promise<void> => save(false);
/** Saves to a file that the user chooses, which becomes the design's file. */
export const saveFileAs = (): Promise<void> => save(true);

async function save(asksForFile: boolean) {
  if (!app.state.design) return;
  if (!savesToFile()) { downloadDesign(); return; }
  // one after another
  if (isSaving) {
    if (waiting !== 'saveAs') waiting = asksForFile ? 'saveAs' : 'save';
    return;
  }
  isSaving = true;
  let { count } = loaded;
  try {
    await (opened.file && !asksForFile ? saveTo(opened.file) : saveToChosen());
    while (waiting) {
      const next = waiting;
      waiting = undefined;
      // of another design than the one before, which may have no file
      const isOther = loaded.count !== count;
      count = loaded.count;
      if (next === 'saveAs' || (isOther && !opened.file)) await saveToChosen();
      else if (opened.file && hasEdits()) await saveTo(opened.file);
    }
  } catch (error) {
    alert(`Could not save the design: ${(error as Error).message}`);
  } finally {
    isSaving = false;
    waiting = undefined;
  }
  // changes during it were left alone
  void lookAtFile();
}

async function saveToChosen() {
  // all before asking: another design may be shown afterwards, and the browser empties a file as soon as the user chooses it
  const { design } = app.state, { count } = loaded;
  if (!design) return;
  const text = writeDesign(design);
  let handle: FileSystemFileHandle;
  try {
    handle = await window.showSaveFilePicker!({
      types: fileTypes(['.sc'])!, suggestedName: loaded.filename ?? 'design.sc', ...(opened.file && { startIn: opened.file.handle }),
    });
  } catch (error) {
    if (isCanceled(error)) return;
    throw error;
  }
  try {
    await write(handle, design, text, count);
  } catch (error) {
    throw new Error(`${(error as Error).message}\n\nIf ${handle.name} was there before, it may be empty now.`, { cause: error });
  }
}

const LOAD = 'Load the changed file';

async function saveTo(file: DiskFile) {
  const { handle } = file, { count } = loaded;
  /** After waiting: whether the design shown is another one now, or this is not its file anymore. Then nothing may be written to it. */
  const isStale = () => loaded.count !== count || opened.file !== file;
  // first, while the click or key press still counts
  if (await handle.queryPermission({ mode: 'readwrite' }) !== 'granted' && await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') {
    throw new Error(`the browser does not allow scadnano to change ${handle.name}.\n\nYou can save it to another file with “Save As…” in the File menu.`);
  }
  let text: string;
  try {
    text = await textOf(handle);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    if (isStale()) return undefined;
    forget(file);
    return saveToChosen();
  }
  if (isStale()) return undefined;
  if (digest(text) !== file.known && text !== writeDesign(app.state.design!)) {
    const [as, overwrite] = ['Save As…', 'Overwrite it'];
    const answer = await choose(`${handle.name} has changed`, `Something else has changed ${handle.name} since scadnano last read or saved it. `
      + 'Saving would undo that change.', [as, overwrite, LOAD, 'Cancel']);
    if (isStale()) return undefined;
    if (answer === as) return saveToChosen();
    if (answer === LOAD) reload(file, text);
    else if (answer !== overwrite && hasEdits()) ignore(file, text);
    if (answer !== overwrite) {
      // or it would ask the same again
      if (waiting === 'save') waiting = undefined;
      return undefined;
    }
  }
  const design = app.state.design!;
  return write(handle, design, writeDesign(design), count);
}

/** Writes the design, with this text and `loaded.count`, and makes the file the design's file once that worked. */
async function write(handle: FileSystemFileHandle, design: Design, text: string, count: number) {
  const stream = await handle.createWritable();
  await stream.write(text);
  await stream.close();
  // unless another design was loaded meanwhile. This one may have been edited, and those edits are not in the file.
  if (loaded.count !== count) return;
  loaded.filename = handle.name;
  // unless the user turned that off meanwhile
  if (savesToFile()) link({ handle, known: digest(text) });
  markSaved(design);
}

/** Turns saving to files on, or off for downloads. */
export function toggleSavingToFile() {
  if (!canSaveToFiles()) {
    alert('This browser does not let web pages save to files on your computer, so saving downloads the design instead. Browsers that do are, for '
      + 'example, Chrome and Edge.');
    return;
  }
  settings.saveToOpenedFile = !settings.saveToOpenedFile;
  link(null);
}

// ---- Noticing changes

/** The file and the digest of a text in it that the user or scadnano decided not to load. */
let ignored: { readonly file: DiskFile; readonly text: string } | undefined;
/** For a text that the user didn't decide about: saving asks again. The design is not in the file now, even if its edits are undone. */
function ignore(file: DiskFile, text: string) {
  ignored = { file, text: digest(text) };
  markUnsaved();
}
/** The file and when it was changed last, as far as it was looked at. */
let seen: { readonly file: DiskFile; readonly version: string } | undefined;

const versionOf = (file: File): string => `${file.lastModified} ${file.size}`;

let isLooking = false, isHinted = false;

/** Loads the design's file again if something else changed it. */
export async function lookAtFile() {
  if (isLooking) { isHinted = true; return; }
  isLooking = true;
  try {
    do {
      isHinted = false;
      await lookOnce();
    } while (isHinted);
  } finally {
    isLooking = false;
  }
}

/** Not something to disturb by another design, nor by a dialog. */
const isUserBusy = (): boolean =>
  !!(dialogs.open || contextMenu.open || dragging.preview || clipboard.pasting || pencil.pending) || rope.corners.length > 0;

async function lookOnce() {
  const { file } = opened;
  if (!file || isSaving) return;
  const isStale = () => opened.file !== file || isSaving;
  let text: string | undefined;
  try {
    text = await changedText(file);
  } catch (error) {
    if (isStale()) return;
    if (isNotAllowed(error)) opened.isLocked = true;
    // some programs replace a file by deleting it first
    if (isNotFound(error)) {
      await pause(1000);
      const isBack = await file.handle.getFile().then(() => true, (e: unknown) => !isNotFound(e));
      if (isBack) isHinted = true;
      else if (!isStale()) forget(file);
    }
    return;
  }
  if (isStale()) return;
  opened.isLocked = false;
  if (text === undefined) return;
  if (isUserBusy()) {
    while (isUserBusy()) await pause(200);
    // the file or what the user decided about it may be another one now
    isHinted = true;
    return;
  }

  const { design } = app.state, known = digest(text);
  // it may change again while the user decides
  isHinted = true;
  // a text that is no design is nothing to choose
  if (!design || !isEdited() || !isDesign(text)) { reload(file, text); return; }
  if (text === writeDesign(design)) {
    link({ handle: file.handle, known });
    markSaved(design);
    return;
  }
  const keep = 'Keep my edits';
  const answer = await choose(`${file.handle.name} has changed`, `Something else has changed ${file.handle.name}, and the design here has edits that are not `
    + 'saved. Do you want to keep them, or load the changed file? If you keep them, saving overwrites the file.', [keep, LOAD]);
  if (isStale()) return;
  if (answer === LOAD) reload(file, text);
  else if (answer === keep) {
    link({ handle: file.handle, known });
    // also once the edits are undone, because the file has another design now
    markUnsaved();
  } else {
    ignore(file, text);
  }
}

const isDesign = (text: string): boolean => {
  try { readDesign(text); return true; } catch { return false; }
};

/** The text of the file if something else changed it, or if no design is shown, once it stays the same for a moment. */
async function changedText(file: DiskFile): Promise<string | undefined> {
  let isEmpty = false;
  for (let tries = 0; tries < 20; tries++) {
    const now = await file.handle.getFile(), version = versionOf(now);
    if (seen?.file === file && seen.version === version) return undefined;
    // it can't be read if it changed since the line before
    const text = await now.text().catch(() => undefined);
    if (text === undefined) { await pause(100); continue; }
    const known = digest(text);
    if ((known === file.known && app.state.design) || (ignored?.file === file && ignored.text === known)) {
      seen = { file, version };
      if (known === file.known && opened.file === file) Object.assign(opened, { isBroken: false, problem: undefined });
      return undefined;
    }
    await pause(250);
    // an empty one is probably still being written
    isEmpty = text === '';
    if (!isEmpty && versionOf(await file.handle.getFile()) === version) return text;
  }
  return isEmpty ? '' : undefined;
}

/** Shows the changed file, as an edit that can be undone. The views stay where they are. */
function reload(file: DiskFile, text: string) {
  const { handle } = file, known = digest(text);
  if (!app.state.design) {
    if (!loadText(text, handle.name, handle)) ignored = { file, text: known };
    return;
  }
  try {
    app.dispatch({ type: 'replaceDesign', design: readDesign(text) });
    link({ handle, known });
    markSaved(app.state.design);
    // it may be this file that could not be loaded before
    loaded.error = null;
  } catch (error) {
    ignored = { file, text: known };
    opened.isBroken = true;
    opened.problem = `${handle.name} has changed, but scadnano can't read it now, so this is still the design from before: ${(error as Error).message}`;
  }
}

function forget({ handle }: DiskFile) {
  link(null);
  markUnsaved();
  opened.problem = `${handle.name} was deleted, moved or renamed, so the design is not in a file anymore.`;
}

/** After the browser took back its permission to read the file, asks the user for it. Only works at a click. */
export async function reconnect() {
  try {
    await opened.file?.handle.requestPermission({ mode: 'readwrite' });
  } catch (error) {
    alert(`Could not open the file: ${(error as Error).message}`);
  }
  await lookAtFile();
}

/** How often to look at the file, in milliseconds, because not every browser tells about changes, nor for every drive. */
const INTERVAL = 2000;

/** Looks at the design's file whenever it may have changed. Returns a function that stops it. */
export function watchFile(handle: FileSystemFileHandle): () => void {
  let isStopped = false;
  const look = () => { if (!document.hidden) void lookAtFile(); };
  const observer = window.FileSystemObserver && new window.FileSystemObserver(() => {
    // Again, because after the file was deleted and made anew, it would tell nothing more.
    observer!.disconnect();
    observe();
    void lookAtFile();
  });
  const observe = () => { if (!isStopped) observer!.observe(handle).catch(() => { /* the interval is enough */ }); };
  if (observer) observe();
  const interval = setInterval(look, INTERVAL);
  void lookAtFile();
  window.addEventListener('focus', look);
  document.addEventListener('visibilitychange', look);
  return () => {
    isStopped = true;
    observer?.disconnect();
    clearInterval(interval);
    window.removeEventListener('focus', look);
    document.removeEventListener('visibilitychange', look);
  };
}
