/**
 * Tiny key-value store on IndexedDB (structured-clone values, no 5 MB quota),
 * with a localStorage fallback when IndexedDB is unavailable (private mode,
 * old browsers, tests).
 */
const DB_NAME = "wire";
const STORE = "kv";

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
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

export async function kvGet(key: string): Promise<unknown | undefined> {
  const db = await openDb();
  if (db) {
    try {
      return await new Promise<unknown | undefined>((resolve, reject) => {
        const req = db
          .transaction(STORE, "readonly")
          .objectStore(STORE)
          .get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch {
      /* fall through to localStorage */
    }
  }
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Reads a pre-IndexedDB value written by older versions of Wire. */
export function legacyLocalStorageGet(key: string): unknown | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function legacyLocalStorageRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Resolves true when the value was persisted to IndexedDB, false when only the fallback was used. */
export async function kvSet(key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  }
  localStorage.setItem(key, JSON.stringify(value));
  return false;
}
