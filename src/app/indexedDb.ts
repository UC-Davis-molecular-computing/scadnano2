// The browser's own database, where the design and the handles of the opened files are kept.
//
// The design is not in localStorage, which holds only about 5 MB for a site (10 MB in Chrome, which counts two bytes a
// letter): a design of a few hundred thousand bases is larger than that, and the Dart version loses every edit of such a
// design without a word. A browser gives this database a share of the free disk instead, usually gigabytes.
//
// Each save writes a record of its own, and the older ones are deleted, so that no tab changes what another one is
// reading. Which record the design of the last visit is in, is in localStorage (`storage.svelte.ts`), which is also how
// the other tabs hear of it: a database has no event for that.

const NAME = 'scadnano2';
/** Version 1 had the files alone. */
const VERSION = 2;
const STORES = ['files', 'designs'] as const;
type Store = typeof STORES[number];

/** How many designs are kept. The newest is the one that comes back; the others are only on their way out. */
const KEPT = 3;

export const result = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** Does something with one of the stores, and waits for what is written to be in the database. */
export async function withStore<T>(name: Store, mode: IDBTransactionMode, use: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const opening = indexedDB.open(NAME, VERSION);
  opening.onupgradeneeded = () => {
    const db = opening.result;
    for (const store of STORES) if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { autoIncrement: true });
  };
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error('The browser does not allow its storage.'));
    // only while a tab from before this version is in the middle of using the database, which takes a moment
    opening.onblocked = () => {
      reject(new Error('Another tab of scadnano is using an older version of the storage. Close it, then reload this page.'));
      // the database may still be opened later, and would then be left open, which blocks the next version
      opening.onsuccess = () => opening.result.close();
    };
  });
  try {
    const transaction = db.transaction(name, mode);
    const written = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('The browser stopped the saving.'));
    });
    // a request that fails aborts the transaction as well, and its error is the one to tell about
    written.catch(() => { /* the caller hears of it through the request that failed */ });
    const value = await use(transaction.objectStore(name));
    if (mode === 'readwrite') await written;
    return value;
  } finally {
    db.close();
  }
}

/** Puts the design in a record of its own, and gives its number. */
export const storeDesign = (text: string): Promise<number> => withStore('designs', 'readwrite', async (store) => {
  const id = await result(store.add(text)) as number;
  if (id > KEPT) store.delete(IDBKeyRange.upperBound(id - KEPT));
  return id;
});

/** The design of that record, or undefined if it is not there anymore. */
export const findDesign = (id: number): Promise<string | undefined> =>
  withStore('designs', 'readonly', (store) => result(store.get(id)) as Promise<string | undefined>);

export const removeDesigns = (): Promise<void> => withStore('designs', 'readwrite', async (store) => { await result(store.clear()); });
