// Comptes ATLAS OS : plusieurs comptes par navigateur, chacun avec ses propres données.
// Mode local  : le mot de passe est vérifié ici, en PBKDF2-SHA256 (210 000 itérations).
// Mode serveur : le mot de passe est vérifié par l'API ; cet appareil ne conserve que
//                les adresses déjà utilisées, pour changer de compte en un geste.

const ACCOUNTS_DB = 'atlas-os-accounts';
const ACCOUNTS_VERSION = 1;
const SESSION_KEY = 'atlas.session.v1';
const ITERATIONS = 210000;
const MIN_PASSWORD = 12;
const MAX_ACCOUNTS = 12;
const LEGACY_DB = 'atlas-os-cache';

export class AccountError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/* ---------- Stockage ---------- */
const memoryAccounts = new Map();

const safeStorage = (() => {
  try {
    const ls = globalThis.localStorage;
    const probe = '__atlas_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    };
  }
})();

function openDbNamed(name, version, stores) {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of stores) {
        if (!db.objectStoreNames.contains(store.name)) {
          db.createObjectStore(store.name, store.options || undefined);
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(db, name, mode, fn) {
  if (!db) return fn(null);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const objectStore = tx.objectStore(name);
    let result;
    try {
      result = fn(objectStore);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}

let accountsDbPromise = null;
function accountsDb() {
  if (!accountsDbPromise) {
    accountsDbPromise = openDbNamed(ACCOUNTS_DB, ACCOUNTS_VERSION, [
      { name: 'accounts', options: { keyPath: 'email' } }
    ]);
  }
  return accountsDbPromise;
}

async function readAllAccounts() {
  const db = await accountsDb();
  if (!db) return [...memoryAccounts.values()];
  const rows = await withStore(db, 'accounts', 'readonly', (objectStore) => wrap(objectStore.getAll()));
  return rows || [];
}

async function readAccount(email) {
  const db = await accountsDb();
  if (!db) return memoryAccounts.get(email) || null;
  const row = await withStore(db, 'accounts', 'readonly', (objectStore) => wrap(objectStore.get(email)));
  return row || null;
}

async function writeAccount(record) {
  const db = await accountsDb();
  if (!db) {
    memoryAccounts.set(record.email, record);
    return record;
  }
  await withStore(db, 'accounts', 'readwrite', (objectStore) => {
    objectStore.put(record);
    return null;
  });
  return record;
}

async function removeAccountRecord(email) {
  const db = await accountsDb();
  if (!db) {
    memoryAccounts.delete(email);
    return;
  }
  await withStore(db, 'accounts', 'readwrite', (objectStore) => {
    objectStore.delete(email);
    return null;
  });
}

function readSession() {
  try {
    const raw = safeStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value || typeof value.email !== 'string') return null;
    return value;
  } catch {
    return null;
  }
}

function writeSession(email) {
  safeStorage.setItem(SESSION_KEY, JSON.stringify({ email, at: Date.now() }));
}

function clearSession() {
  safeStorage.removeItem(SESSION_KEY);
}

/* ---------- Cryptographie ---------- */
function toBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function derive(password, salt, iterations) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    256
  );
  return new Uint8Array(bits);
}

export function validateEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 254) {
    throw new AccountError(400, 'invalid_email', 'Adresse e-mail invalide.');
  }
  return email;
}

export function validatePassword(password) {
  const value = String(password || '');
  if (value.length < MIN_PASSWORD) {
    throw new AccountError(400, 'weak_password', 'Le mot de passe doit contenir au moins ' + MIN_PASSWORD + ' caractères.');
  }
  if (value.length > 200) {
    throw new AccountError(400, 'weak_password', 'Mot de passe trop long (200 caractères maximum).');
  }
  return value;
}

/* ---------- Migration de l'ancienne base mono-compte ---------- */
export async function migrateLegacyData(namespace) {
  const legacy = await openDbNamed(LEGACY_DB, 1, [
    { name: 'records', options: { keyPath: 'id' } },
    { name: 'queue', options: { keyPath: 'key' } },
    { name: 'kv' }
  ]);
  if (!legacy) return 0;
  let rows = [];
  try {
    rows = (await withStore(legacy, 'records', 'readonly', (objectStore) => wrap(objectStore.getAll()))) || [];
  } catch {
    rows = [];
  }
  if (rows.length === 0) return 0;
  const target = await openDbNamed('atlas-os-cache::' + namespace, 1, [
    { name: 'records', options: { keyPath: 'id' } },
    { name: 'queue', options: { keyPath: 'key' } },
    { name: 'kv' }
  ]);
  if (!target) return 0;
  const existing = (await withStore(target, 'records', 'readonly', (objectStore) => wrap(objectStore.getAll()))) || [];
  if (existing.length > 0) return 0;
  await withStore(target, 'records', 'readwrite', (objectStore) => {
    for (const row of rows) objectStore.put(row);
    return null;
  });
  return rows.length;
}

