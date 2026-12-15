// Mode local : utilise quand aucune API n'est joignable (hebergement statique).
// Les comptes sont geres sur l'appareil (voir accounts.js) et chaque compte
// dispose de sa propre base IndexedDB : changer de compte ne melange rien.
import { store } from './store.js';
import { accounts, validateEmail, validatePassword } from './accounts.js';

export class LocalError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const LIMIT = 500;
let cache = null;

export function resetCache() {
  cache = null;
}

async function requireSession() {
  const current = await accounts.current();
  if (!current) throw new LocalError(401, 'unauthenticated', 'Connexion requise.');
  return current;
}

async function records() {
  await requireSession();
  if (!cache) {
    cache = new Map();
    for (const rec of await store.allRecords()) cache.set(rec.id, rec);
  }
  return cache;
}

function sortRecords(list) {
  return list.sort((a, b) => a.updatedAt - b.updatedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function parseCursor(value) {
  if (!value || typeof value !== 'string') return { updatedAt: 0, id: '' };
  const index = value.indexOf(':');
  if (index === -1) return { updatedAt: 0, id: '' };
  const updatedAt = Number(value.slice(0, index));
  if (!Number.isFinite(updatedAt) || updatedAt < 0) return { updatedAt: 0, id: '' };
  return { updatedAt, id: value.slice(index + 1) };
}

async function persistRecord(rec) {
  (await records()).set(rec.id, rec);
  await store.saveRecords([rec]);
  return rec;
}

async function readBackups() {
  return (await store.getMeta('backups', [])) || [];
}

async function writeBackups(list) {
  await store.setMeta('backups', list.slice(0, 10));
}

function newId() {
  const stamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return 'loc-' + stamp + random;
}

async function openAccountSession(account) {
  store.setNamespace(accounts.namespaceFor(account.email));
  resetCache();
  await accounts.touch(account.email);
}

export const localApi = {
  async health() {
    return {
      ok: true,
      mode: 'local',
      setupRequired: (await accounts.count()) === 0,
      configured: { ai: false, database: false }
    };
  },

  async setup(data) {
    const result = await accounts.register({
      email: data?.email,
      password: data?.password,
      name: data?.name
    });
    await openAccountSession({ email: result.user.email, name: result.user.name });
    return { ok: true, user: result.user, migrated: result.migrated || 0 };
  },

  async register(data) {
    const result = await accounts.register({
      email: data?.email,
      password: data?.password,
      name: data?.name
    });
    await openAccountSession({ email: result.user.email, name: result.user.name });
    return { ok: true, user: result.user, migrated: result.migrated || 0 };
  },

  async login(data) {
    const result = await accounts.login({ email: data?.email, password: data?.password });
    await openAccountSession(result.user);
    return { ok: true, user: result.user };
  },

  async logout() {
    await accounts.logout();
    resetCache();
    store.setNamespace(null);
    return null;
  },

  async me() {
    const current = await requireSession();
    return { ok: true, user: { email: current.email, name: current.name } };
  },

  async pull(since) {
    const cursor = parseCursor(since);
    const all = sortRecords([...((await records()).values())]);
    const rows = all.filter((rec) => rec.updatedAt > cursor.updatedAt || (rec.updatedAt === cursor.updatedAt && rec.id > cursor.id));
    const page = rows.slice(0, LIMIT);
    const last = page[page.length - 1];
    return {
      ok: true,
      records: page,
      hasMore: rows.length > LIMIT,
      cursor: last ? last.updatedAt + ':' + last.id : (since || '0:'),
      serverTime: Date.now()
    };
  },

  async put(id, input) {
    const data = input && input.data;
    const type = input && input.type;
    if (!id || typeof id !== 'string') throw new LocalError(400, 'invalid_id', 'Identifiant invalide.');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new LocalError(400, 'invalid_data', 'Donnees invalides.');
    const current = (await records()).get(id);
    const baseRev = input && Number.isInteger(input.baseRev) ? input.baseRev : null;
    const force = Boolean(input && input.force);
    if (current && !current.deleted && baseRev !== null && baseRev !== current.rev && !force) {
      throw new LocalError(409, 'conflict', 'Cet element a change sur cet appareil. Rechargez avant de reessayer.');
    }
    const rec = {
      id,
      type,
      data,
      rev: current ? current.rev + 1 : 1,
      updatedAt: Date.now(),
      deleted: false
    };
    return { ok: true, record: await persistRecord(rec) };
  },

  async remove(id, rev) {
    const current = (await records()).get(id);
    if (!current) return { ok: true, record: null };
    if (Number.isInteger(rev) && rev !== current.rev) {
      throw new LocalError(409, 'conflict', 'Suppression refusee : element modifie entre-temps.');
    }
    const rec = { ...current, rev: current.rev + 1, updatedAt: Date.now(), deleted: true };
    return { ok: true, record: await persistRecord(rec) };
  },

  async bulk(items) {
    const conflicts = [];
    for (const item of items || []) {
      try {
        await this.put(item.id, item);
      } catch (error) {
        conflicts.push({ id: item.id, code: error.code || 'error' });
      }
    }
    return { ok: true, applied: (items || []).length - conflicts.length, conflicts };
  },

  async stats() {
    const counts = {};
    let total = 0;
    for (const rec of (await records()).values()) {
      if (rec.deleted) continue;
      counts[rec.type] = (counts[rec.type] || 0) + 1;
      total += 1;
    }
    return { ok: true, counts, total };
  },

  async exportAll() {
    const list = [...(await records()).values()].filter((rec) => !rec.deleted);
    return { ok: true, version: 2, mode: 'local', exportedAt: new Date().toISOString(), records: list };
  },

  async importData(payload, mode) {
    const list = Array.isArray(payload) ? payload : payload && Array.isArray(payload.records) ? payload.records : null;
    if (!list) throw new LocalError(400, 'invalid_payload', 'Format d import invalide.');
    if (mode === 'replace') {
      await store.clearAll();
      resetCache();
    }
    let imported = 0;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(item.id) ? item.id : newId();
      const data = item.data && typeof item.data === 'object' ? item.data : item;
      const current = (await records()).get(id);
      await persistRecord({
        id,
        type: item.type || 'note',
        data,
        rev: current ? current.rev + 1 : 1,
        updatedAt: Date.now(),
        deleted: false
      });
      imported += 1;
    }
    return { ok: true, imported, mode: mode === 'replace' ? 'replace' : 'merge', backupId: null };
  },

  async backups() {
    const list = await readBackups();
    return { ok: true, backups: list.map((b) => ({ id: b.id, label: b.label, createdAt: b.createdAt, count: b.records.length })) };
  },

  async createBackup() {
    const list = await readBackups();
    const snapshot = [...(await records()).values()].filter((rec) => !rec.deleted);
    const backup = { id: newId(), label: 'Sauvegarde locale', createdAt: Date.now(), records: snapshot };
    list.unshift(backup);
    await writeBackups(list);
    return { ok: true, backup: { id: backup.id, label: backup.label, createdAt: backup.createdAt, count: snapshot.length } };
  },

  async restoreBackup(id) {
    const list = await readBackups();
    const backup = list.find((b) => b.id === id);
    if (!backup) throw new LocalError(404, 'not_found', 'Sauvegarde introuvable.');
    await store.clearAll();
    resetCache();
    for (const rec of backup.records) await persistRecord({ ...rec, updatedAt: Date.now() });
    return { ok: true, restored: backup.records.length };
  },

  async deleteBackup(id) {
    const list = await readBackups();
    await writeBackups(list.filter((b) => b.id !== id));
    return { ok: true };
  },

  async sessions() {
    const since = (await store.getMeta('localSince', null)) || Date.now();
    await store.setMeta('localSince', since);
    return { ok: true, sessions: [{ id: 'appareil', current: true, createdAt: since, userAgent: 'Cet appareil', ip: '—' }] };
  },

  async revokeSessions() {
    return { ok: true, revoked: 0 };
  },

  async changePassword(data) {
    const current = await requireSession();
    await accounts.changePassword({
      email: current.email,
      current: data?.current,
      next: data?.next
    });
    return { ok: true };
  },

  async aiStatus() {
    return { ok: true, configured: false, model: '' };
  },

  async aiChat() {
    throw new LocalError(501, 'ai_not_configured', 'Assistant IA non configure : ajoutez une cle cote serveur pour l activer.');
  }
};

export { validateEmail, validatePassword };
