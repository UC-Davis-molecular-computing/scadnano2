// Saving the design, the modes and the settings in the browser, so that they come back when the page is opened again, as
// in the Dart version, with these differences:
// - The design goes into the browser's database (`indexedDb.ts`), which can hold gigabytes, and not into localStorage,
//   which holds about 5 MB for a site and so loses the edits of a design of a few hundred thousand bases. Everything else
//   is small and stays in localStorage, which is read without waiting, before the page is drawn.
// - Saving "on every edit" waits until no edit has come for a moment, or the page is left, so that edits stay fast.
// - Choosing never to save the design also removes the one saved before. The Dart version would show that one again.
// - If the design can't be saved, usually because it is too large for the browser, the footer says so, now and when the
//   version saved before comes back.
// - With several tabs open, reloading one brings back its own design, also after another one saved. New tabs get the design
//   of the tab that saved or was left last. Which record of the database holds it is in localStorage, so that the other tabs
//   hear of a new one: a database has no event for that.
// - Writing to the database does not wait, so a save begun while the page is being left may not get there. The design is
//   saved when the tab is hidden, which browsers do before they close it, and otherwise a moment after each edit.
// - An example opened by a link (?example=<name>) replaces the saved design only once it is edited.

import { untrack } from 'svelte';
import { EDIT_MODES } from '../state/editModes.ts';
import type { Design } from '../state/design.ts';
import { SELECT_MODES } from '../state/parts.ts';
import { writeDesign } from '../state/writeDesign.ts';
import { settings } from '../view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS, SAVE_DESIGN, type ViewSettings } from '../view/viewSettings.ts';
import { choose } from './dialog.svelte.ts';
import { digest, findFile, isNotFound, removeFiles, type DiskFile } from './fileHandles.ts';
import { findDesign, removeDesigns, storeDesign } from './indexedDb.ts';
import { hasEdits, link, loaded, loadExample, loadText, markUnsaved, opened, savesToFile } from './files.svelte.ts';
import { app } from './store.svelte.ts';

/** Not the Dart version's keys, in case both are on the same site. */
const KEYS = {
  /** The number of the design's record in the database, not the design itself. */
  design: 'scadnano2:design', filename: 'scadnano2:filename', interface: 'scadnano2:interface',
  /** There if the saved design lacks the last edits, because saving them failed. */
  outdated: 'scadnano2:outdated',
  /** There if the saved design has edits that its file doesn't have. */
  unsaved: 'scadnano2:unsaved',
  /** The number of the design's file in `fileHandles.ts`. */
  file: 'scadnano2:file',
} as const;

/** How long after the last edit the design is saved, in milliseconds. */
const DELAY = 300;

class BrowserStorage {
  /** Set when the user agreed to lose everything, so that the page can be left without another question. */
  isReset = false;
  /** The saves so far, one after another. Waiting for it is how a check knows that the design is in the browser. */
  writing: Promise<void> = Promise.resolve();
  private failure: { readonly text: string; readonly count: number } | undefined = $state.raw();
  /** What went wrong with saving the design shown. */
  get problem(): string | undefined { return this.failure?.count === loaded.count ? this.failure.text : undefined; }
  set problem(text: string | undefined) { this.failure = text === undefined ? undefined : { text, count: loaded.count }; }
}
export const storage = new BrowserStorage();

interface Saved { readonly design: Design | null; readonly filename: string | null; readonly hasEdits: boolean; readonly file: number | undefined }
const NOTHING: Saved = { design: null, filename: null, hasEdits: false, file: undefined };
const present = (): Saved => ({ design: app.state.design, filename: loaded.filename, hasEdits: hasEdits(), file: opened.id });

/** What doesn't have to be saved, because it already is, or is an example nobody edited. */
let saved = NOTHING;
/**
 * The design in the browser: a version of the design this tab has, with its `loaded.count`; or was one, until another tab
 * replaced it. Undefined if it is something else.
 */
