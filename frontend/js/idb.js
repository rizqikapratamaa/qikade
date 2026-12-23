// Tiny IndexedDB key/value store. Best effort: every call resolves (to undefined on failure),
// so a browser with storage disabled still plays, it just loses the offline safety net.

const DB_NAME = "qikade";
const STORE = "sram";
let dbPromise = null;

function open() {
  dbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function tx(mode, fn) {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = t.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export const idbGet = (key) => tx("readonly", (s) => s.get(key));
export const idbPut = (key, value) => tx("readwrite", (s) => s.put(value, key));
export const idbDelete = (key) => tx("readwrite", (s) => s.delete(key));

/**
 * Read, change and store one value in a single transaction. Unlike the calls above it reports
 * failure: true only once the new value is stored, false if this browser could not store it.
 */
export async function idbUpdate(key, change) {
  const db = await open();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const t = db.transaction(STORE, "readwrite");
      const s = t.objectStore(STORE);
      const read = s.get(key);
      read.onsuccess = () => s.put(change(read.result), key);
      t.oncomplete = () => resolve(true);
      t.onerror = t.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
