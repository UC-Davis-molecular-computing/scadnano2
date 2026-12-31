// The part of the browser's File System API that TypeScript doesn't know, and keeping the handles of files from one visit of
// the page to the next. Only IndexedDB can store handles.

type Mode = { readonly mode: 'read' | 'readwrite' };
interface PickerOptions {
  readonly types?: readonly { readonly description: string; readonly accept: Readonly<Record<string, readonly string[]>> }[];
  readonly suggestedName?: string;
  readonly startIn?: FileSystemHandle;
}
declare global {
  interface Window {
    showOpenFilePicker?: (options: PickerOptions) => Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?: (options: PickerOptions) => Promise<FileSystemFileHandle>;
    /** Chrome and Edge, since version 133. */
    FileSystemObserver?: new (callback: () => void) => { observe(handle: FileSystemHandle): Promise<void>; disconnect(): void };
  }
  interface FileSystemHandle {
    queryPermission(mode: Mode): Promise<PermissionState>;
    requestPermission(mode: Mode): Promise<PermissionState>;
  }
  interface DataTransferItem { getAsFileSystemHandle?(): Promise<FileSystemHandle | null> }
}

/** A file on the user's disk. */
export interface DiskFile {
  readonly handle: FileSystemFileHandle;
  /** The digest of its text when scadnano last read or wrote it, to tell whether something else changed it since. */
  readonly known: string;
}

/** Whether the browser can save to files, and not only download. Read each time, because tests replace it. */
export const canSaveToFiles = (): boolean => !!window.showOpenFilePicker && !!window.showSaveFilePicker;

/** The options of the file dialogs. The type is made up, because the browser would add the endings of one that it knows. */
export const fileTypes = (extensions: readonly string[]): PickerOptions['types'] =>
  [{ description: 'Designs', accept: { 'application/x-scadnano': extensions } }];

/** Two different texts have the same one only by a chance of about 1 in 2^64. */
export function digest(text: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x85ebca6b);
    b ^= b >>> 15;
  }
  return `${text.length}:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`;
}

/** What happened if the browser gave no access to a file. */
export const isNotFound = (error: unknown): boolean => (error as Error).name === 'NotFoundError';
export const isCanceled = (error: unknown): boolean => (error as Error).name === 'AbortError';
export const isNotAllowed = (error: unknown): boolean => (error as Error).name === 'NotAllowedError';

const STORE = 'files';
/** How many are kept. Each save or change of a file adds one, and other tabs may still use older ones. */
const KEPT = 1000;

const result = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const opening = indexedDB.open('scadnano2');
  opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE, { autoIncrement: true }); };
  const db = await result(opening);
  try { return await use(db.transaction(STORE, mode).objectStore(STORE)); } finally { db.close(); }
}

/** Stores a file under a number of its own, so that no tab changes what another one stored. */
export const storeFile = (file: DiskFile): Promise<number> => withStore('readwrite', async (store) => {
  const id = await result(store.add(file)) as number;
  if (id > KEPT) store.delete(IDBKeyRange.upperBound(id - KEPT));
  return id;
});
export const findFile = (id: number): Promise<DiskFile | undefined> => withStore('readonly', (store) => result(store.get(id)));
export const removeFiles = (): Promise<void> => withStore('readwrite', async (store) => { await result(store.clear()); });
