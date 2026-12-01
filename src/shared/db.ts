// Extension-origin IndexedDB. Never import this from a content script:
// there it would open the website's database instead.
const STORES = ['profiles', 'prompts', 'drafts', 'answers'] as const;
type Store = (typeof STORES)[number];

let opened: Promise<IDBDatabase> | undefined;

function open() {
  return (opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('formmate', 2);
    req.onupgradeneeded = () => {
      // only adds what is missing, so existing profiles survive an update
      for (const name of STORES) {
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      // let a newer version of the extension upgrade the database
      req.result.onversionchange = () => {
        req.result.close();
        opened = undefined;
      };
      resolve(req.result);
    };
    req.onerror = () => {
      opened = undefined;
      reject(req.error);
    };
  }));
}

async function run<T>(store: Store, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest) {
  const tx = (await open()).transaction(store, mode);
  const req = op(tx.objectStore(store));
  return new Promise<T>((resolve, reject) => {
    // resolve on commit, not on request success, so a "saved" write is really saved
    tx.oncomplete = () => resolve(req.result as T);
    tx.onabort = () => reject(tx.error);
  });
}

export const get = <T>(store: Store, id: string) => run<T | undefined>(store, 'readonly', (s) => s.get(id));
export const getAll = <T>(store: Store) => run<T[]>(store, 'readonly', (s) => s.getAll());
export const put = (store: Store, value: object) => run(store, 'readwrite', (s) => s.put(value));
export const remove = (store: Store, id: string) => run(store, 'readwrite', (s) => s.delete(id));
export const clear = (store: Store) => run(store, 'readwrite', (s) => s.clear());
