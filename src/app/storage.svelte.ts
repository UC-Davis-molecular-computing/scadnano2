// Saving the design, the modes and the settings in the browser (localStorage), so that they come back when the page is
// opened again, as in the Dart version, with these differences:
// - Saving "on every edit" waits until no edit has come for a moment, or the page is left, so that edits stay fast.
// - Choosing never to save the design also removes the one saved before. The Dart version would show that one again.
// - If the design can't be saved, usually because it is too large for the browser, the footer says so, now and when the
//   version saved before comes back.
// - With several tabs open, reloading one brings back its own design, also after another one saved. New tabs get the design
//   of the tab that saved or was left last.
// - An example opened by a link (?example=<name>) replaces the saved design only once it is edited.

import { untrack } from 'svelte';
import { EDIT_MODES } from '../state/editModes.ts';
import type { Design } from '../state/design.ts';
import { SELECT_MODES } from '../state/parts.ts';
import { writeDesign } from '../state/writeDesign.ts';
import { settings } from '../view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS, SAVE_DESIGN, type ViewSettings } from '../view/viewSettings.ts';
import { isUnsaved, loaded, loadExample, loadText, markUnsaved } from './files.svelte.ts';
import { app } from './store.svelte.ts';

/** Not the Dart version's keys, in case both are on the same site. */
const KEYS = {
  design: 'scadnano2:design', filename: 'scadnano2:filename', interface: 'scadnano2:interface',
  /** There if the saved design lacks the last edits, because saving them failed. */
  outdated: 'scadnano2:outdated',
  /** There if the saved design has edits that its file doesn't have. */
  unsaved: 'scadnano2:unsaved',
} as const;

/** How long after the last edit the design is saved, in milliseconds. */
const DELAY = 300;

class BrowserStorage {
  /** Set when the user agreed to lose everything, so that the page can be left without another question. */
  isReset = false;
  private failure: { readonly text: string; readonly count: number } | undefined = $state.raw();
  /** What went wrong with saving the design shown. */
  get problem(): string | undefined { return this.failure?.count === loaded.count ? this.failure.text : undefined; }
  set problem(text: string | undefined) { this.failure = text === undefined ? undefined : { text, count: loaded.count }; }
}
export const storage = new BrowserStorage();

interface Saved { readonly design: Design | null; readonly filename: string | null; readonly isUnsaved: boolean }
const NOTHING: Saved = { design: null, filename: null, isUnsaved: false };
const present = (): Saved => ({ design: app.state.design, filename: loaded.filename, isUnsaved: isUnsaved() });

/** What doesn't have to be saved, because it already is, or is an example nobody edited. */
let saved = NOTHING;
/**
 * The design in the browser: a version of the design this tab has, with its `loaded.count`; or was one, until another tab
 * replaced it. Undefined if it is something else.
 */
let stored: { readonly count: number; readonly isReplaced: boolean } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

function saveDesign() {
  clearTimeout(timer);
  timer = undefined;
  const now = present(), { design, filename } = now;
  if (!design || (design === saved.design && filename === saved.filename && now.isUnsaved === saved.isUnsaved)) return;
  try {
    localStorage.setItem(KEYS.design, writeDesign(design));
    localStorage.setItem(KEYS.filename, filename ?? '');
    localStorage.removeItem(KEYS.outdated);
    if (now.isUnsaved) localStorage.setItem(KEYS.unsaved, 'yes');
    else localStorage.removeItem(KEYS.unsaved);
    saved = now;
    stored = { count: loaded.count, isReplaced: false };
    storage.problem = undefined;
  } catch (error) {
    const { message } = error as Error;
    if (stored?.count === loaded.count && !stored.isReplaced) {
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

function removeDesign() {
  clearTimeout(timer);
  timer = undefined;
  saved = NOTHING;
  stored = undefined;
  storage.problem = undefined;
  try {
    for (const key of [KEYS.design, KEYS.filename, KEYS.outdated, KEYS.unsaved]) localStorage.removeItem(key);
  } catch { /* the browser allows no storage, so there is nothing in it */ }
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

/** Brings back what was saved, but not the design unless `withDesign`. */
export function restore(withDesign: boolean) {
  let text: string | null, filename: string | null, isOutdated: boolean, hasEdits: boolean, selectedHelices: readonly unknown[] = [];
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
    text = localStorage.getItem(KEYS.design);
    filename = localStorage.getItem(KEYS.filename);
    isOutdated = localStorage.getItem(KEYS.outdated) !== null;
    hasEdits = localStorage.getItem(KEYS.unsaved) !== null;
  } catch (error) {
    console.error('Could not read what the browser saved:', error);
    return;
  }
  if (!withDesign || !text) return;
  loadText(text, filename || 'design.sc');
  const { design } = app.state;
  if (!design) return;
  if (hasEdits || isOutdated) markUnsaved();
  saved = present();
  stored = { count: loaded.count, isReplaced: false };
  if (isOutdated) storage.problem = 'This is an older version of the design: the last edits could not be saved in the browser.';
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
    timer = setTimeout(saveDesign, DELAY);
  });
  const save = () => { if (settings.saveDesign !== 'never') saveDesign(); };
  const hide = () => { if (document.visibilityState === 'hidden') save(); };
  const leave = () => {
    if (stored?.isReplaced) saved = NOTHING;
    save();
  };
  /** Only for changes by other tabs. */
  const replaced = ({ key }: StorageEvent) => {
    if (stored && (key === KEYS.design || key === null)) stored = { ...stored, isReplaced: true };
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
      const { saveDesign: when, saveDesignPeriod: seconds } = settings;
      // only when these settings change, not at every edit
      untrack(() => {
        if (when === 'never') removeDesign();
        else if (when !== 'onExit') saveDesign();
      });
      if (when !== 'periodic') return undefined;
      const interval = setInterval(saveDesign, seconds * 1000);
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
  restore(example === undefined);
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
  // first, or leaving the page would save it again
  stopSaving?.();
  for (const key of Object.values(KEYS)) localStorage.removeItem(key);
  location.reload();
}