let stored: { readonly count: number; readonly isReplaced: boolean } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Of the save going on, so that one that takes longer than the next does not have the last word. */
let saving = 0;

/** Saves the design in the browser, and lets `storage.writing` be waited for. */
function saveDesign(): Promise<void> {
  const done = writeToBrowser().catch((error: unknown) => { console.error('Could not save the design in the browser:', error); });
  storage.writing = storage.writing.then(() => done, () => done);
  return done;
}

async function writeToBrowser() {
  clearTimeout(timer);
  timer = undefined;
  const now = present(), { design, filename } = now;
  if (!design || (Object.keys(now) as (keyof Saved)[]).every((key) => now[key] === saved[key])) return;
  const mine = ++saving;
  try {
    const id = await storeDesign(writeDesign(design));
    if (mine !== saving) return;
    localStorage.setItem(KEYS.design, String(id));
    localStorage.setItem(KEYS.filename, filename ?? '');
    localStorage.removeItem(KEYS.outdated);
    storeFileId();
    if (now.hasEdits) localStorage.setItem(KEYS.unsaved, 'yes');
    else localStorage.removeItem(KEYS.unsaved);
    saved = now;
    stored = { count: loaded.count, isReplaced: false };
    storage.problem = undefined;
  } catch (error) {
    if (mine !== saving) return;
    const { message } = error as Error;
    if (!now.hasEdits && now.file !== undefined) {
      // It is in its file, which is loaded the next time. An older version would only hide that.
      removeDesign();
    } else if (stored?.count === loaded.count && !stored.isReplaced) {
      // better than nothing
      try { localStorage.setItem(KEYS.outdated, 'yes'); } catch { /* then it comes back without a warning */ }
      storage.problem = `The latest edits are not saved in the browser, and will be gone when you leave the page: ${message}`;
    } else {
      // another design would come back in place of this one
      removeDesign();
      storage.problem = `The design is not saved in the browser, and will be gone when you leave the page: ${message}`;
    }
  }
}

/** Also where the design itself is not saved, to load the file again the next time. */
function storeFileId() {
  try {
    if (opened.id === undefined) localStorage.removeItem(KEYS.file);
    else localStorage.setItem(KEYS.file, `${opened.id}`);
  } catch { /* then the next visit doesn't know the file */ }
}

function removeDesign() {
  clearTimeout(timer);
  timer = undefined;
  saved = NOTHING;
  stored = undefined;
  storage.problem = undefined;
  // a save on its way must not bring it back
  saving++;
  try {
    for (const key of [KEYS.design, KEYS.filename, KEYS.outdated, KEYS.unsaved]) localStorage.removeItem(key);
    storeFileId();
  } catch { /* the browser allows no storage, so there is nothing in it */ }
  void removeDesigns().catch(() => { /* what is left is replaced by the next save, or cleaned up by the browser */ });
}

/** Those that are still there, and still of the same kind, after a new version of scadnano. */
function readSettings(found: Partial<Record<keyof ViewSettings, unknown>>): Partial<ViewSettings> {
  const isValid = (key: keyof ViewSettings, value: unknown): boolean => {
    if (key === 'basePairDisplay') return value === 'none' || value === 'lines' || value === 'rectangle';
    if (key === 'saveDesign') return (SAVE_DESIGN as readonly unknown[]).includes(value);
    if (key === 'sliceBarOffset') return typeof value === 'number';
    return typeof value === typeof DEFAULT_VIEW_SETTINGS[key];
  };
  return Object.fromEntries(Object.keys(DEFAULT_VIEW_SETTINGS).map((key) => key as keyof ViewSettings)
    .filter((key) => isValid(key, found[key])).map((key) => [key, found[key]]));
}

