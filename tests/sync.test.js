import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, call, setupAccount } from './helpers/context.js';

async function ownerEnv() {
  const env = makeEnv();
  const setup = await setupAccount(env);
  return { env, cookie: setup.cookie };
}

test('creation puis mise a jour incrementent la revision', async () => {
  const { env, cookie } = await ownerEnv();
  const first = await call(env, 'PUT', '/api/records/record_sync_1', {
    cookie,
    body: { type: 'project', data: { title: 'ATLAS', progress: 10 } }
  });
  assert.equal(first.status, 200);
  assert.equal(first.json.record.rev, 1);
  assert.equal(first.json.record.created, true);

  const second = await call(env, 'PUT', '/api/records/record_sync_1', {
    cookie,
    body: { type: 'project', data: { title: 'ATLAS', progress: 60 }, baseRev: 1 }
  });
  assert.equal(second.status, 200);
  assert.equal(second.json.record.rev, 2);

  const list = await call(env, 'GET', '/api/records', { cookie });
  assert.equal(list.json.records.length, 1);
  assert.equal(list.json.records[0].data.progress, 60);
});

test('conflit detecte quand un autre appareil a deja ecrit (baseRev perimee)', async () => {
  const { env, cookie } = await ownerEnv();
  await call(env, 'PUT', '/api/records/record_conflict_1', {
    cookie,
    body: { type: 'note', data: { title: 'v1' } }
  });
  await call(env, 'PUT', '/api/records/record_conflict_1', {
    cookie,
    body: { type: 'note', data: { title: 'v2 (telephone)' }, baseRev: 1 }
  });
  const stale = await call(env, 'PUT', '/api/records/record_conflict_1', {
    cookie,
    body: { type: 'note', data: { title: 'v2 (ordinateur)' }, baseRev: 1 }
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get('x-atlas-conflict'), '1');
  const list = await call(env, 'GET', '/api/records', { cookie });
  assert.equal(list.json.records[0].data.title, 'v2 (telephone)', 'la version serveur est preservee');
});

test('lot en masse : applique les ecritures et signale les conflits', async () => {
  const { env, cookie } = await ownerEnv();
  await call(env, 'PUT', '/api/records/record_bulk_1', { cookie, body: { type: 'task', data: { title: 'A' } } });
  const bulk = await call(env, 'POST', '/api/records/bulk', {
    cookie,
    body: {
      items: [
        { id: 'record_bulk_1', type: 'task', data: { title: 'A modifiee' }, baseRev: 5 },
        { id: 'record_bulk_2', type: 'task', data: { title: 'B' } },
        { id: 'record_bulk_3', type: 'note', data: { title: 'C' } }
      ]
    }
  });
  assert.equal(bulk.status, 200);
  assert.equal(bulk.json.applied.length, 2);
  assert.equal(bulk.json.conflicts.length, 1);
  assert.equal(bulk.json.conflicts[0].id, 'record_bulk_1');
});

test('pull incremental : curseur sans doublon ni oubli', async () => {
  const { env, cookie } = await ownerEnv();
  for (let i = 0; i < 5; i += 1) {
    await call(env, 'PUT', `/api/records/record_page_${i}`, {
      cookie,
      body: { type: 'note', data: { title: `note ${i}` } }
    });
  }
  const page1 = await call(env, 'GET', '/api/records?limit=2', { cookie });
  assert.equal(page1.json.records.length, 2);
  assert.equal(page1.json.hasMore, true);
  const page2 = await call(env, 'GET', `/api/records?limit=2&since=${encodeURIComponent(page1.json.cursor)}`, { cookie });
  assert.equal(page2.json.records.length, 2);
  const page3 = await call(env, 'GET', `/api/records?limit=2&since=${encodeURIComponent(page2.json.cursor)}`, { cookie });
  assert.equal(page3.json.records.length, 1);
  assert.equal(page3.json.hasMore, false);
  const ids = new Set([...page1.json.records, ...page2.json.records, ...page3.json.records].map((r) => r.id));
  assert.equal(ids.size, 5);
  const empty = await call(env, 'GET', `/api/records?since=${encodeURIComponent(page3.json.cursor)}`, { cookie });
  assert.equal(empty.json.records.length, 0);
});

test('suppression : tombstone synchronisee, absente de l export', async () => {
  const { env, cookie } = await ownerEnv();
  await call(env, 'PUT', '/api/records/record_del_1', { cookie, body: { type: 'note', data: { title: 'a supprimer' } } });
  const del = await call(env, 'DELETE', '/api/records/record_del_1', { cookie });
  assert.equal(del.status, 200);
  assert.equal(del.json.record.deleted, true);
  const list = await call(env, 'GET', '/api/records', { cookie });
  const tombstone = list.json.records.find((r) => r.id === 'record_del_1');
  assert.equal(tombstone.deleted, true);
  const exported = await call(env, 'GET', '/api/export', { cookie });
  assert.equal(exported.json.records.length, 0);
});

test('import valide, import invalide refuse, restauration de sauvegarde', async () => {
  const { env, cookie } = await ownerEnv();
  await call(env, 'PUT', '/api/records/record_before_1', { cookie, body: { type: 'note', data: { title: 'avant' } } });

  const invalid = await call(env, 'POST', '/api/import', { cookie, body: { payload: { nope: true } } });
  assert.equal(invalid.status, 400);

  const imported = await call(env, 'POST', '/api/import', {
    cookie,
    body: {
      mode: 'merge',
      payload: {
        app: 'atlas-os',
        records: [
          { id: 'record_imp_1', type: 'task', data: { title: 'importee 1' } },
          { id: 'record_imp_2', type: 'project', data: { title: 'importee 2' } }
        ]
      }
    }
  });
  assert.equal(imported.status, 200);
  assert.equal(imported.json.imported, 2);
  const afterImport = await call(env, 'GET', '/api/stats', { cookie });
  assert.equal(afterImport.json.counts.total, 3);

  const backup = await call(env, 'POST', '/api/backups', { cookie });
  assert.equal(backup.status, 201);
  await call(env, 'DELETE', '/api/records/record_imp_1', { cookie });
  const restored = await call(env, 'POST', `/api/backups/${backup.json.backup.id}/restore`, { cookie });
  assert.equal(restored.status, 200);
  const finalState = await call(env, 'GET', '/api/records', { cookie });
  const ids = finalState.json.records.filter((r) => !r.deleted).map((r) => r.id).sort();
  assert.deepEqual(ids, ['record_before_1', 'record_imp_1', 'record_imp_2']);
});

test('remplacement complet par import (mode replace)', async () => {
  const { env, cookie } = await ownerEnv();
  await call(env, 'PUT', '/api/records/record_old_1', { cookie, body: { type: 'note', data: { title: 'ancienne' } } });
  const replaced = await call(env, 'POST', '/api/import', {
    cookie,
    body: { mode: 'replace', payload: { records: [{ id: 'record_new_1', type: 'note', data: { title: 'nouvelle' } }] } }
  });
  assert.equal(replaced.status, 200);
  const list = await call(env, 'GET', '/api/records', { cookie });
  const active = list.json.records.filter((r) => !r.deleted);
  assert.equal(active.length, 1);
  assert.equal(active[0].id, 'record_new_1');
});

test('sauvegardes limitees a 10 et listees', async () => {
  const { env, cookie } = await ownerEnv();
  for (let i = 0; i < 12; i += 1) {
    await call(env, 'POST', '/api/backups', { cookie });
  }
  const list = await call(env, 'GET', '/api/backups', { cookie });
  assert.equal(list.json.backups.length, 10);
  const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM snapshots').first();
  assert.equal(rows.n, 10);
});

test('validation : type inconnu, donnees non objet, enregistrement trop gros', async () => {
  const { env, cookie } = await ownerEnv();
  const badType = await call(env, 'PUT', '/api/records/record_val_1', { cookie, body: { type: 'admin', data: {} } });
  assert.equal(badType.status, 400);
  const badData = await call(env, 'PUT', '/api/records/record_val_2', { cookie, body: { type: 'note', data: ['a'] } });
  assert.equal(badData.status, 400);
  const huge = await call(env, 'PUT', '/api/records/record_val_3', {
    cookie,
    body: { type: 'note', data: { body: 'x'.repeat(100000) } }
  });
  assert.equal(huge.status, 413);
});

test('statistiques par type', async () => {
  const { env, cookie } = await ownerEnv();
  await call(env, 'PUT', '/api/records/record_stat_1', { cookie, body: { type: 'task', data: { title: 't' } } });
  await call(env, 'PUT', '/api/records/record_stat_2', { cookie, body: { type: 'task', data: { title: 't2' } } });
  await call(env, 'PUT', '/api/records/record_stat_3', { cookie, body: { type: 'note', data: { title: 'n' } } });
  const stats = await call(env, 'GET', '/api/stats', { cookie });
  assert.equal(stats.status, 200);
  assert.equal(stats.json.counts.total, 3);
  assert.equal(stats.json.counts.counts.task, 2);
  assert.equal(stats.json.counts.counts.note, 1);
});
