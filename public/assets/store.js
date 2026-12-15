// Cache local (IndexedDB) : lecture hors ligne et file d'attente d'écritures.
// La base reste l'unique source de verite ; ce cache ne sert qu'a l'affichage
// immediat, au mode hors connexion et au cloisonnement par compte.
//
// Chaque compte dispose de sa propre base : "atlas-os-cache::u-<email>".
// Les donnees d'un compte ne sont donc jamais visibles depuis un autre compte.

const BASE_DB_NAME = 'atlas-os-cache';
const DB_VERSION = 1;
const STORES = [
  { name: 'records', options: { keyPath: 'id' } },
  { name: 'queue', options: { keyPath: 'key' } },
  { name: 'kv' }
];

let namespace = null;
let dbPromise = null;
const memoryByNamespace = new Map();

function bucket() {
  const key = namespace || '';
  if (!memoryByNamespace.has(key)) {
    memoryByNamespace.set(key, { records: new Map(), queue: new Map(), kv: new Map() });
  }
  return memoryByNamespace.get(key);
}

export function currentNamespace() {
  return namespace;
}

function dbName() {
  return namespace ? BASE_DB_NAME + '::' + namespace : BASE_DB_NAME;
}

function openDb() {
  if (dbPromise) return dbPromise;
  const name = dbName();
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const request = indexedDB.open(name, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store.name)) {
          db.createObjectStore(store.name, store.options || undefined);
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
  return dbPromise;
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(name, mode, fn) {
  const db = await openDb();
  if (!db) return fn(null);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const store = tx.objectStore(name);
    let result;
    try {
      result = fn(store);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}

export const store = {
  // Change de compte : seule la base du compte visé est désormais utilisée.
  setNamespace(next) {
    const value = next ? String(next) : null;
    if (value === namespace) return;
    namespace = value;
    dbPromise = null;
  },

  currentNamespace() {
    return namespace;
  },

  async saveRecords(records) {
    for (const record of records) bucket().records.set(record.id, record);
    await withStore('records', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      for (const record of records) objectStore.put(record);
      return null;
    });
  },

  async removeRecord(id) {
    bucket().records.delete(id);
    await withStore('records', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      objectStore.delete(id);
      return null;
    });
  },

  async allRecords() {
    const db = await openDb();
    if (!db) return [...bucket().records.values()];
    const rows = await withStore('records', 'readonly', (objectStore) => wrap(objectStore.getAll()));
    return rows || [];
  },

  async setMeta(key, value) {
    bucket().kv.set(key, value);
    await withStore('kv', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      objectStore.put(value, key);
      return null;
    });
  },

  async getMeta(key, fallback = null) {
    const db = await openDb();
    if (!db) return bucket().kv.has(key) ? bucket().kv.get(key) : fallback;
    const value = await withStore('kv', 'readonly', (objectStore) => wrap(objectStore.get(key)));
    return value === undefined || value === null ? fallback : value;
  },

  async queueOperation(operation) {
    const key = operation.id + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 8);
    bucket().queue.set(key, { ...operation, key });
    await withStore('queue', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      objectStore.put({ ...operation, key });
      return null;
    });
    return key;
  },

  async queuedOperations() {
    const db = await openDb();
    if (!db) return [...bucket().queue.values()];
    const rows = await withStore('queue', 'readonly', (objectStore) => wrap(objectStore.getAll()));
    return rows || [];
  },

  async clearQueue(keys) {
    for (const key of keys) bucket().queue.delete(key);
    await withStore('queue', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      for (const key of keys) objectStore.delete(key);
      return null;
    });
  },

  // Vide uniquement le compte courant (import "remplacer").
  async clearAll() {
    const current = bucket();
    current.records.clear();
    current.queue.clear();
    await withStore('records', 'readwrite', (objectStore) => objectStore && objectStore.clear());
    await withStore('queue', 'readwrite', (objectStore) => objectStore && objectStore.clear());
  },

  // Supprime définitivement les données d'un compte (action explicite).
  async dropNamespace(target) {
    const name = BASE_DB_NAME + '::' + target;
    if (namespace === target) {
      namespace = null;
      dbPromise = null;
      memory = { records: new Map(), queue: new Map(), kv: new Map() };
    }
    if (typeof indexedDB === 'undefined') return;
    await new Promise((resolve) => {
      try {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  }
};
