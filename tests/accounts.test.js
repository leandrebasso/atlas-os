import test from 'node:test';
import assert from 'node:assert/strict';
import { accounts } from '../public/assets/accounts.js';
import { localApi } from '../public/assets/local.js';
import { store } from '../public/assets/store.js';

// Comptes de test : IndexedDB et localStorage sont absents en Node,
// accounts.js et store.js basculent alors sur leur mémoire interne.
const A = { email: 'lea@atlas.test', password: 'phrase-secrete-atlas-2026', name: 'Léa' };
const B = { email: 'noah@atlas.test', password: 'autre-phrase-solide-2026', name: 'Noah' };

test('compte : création, session et identité', async () => {
  const created = await localApi.register(A);
  assert.equal(created.user.email, A.email);
  const me = await localApi.me();
  assert.equal(me.user.email, A.email);
  assert.equal(me.user.name, 'Léa');
});

test('compte : adresse en double refusée', async () => {
  await assert.rejects(
    () => accounts.register(A),
    (error) => error.code === 'account_exists'
  );
});

test('compte : mot de passe court refusé', async () => {
  await assert.rejects(
    () => accounts.register({ email: 'court@atlas.test', password: 'court' }),
    (error) => error.code === 'weak_password'
  );
});

test('compte : mauvais mot de passe refusé', async () => {
  await assert.rejects(
    () => accounts.login({ email: A.email, password: 'mauvais-mot-de-passe-2026' }),
    (error) => error.code === 'bad_credentials'
  );
});

test('données : écriture automatique sur le compte actif', async () => {
  const saved = await localApi.put('loc-aaa-001', {
    type: 'task',
    data: { title: 'Tâche de Léa' },
    baseRev: null
  });
  assert.equal(saved.record.rev, 1);
  const page = await localApi.pull('');
  assert.ok(page.records.some((record) => record.id === 'loc-aaa-001'));
});

test('données : chaque compte est cloisonné', async () => {
  await localApi.register(B);
  const pageB = await localApi.pull('');
  assert.equal(pageB.records.length, 0, 'le compte B ne doit rien voir du compte A');

  await localApi.put('loc-bbb-001', { type: 'note', data: { title: 'Note de Noah' }, baseRev: null });

  await localApi.login(A);
  const pageA = await localApi.pull('');
  assert.ok(pageA.records.some((record) => record.id === 'loc-aaa-001'));
  assert.ok(!pageA.records.some((record) => record.id === 'loc-bbb-001'), 'A ne doit pas voir les notes de B');
});

test('comptes : espaces de stockage distincts', async () => {
  const nsA = accounts.namespaceFor(A.email);
  const nsB = accounts.namespaceFor(B.email);
  assert.notEqual(nsA, nsB);
  assert.match(nsA, /^u-[a-z0-9-]+$/);
});

test('session : la déconnexion ne supprime aucune donnée', async () => {
  await localApi.logout();
  await assert.rejects(() => localApi.pull(''), (error) => error.status === 401);
  await localApi.login(A);
  const page = await localApi.pull('');
  assert.ok(page.records.some((record) => record.id === 'loc-aaa-001'), 'les données survivent à la déconnexion');
});

test('comptes : changement de mot de passe', async () => {
  await accounts.changePassword({ email: A.email, current: A.password, next: 'nouvelle-phrase-atlas-2026' });
  await assert.rejects(
    () => accounts.login({ email: A.email, password: A.password }),
    (error) => error.code === 'bad_credentials'
  );
  const ok = await accounts.login({ email: A.email, password: 'nouvelle-phrase-atlas-2026' });
  assert.equal(ok.user.email, A.email);
});

test('stockage : le changement de compte isole aussi le cache', async () => {
  store.setNamespace(accounts.namespaceFor(B.email));
  assert.equal(store.currentNamespace(), accounts.namespaceFor(B.email));
  const rows = await store.allRecords();
  const ids = rows.map((row) => row.id);
  assert.ok(ids.includes('loc-bbb-001'), 'le cache de B contient bien sa note');
  assert.ok(!ids.includes('loc-aaa-001'), 'le cache de B ne contient pas les données de A');
});
