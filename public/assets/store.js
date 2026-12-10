// Cache local (IndexedDB) : lecture hors ligne et file d'attente d'ecritures.
// La base D1 reste l'unique source de verite ; ce cache ne sert qu'a
// l'affichage immediat et au mode hors connexion.

const DB_NAME = 'atlas-os-cache';
const DB_VERSION = 1;
const memory = { records: new Map(), queue: new Map(), kv: new Map() };
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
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
  async saveRecords(records) {
    for (const record of records) memory.records.set(record.id, record);
    await withStore('records', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      for (const record of records) objectStore.put(record);
      return null;
    });
  },

  async removeRecord(id) {
    memory.records.delete(id);
    await withStore('records', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      objectStore.delete(id);
      return null;
    });
  },

  async allRecords() {
    const db = await openDb();
    if (!db) return [...memory.records.values()];
    const rows = await withStore('records', 'readonly', (objectStore) => wrap(objectStore.getAll()));
    return rows || [];
  },

  async setMeta(key, value) {
    memory.kv.set(key, value);
    await withStore('kv', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      objectStore.put(value, key);
      return null;
    });
  },

  async getMeta(key, fallback = null) {
    const db = await openDb();
    if (!db) return memory.kv.has(key) ? memory.kv.get(key) : fallback;
    const value = await withStore('kv', 'readonly', (objectStore) => wrap(objectStore.get(key)));
    return value === undefined || value === null ? fallback : value;
  },

  async queueOperation(operation) {
    const key = `${operation.id}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    memory.queue.set(key, { ...operation, key });
    await withStore('queue', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      objectStore.put({ ...operation, key });
      return null;
    });
    return key;
  },

  async queuedOperations() {
    const db = await openDb();
    if (!db) return [...memory.queue.values()];
    const rows = await withStore('queue', 'readonly', (objectStore) => wrap(objectStore.getAll()));
    return rows || [];
  },

  async clearQueue(keys) {
    for (const key of keys) memory.queue.delete(key);
    await withStore('queue', 'readwrite', (objectStore) => {
      if (!objectStore) return null;
      for (const key of keys) objectStore.delete(key);
      return null;
    });
  },

  async clearAll() {
    memory.records.clear();
    memory.queue.clear();
    await withStore('records', 'readwrite', (objectStore) => objectStore && objectStore.clear());
    await withStore('queue', 'readwrite', (objectStore) => objectStore && objectStore.clear());
  }
};
