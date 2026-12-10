// Modele de donnees et moteur de synchronisation.
// Chaque enregistrement appartient a un utilisateur et porte une revision.
// Le curseur de synchronisation est un couple (updated_at, id) strictement
// croissant, ce qui permet un "pull incremental" sans trou ni doublon.

import { HttpError, newId, nowMs } from './http.js';

export const RECORD_TYPES = new Set(['project', 'task', 'note', 'settings', 'profile', 'metric', 'event']);
export const MAX_RECORD_BYTES = 96 * 1024;
export const MAX_BULK_ITEMS = 200;

const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;

export function validateRecordId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new HttpError(400, 'invalid_id', 'Identifiant d enregistrement invalide.');
  }
  return id;
}

export function validateType(type) {
  if (typeof type !== 'string' || !RECORD_TYPES.has(type)) {
    throw new HttpError(400, 'invalid_type', 'Type d enregistrement inconnu.');
  }
  return type;
}

export function validateData(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'invalid_data', 'Les donnees doivent etre un objet JSON.');
  }
  let serialized;
  try {
    serialized = JSON.stringify(data);
  } catch {
    throw new HttpError(400, 'invalid_data', 'Donnees non serialisables.');
  }
  if (serialized.length > MAX_RECORD_BYTES) {
    throw new HttpError(413, 'record_too_large', 'Enregistrement trop volumineux.');
  }
  return serialized;
}

export function validateRecordInput(input) {
  if (!input || typeof input !== 'object') {
    throw new HttpError(400, 'invalid_record', 'Enregistrement invalide.');
  }
  const id = validateRecordId(input.id);
  const type = validateType(input.type);
  const serialized = validateData(input.data);
  const baseRev = Number.isInteger(input.baseRev) && input.baseRev >= 0 ? input.baseRev : null;
  return { id, type, data: serialized, baseRev };
}

export function toClientRecord(row) {
  let data = {};
  try {
    data = JSON.parse(row.data);
  } catch {
    data = {};
  }
  return {
    id: row.id,
    type: row.type,
    data,
    rev: Number(row.rev),
    updatedAt: Number(row.updated_at),
    deleted: Number(row.deleted) === 1
  };
}

function encodeCursor(updatedAt, id) {
  return `${updatedAt}:${id}`;
}

export function parseCursor(value) {
  if (!value || typeof value !== 'string') return { updatedAt: 0, id: '' };
  const index = value.indexOf(':');
  if (index === -1) return { updatedAt: 0, id: '' };
  const updatedAt = Number(value.slice(0, index));
  const id = value.slice(index + 1);
  if (!Number.isFinite(updatedAt) || updatedAt < 0) return { updatedAt: 0, id: '' };
  return { updatedAt, id };
}

export async function pullRecords(db, userId, { since, type, limit = 500 } = {}) {
  const cursor = parseCursor(since);
  const max = Math.min(Math.max(Number(limit) || 500, 1), 1000);
  const params = [userId, cursor.updatedAt, cursor.updatedAt, cursor.id];
  let sql = `SELECT id, type, data, rev, updated_at, deleted
               FROM records
              WHERE user_id = ?
                AND (updated_at > ? OR (updated_at = ? AND id > ?))`;
  if (type) {
    validateType(type);
    sql += ' AND type = ?';
    params.push(type);
  }
  sql += ' ORDER BY updated_at ASC, id ASC LIMIT ?';
  params.push(max + 1);
  const { results } = await db.prepare(sql).bind(...params).all();
  const rows = results || [];
  const hasMore = rows.length > max;
  const page = hasMore ? rows.slice(0, max) : rows;
  const last = page[page.length - 1];
  return {
    records: page.map(toClientRecord),
    hasMore,
    cursor: last ? encodeCursor(Number(last.updated_at), last.id) : (since || '0:'),
    serverTime: nowMs()
  };
}

export async function countRecords(db, userId) {
  const { results } = await db
    .prepare('SELECT type, COUNT(*) AS n FROM records WHERE user_id = ? AND deleted = 0 GROUP BY type')
    .bind(userId)
    .all();
  const counts = {};
  let total = 0;
  for (const row of results || []) {
    counts[row.type] = Number(row.n);
    total += Number(row.n);
  }
  const deletedRow = await db
    .prepare('SELECT COUNT(*) AS n FROM records WHERE user_id = ? AND deleted = 1')
    .bind(userId)
    .first();
  return { total, counts, deleted: Number(deletedRow?.n || 0) };
}