/** The design's file from the last visit, and what is in it, if the browser still lets scadnano read it. */
interface KeptFile { readonly file: DiskFile; readonly text?: string; readonly isMissing?: boolean }
async function keptFile(): Promise<KeptFile | undefined> {
  try {
    const id = localStorage.getItem(KEYS.file), file = id === null ? undefined : await findFile(Number(id));
    if (!file) return undefined;
    const reading = file.handle.getFile().then((found) => found.text()).then((text) => ({ file, text }), (error: unknown) => ({ file, isMissing: isNotFound(error) }));
    // a drive that doesn't answer should not keep scadnano from opening
    return await Promise.race([reading, new Promise<KeptFile>((resolve) => { setTimeout(() => resolve({ file }), 2000); })]);
  } catch (error) {
    console.error('Could not find the file of the last visit:', error);
    return undefined;
  }
}

/**
 * Brings back what was saved, but not the design unless `withDesign`. If only its file `kept` has changed since then, shows
 * what is in the file. If the design has edits too, `lookAtFile` asks later.
 */
export async function restore(withDesign: boolean, kept?: KeptFile) {
  let mark: string | null, filename: string | null, isOutdated: boolean, isEdited: boolean, selectedHelices: readonly unknown[] = [];
  try {
    const found = JSON.parse(localStorage.getItem(KEYS.interface) ?? '{}');
    Object.assign(settings, readSettings(found.settings ?? {}));
    if (Array.isArray(found.editModes) && Array.isArray(found.selectModes)) {
      app.dispatch({
        type: 'setModes',
        editModes: EDIT_MODES.filter((mode) => found.editModes.includes(mode)), selectModes: SELECT_MODES.filter((mode) => found.selectModes.includes(mode)),
      });
    }
    if (Array.isArray(found.selectedHelices)) selectedHelices = found.selectedHelices;
    mark = localStorage.getItem(KEYS.design);
    filename = localStorage.getItem(KEYS.filename);
    isOutdated = localStorage.getItem(KEYS.outdated) !== null;
    isEdited = localStorage.getItem(KEYS.unsaved) !== null;
  } catch (error) {
    console.error('Could not read what the browser saved:', error);
    return;
  }
  if (!withDesign) return;
  let text: string | null = null;
  if (mark !== null && !/^[0-9]+$/.test(mark)) {
    // up to the beta of December 2026 the design itself was here; the next save puts it in the database
    text = mark;
  } else if (mark !== null) {
    try {
      text = await findDesign(Number(mark)) ?? null;
    } catch (error) {
      console.error('Could not read the design that the browser saved:', error);
      storage.problem = `The design saved in the browser could not be read: ${(error as Error).message}`;
    }
  }
  const file = kept && !kept.isMissing && savesToFile() ? kept.file : undefined;
  const isChanged = !!file && !!kept!.text && (!text || (!isEdited && !isOutdated && digest(kept!.text) !== file.known));
  if (!isChanged || !loadText(kept!.text!, file!.handle.name, file!.handle)) {
    // the file may be broken now
    loaded.error = null;
    if (!text) {
      link(file ?? null);
      if (kept?.isMissing && savesToFile()) loaded.error = `${kept.file.handle.name} could not be found. It may have been deleted, moved or renamed.`;
      return;
    }
    loadText(text, filename || 'design.sc');
    if (!app.state.design) return;
    if (file) link(file);
    if (isEdited || isOutdated || kept?.isMissing) markUnsaved();
    saved = present();
    stored = { count: loaded.count, isReplaced: false };
  }
  const design = app.state.design!;
  if (kept?.isMissing && savesToFile()) {
    void choose('File not found', `${kept.file.handle.name} could not be found. It may have been deleted, moved or renamed. This is the design as you edited it `
      + 'last. To keep it, save it to a file.', ['OK']);
  }
  if (isOutdated && !isChanged) storage.problem = 'This is an older version of the design: the last edits could not be saved in the browser.';
  const helices = [...design.helices.keys()].filter((idx) => selectedHelices.includes(idx));
  if (helices.length > 0) app.dispatch({ type: 'selectHelices', helices, how: 'only' });
}

