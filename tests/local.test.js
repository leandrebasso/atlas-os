import test from 'node:test';
import assert from 'node:assert/strict';
import { localApi } from '../public/assets/local.js';
import { accounts } from '../public/assets/accounts.js';

// Un compte est obligatoire depuis la version 2.2 : on en cree un pour les tests.
await accounts.register({ email: 'local-test@atlas.test', password: 'phrase-de-test-atlas-2026', name: 'Test local' });

// Le mode local est execute pour de vrai : IndexedDB absent en Node,
// store.js retombe sur sa memoire interne, comme le fait un navigateur
// sans stockage persistant.

test('mode local : creation, revision et lecture', async () => {
  const created = await localApi.put('loc-test-1', { type: 'task', data: { title: 'Relire le plan' }, baseRev: null });
  assert.equal(created.record.rev, 1);
  assert.equal(created.record.deleted, false);
  const updated = await localApi.put('loc-test-1', { type: 'task', data: { title: 'Relire le plan V2' }, baseRev: 1 });
  assert.equal(updated.record.rev, 2);
  const page = await localApi.pull('0:');
  assert.ok(page.records.some((r) => r.id === 'loc-test-1' && r.rev === 2));
});

test('mode local : un conflit de revision est refuse', async () => {
  await localApi.put('loc-test-2', { type: 'note', data: { title: 'Note' }, baseRev: null });
  await assert.rejects(
    () => localApi.put('loc-test-2', { type: 'note', data: { title: 'Autre' }, baseRev: 9 }),
    (error) => error.status === 409
  );
});

test('mode local : suppression logique et export', async () => {
  await localApi.put('loc-test-3', { type: 'project', data: { title: 'Projet' }, baseRev: null });
  await localApi.remove('loc-test-3', 1);
  const exported = await localApi.exportAll();
  assert.ok(!exported.records.some((r) => r.id === 'loc-test-3'), 'un element supprime ne doit pas etre exporte');
});

test('mode local : import, statistiques et sauvegarde', async () => {
  const result = await localApi.importData({ records: [{ id: 'loc-test-4', type: 'task', data: { title: 'Importee' } }] }, 'merge');
  assert.equal(result.imported, 1);
  const stats = await localApi.stats();
  assert.ok(stats.total >= 1);
  const backup = await localApi.createBackup();
  assert.ok(backup.backup.id);
  const list = await localApi.backups();
  assert.ok(list.backups.length >= 1);
});

test('mode local : la sante et le compte sont locaux', async () => {
  const health = await localApi.health();
  assert.equal(health.mode, 'local');
  assert.equal(health.setupRequired, false);
  const me = await localApi.me();
  assert.equal(me.user.email, 'local-test@atlas.test');
});