export async function writeRecord(db, userId, { id, type, data, baseRev, force = false }) {
  const existing = await db
    .prepare('SELECT id, type, data, rev, updated_at, deleted FROM records WHERE user_id = ? AND id = ?')
    .bind(userId, id)
    .first();

  if (existing && !force) {
    const currentRev = Number(existing.rev);
    if (baseRev !== null && baseRev !== currentRev) {
      throw new HttpError(409, 'conflict', 'Enregistrement modifie sur un autre appareil.', {
        'x-atlas-conflict': '1'
      });
    }
    if (baseRev === null && Number(existing.deleted) === 0) {
      throw new HttpError(409, 'conflict', 'Enregistrement deja existant.');
    }
  }

  const now = nowMs();
  if (existing) {
    const rev = Number(existing.rev) + 1;
    const updatedAt = Math.max(now, Number(existing.updated_at) + 1);
    await db
      .prepare('UPDATE records SET type = ?, data = ?, rev = ?, updated_at = ?, deleted = 0 WHERE user_id = ? AND id = ?')
      .bind(type, data, rev, updatedAt, userId, id)
      .run();
    return { id, type, rev, updatedAt, created: false };
  }

  const updatedAt = now;
  await db
    .prepare('INSERT INTO records (id, user_id, type, data, rev, updated_at, deleted) VALUES (?, ?, ?, ?, 1, ?, 0)')
    .bind(id, userId, type, data, updatedAt)
    .run();
  return { id, type, rev: 1, updatedAt, created: true };
}

export async function deleteRecord(db, userId, id, rev) {
  validateRecordId(id);
  const existing = await db
    .prepare('SELECT rev, deleted FROM records WHERE user_id = ? AND id = ?')
    .bind(userId, id)
    .first();
  if (!existing) throw new HttpError(404, 'not_found', 'Enregistrement introuvable.');
  if (Number(existing.deleted) === 1) {
    return { id, rev: Number(existing.rev), updatedAt: nowMs(), deleted: true };
  }
  if (Number.isInteger(rev) && rev >= 0 && rev !== Number(existing.rev)) {
    throw new HttpError(409, 'conflict', 'Enregistrement modifie sur un autre appareil.');
  }
  const updatedAt = Math.max(nowMs(), Number(existing.updated_at || 0) + 1);
  const nextRev = Number(existing.rev) + 1;
  await db
    .prepare('UPDATE records SET deleted = 1, rev = ?, updated_at = ? WHERE user_id = ? AND id = ?')
    .bind(nextRev, updatedAt, userId, id)
    .run();
  return { id, rev: nextRev, updatedAt, deleted: true };
}

export async function allRecords(db, userId) {
  const { results } = await db
    .prepare('SELECT id, type, data, rev, updated_at, deleted FROM records WHERE user_id = ? ORDER BY updated_at ASC, id ASC')
    .bind(userId)
    .all();
  return (results || []).map(toClientRecord).filter((record) => !record.deleted);
}

export async function createSnapshot(db, userId, kind = 'auto', payloadOverride = null) {
  const records = payloadOverride || (await allRecords(db, userId));
  const payload = JSON.stringify({
    app: 'atlas-os',
    version: '2.0.0',
    exportedAt: new Date(nowMs()).toISOString(),
    records
  });
  const id = newId();
  await db
    .prepare('INSERT INTO snapshots (id, user_id, created_at, kind, records_count, payload) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, userId, nowMs(), kind, records.length, payload)
    .run();
  await db
    .prepare(
      `DELETE FROM snapshots WHERE user_id = ? AND id NOT IN (
         SELECT id FROM snapshots WHERE user_id = ? ORDER BY created_at DESC LIMIT 10
       )`
    )
    .bind(userId, userId)
    .run();
  return { id, createdAt: nowMs(), kind, recordsCount: records.length, bytes: payload.length };
}

export function validateImportPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new HttpError(400, 'invalid_import', 'Fichier d import invalide.');
  }
  const list = Array.isArray(payload.records) ? payload.records : Array.isArray(payload) ? payload : null;
  if (!list) throw new HttpError(400, 'invalid_import', 'Aucun enregistrement trouve dans le fichier.');
  if (list.length > 5000) throw new HttpError(413, 'import_too_large', 'Import limite a 5000 enregistrements.');
  return list.map((item) => {
    const id = validateRecordId(item.id || newId(12));
    const type = validateType(item.type);
    const data = validateData(item.data && typeof item.data === 'object' ? item.data : {});
    return { id, type, data };
  });
}