/** So that reloading the page brings back the edited design instead of the example. */
function removeExampleFromUrl() {
  const url = new URL(location.href);
  if (!url.searchParams.has('example')) return;
  url.searchParams.delete('example');
  history.replaceState(history.state, '', url);
}

/** Saves from now on, as `settings.saveDesign` says. Returns a function that stops it. */
export function startSaving(): () => void {
  const stopWatching = app.subscribe(({ design }) => {
    if (settings.saveDesign === 'never' || design === saved.design) return;
    removeExampleFromUrl();
    if (settings.saveDesign !== 'onEdit') return;
    clearTimeout(timer);
    timer = setTimeout(() => void saveDesign(), DELAY);
  });
  const save = () => { if (settings.saveDesign !== 'never') void saveDesign(); };
  // writing takes a moment now, and a page that is being left may not get it done, so this is at every hiding as well
  const saveAgain = () => { if (stored?.isReplaced) saved = NOTHING; };
  const hide = () => { if (document.visibilityState !== 'hidden') return; saveAgain(); save(); };
  const leave = () => {
    saveAgain();
    save();
    // another tab may have stored its own
    if (settings.saveDesign === 'never' && opened.id !== undefined) storeFileId();
  };
  /** Only for changes by other tabs. */
  const replaced = ({ key }: StorageEvent) => {
    // the design alone doesn't tell, if the other tab saved the same one to another file
    if (stored && [KEYS.design, KEYS.filename, KEYS.file, null].some((replacedKey) => replacedKey === key)) stored = { ...stored, isReplaced: true };
  };
  window.addEventListener('pagehide', leave);
  window.addEventListener('storage', replaced);
  document.addEventListener('visibilitychange', hide);
  const stopEffects = $effect.root(() => {
    $effect(() => {
      const { editModes, selectModes, selectedHelices } = app.state;
      const text = JSON.stringify({ settings, editModes: [...editModes], selectModes: [...selectModes], selectedHelices: [...selectedHelices] });
      try { localStorage.setItem(KEYS.interface, text); } catch { /* the settings are not worth a message */ }
    });
    $effect(() => {
      // after opening or saving a file, and when the design has none anymore
      const { id } = opened;
      void opened.isBroken;
      untrack(() => {
        if (id !== undefined) removeExampleFromUrl();
        if (settings.saveDesign === 'never') storeFileId();
        else if (settings.saveDesign !== 'onExit' || id !== undefined) void saveDesign();
      });
    });
    $effect(() => {
      const { saveDesign: when, saveDesignPeriod: seconds } = settings;
      // only when these settings change, not at every edit
      untrack(() => {
        if (when === 'never') removeDesign();
        else if (when !== 'onExit') void saveDesign();
      });
      if (when !== 'periodic') return undefined;
      const interval = setInterval(() => void saveDesign(), seconds * 1000);
      return () => clearInterval(interval);
    });
  });
  return () => {
    stopWatching();
    stopEffects();
    clearTimeout(timer);
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('storage', replaced);
    document.removeEventListener('visibilitychange', hide);
  };
}

let stopSaving: (() => void) | undefined;

/** For the start of the app: opens `example`, or without one, the design saved last. Returns a function that stops saving. */
export async function start(example?: string): Promise<() => void> {
  await restore(example === undefined, example === undefined ? await keptFile() : undefined);
  if (example !== undefined) {
    await loadExample(example).catch((error: Error) => { loaded.error = `Could not load the example ${example}: ${error.message}`; });
    saved = present();
  }
  return stopSaving = startSaving();
}

/** Forgets everything saved, and opens the page again as if for the first time. */
export function reset() {
  if (!confirm('WARNING! This will reset all local settings stored in your browser, including the current design.\n\nAre you sure you want to continue?')) return;
  storage.isReset = true;
  // first, or leaving the page would save it again; and a save on its way must not write the keys again
  stopSaving?.();
  saving++;
  for (const key of Object.values(KEYS)) localStorage.removeItem(key);
  void Promise.all([removeFiles(), removeDesigns()]).catch(() => {}).then(() => location.reload());
}