/* ---------- API ---------- */
export const accounts = {
  mode: 'local',

  setMode(mode) {
    this.mode = mode === 'server' ? 'server' : 'local';
  },

  namespaceFor(email) {
    return 'u-' + validateEmail(email).replace(/[^a-z0-9]+/g, '-');
  },

  async count() {
    return (await readAllAccounts()).length;
  },

  async list() {
    const rows = await readAllAccounts();
    return rows
      .map((row) => ({
        email: row.email,
        name: row.name || '',
        createdAt: row.createdAt || 0,
        lastUsedAt: row.lastUsedAt || 0,
        mode: row.mode || 'local',
        hasPassword: Boolean(row.hash)
      }))
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt || a.email.localeCompare(b.email));
  },

  async current() {
    const session = readSession();
    if (!session) return null;
    const record = await readAccount(session.email);
    if (!record) {
      clearSession();
      return null;
    }
    return { email: record.email, name: record.name || '', mode: record.mode || 'local' };
  },

  async register({ email, password, name }) {
    const address = validateEmail(email);
    validatePassword(password);
    const all = await readAllAccounts();
    if (all.some((row) => row.email === address)) {
      throw new AccountError(409, 'account_exists', 'Un compte utilise déjà cette adresse sur cet appareil.');
    }
    if (all.length >= MAX_ACCOUNTS) {
      throw new AccountError(400, 'too_many_accounts', 'Cet appareil héberge déjà ' + MAX_ACCOUNTS + ' comptes.');
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const derived = await derive(password, salt, ITERATIONS);
    const record = {
      email: address,
      name: String(name || '').slice(0, 80),
      mode: 'local',
      iterations: ITERATIONS,
      salt: toBase64(salt),
      hash: toBase64(derived),
      createdAt: Date.now(),
      lastUsedAt: Date.now()
    };
    await writeAccount(record);
    writeSession(address);
    let migrated = 0;
    if (all.length === 0) {
      try {
        migrated = await migrateLegacyData(this.namespaceFor(address));
      } catch {
        migrated = 0;
      }
    }
    return { user: { email: record.email, name: record.name }, migrated };
  },

  async login({ email, password }) {
    const address = validateEmail(email);
    const record = await readAccount(address);
    const value = String(password || '');
    if (!record || !record.hash) {
      throw new AccountError(401, 'bad_credentials', 'Adresse ou mot de passe incorrect.');
    }
    const salt = fromBase64(record.salt);
    const expected = fromBase64(record.hash);
    const actual = await derive(value, salt, Number(record.iterations) || ITERATIONS);
    if (actual.length !== expected.length) {
      throw new AccountError(401, 'bad_credentials', 'Adresse ou mot de passe incorrect.');
    }
    let diff = 0;
    for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i];
    if (diff !== 0) {
      throw new AccountError(401, 'bad_credentials', 'Adresse ou mot de passe incorrect.');
    }
    const next = { ...record, lastUsedAt: Date.now() };
    await writeAccount(next);
    writeSession(address);
    return { user: { email: next.email, name: next.name || '' } };
  },

  async remember({ email, name }) {
    const address = validateEmail(email);
    const existing = await readAccount(address);
    const record = {
      email: address,
      name: String(name || existing?.name || '').slice(0, 80),
      mode: 'server',
      createdAt: existing?.createdAt || Date.now(),
      lastUsedAt: Date.now()
    };
    await writeAccount(record);
    writeSession(address);
    return record;
  },

  async touch(email) {
    const address = validateEmail(email);
    const record = await readAccount(address);
    if (!record) return;
    await writeAccount({ ...record, lastUsedAt: Date.now() });
  },

  async logout() {
    clearSession();
  },

  async changePassword({ email, current, next }) {
    const address = validateEmail(email);
    validatePassword(next);
    const record = await readAccount(address);
    if (!record || !record.hash) {
      throw new AccountError(400, 'local_mode', 'Le mot de passe de ce compte est géré côté serveur.');
    }
    const salt = fromBase64(record.salt);
    const expected = fromBase64(record.hash);
    const actual = await derive(String(current || ''), salt, Number(record.iterations) || ITERATIONS);
    let diff = actual.length === expected.length ? 0 : 1;
    for (let i = 0; i < actual.length && actual.length === expected.length; i += 1) diff |= actual[i] ^ expected[i];
    if (diff !== 0) {
      throw new AccountError(401, 'bad_credentials', 'Mot de passe actuel incorrect.');
    }
    const newSalt = crypto.getRandomValues(new Uint8Array(16));
    const derived = await derive(String(next), newSalt, ITERATIONS);
    await writeAccount({
      ...record,
      salt: toBase64(newSalt),
      hash: toBase64(derived),
      iterations: ITERATIONS,
      lastUsedAt: Date.now()
    });
    return { ok: true };
  },

  async forget({ email, password }) {
    const address = validateEmail(email);
    const record = await readAccount(address);
    if (!record) return { ok: true };
    if (record.hash) {
      const actual = await derive(String(password || ''), fromBase64(record.salt), Number(record.iterations) || ITERATIONS);
      const expected = fromBase64(record.hash);
      let diff = actual.length === expected.length ? 0 : 1;
      for (let i = 0; i < actual.length && actual.length === expected.length; i += 1) diff |= actual[i] ^ expected[i];
      if (diff !== 0) throw new AccountError(401, 'bad_credentials', 'Mot de passe incorrect.');
    }
    const namespace = this.namespaceFor(address);
    await removeAccountRecord(address);
    if (typeof indexedDB !== 'undefined') {
      try {
        indexedDB.deleteDatabase('atlas-os-cache::' + namespace);
      } catch {
        // la base sera ignorée, le compte n'existe plus
      }
    }
    if ((readSession() || {}).email === address) clearSession();
    return { ok: true };
  }
};

export default accounts;
