import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, call, cookieFrom, setupAccount, ORIGIN, SETUP_TOKEN } from './helpers/context.js';
import { hashPassword, verifyPassword } from '../functions/api/_lib/auth.js';
import { handle } from '../functions/api/_lib/router.js';

const PASSWORD = 'MotDePasseAtlas2026!';

test('health indique qu une installation est requise sur une base vide', async () => {
  const env = makeEnv();
  const res = await call(env, 'GET', '/api/health', { origin: null });
  assert.equal(res.status, 200);
  assert.equal(res.json.setupRequired, true);
  assert.equal(res.json.configured.database, true);
});

test('installation refusee sans jeton ou avec un jeton errone', async () => {
  const env = makeEnv();
  const sansJeton = await call(env, 'POST', '/api/setup', { body: { email: 'a@b.co', password: PASSWORD } });
  assert.equal(sansJeton.status, 403);
  const mauvais = await call(env, 'POST', '/api/setup', { body: { email: 'a@b.co', password: PASSWORD, token: 'faux' } });
  assert.equal(mauvais.status, 403);
  const users = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
  assert.equal(users.n, 0);
});

test('installation avec jeton : hash PBKDF2, cookie HttpOnly/Secure/SameSite', async () => {
  const env = makeEnv();
  const res = await setupAccount(env);
  assert.equal(res.status, 201);
  const cookie = res.response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.ok(!cookie.includes(PASSWORD), 'le cookie ne doit pas contenir le mot de passe');

  const user = await env.DB.prepare('SELECT email, password_hash FROM users').first();
  assert.equal(user.email, 'owner@atlas.test');
  assert.match(user.password_hash, /^pbkdf2-sha256\$210000\$/);
  assert.ok(!user.password_hash.includes(PASSWORD));
  assert.equal(await verifyPassword(PASSWORD, user.password_hash), true);
  assert.equal(await verifyPassword('mauvais-mot-de-passe', user.password_hash), false);
});

test('une seconde inscription est impossible', async () => {
  const env = makeEnv();
  await setupAccount(env);
  const second = await call(env, 'POST', '/api/setup', {
    body: { email: 'intrus@atlas.test', password: PASSWORD, token: SETUP_TOKEN }
  });
  assert.equal(second.status, 403);
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
  assert.equal(count.n, 1);
});

test('acces aux donnees refuse sans session ou avec un cookie forge', async () => {
  const env = makeEnv();
  await setupAccount(env);
  const anon = await call(env, 'GET', '/api/records');
  assert.equal(anon.status, 401);
  assert.equal(anon.headers.get('content-type').includes('application/json'), true);
  const forged = await call(env, 'GET', '/api/records', { cookie: 'atlas_session=jeton-invente-1234567890' });
  assert.equal(forged.status, 401);
});

test('mauvais mot de passe, puis blocage apres 8 echecs', async () => {
  const env = makeEnv();
  await setupAccount(env);
  for (let i = 0; i < 8; i += 1) {
    const res = await call(env, 'POST', '/api/auth/login', { body: { email: 'owner@atlas.test', password: 'mauvais123456' } });
    assert.equal(res.status, 401);
  }
  const blocked = await call(env, 'POST', '/api/auth/login', { body: { email: 'owner@atlas.test', password: PASSWORD } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '900');
});

test('connexion valide puis acces autorise', async () => {
  const env = makeEnv();
  await setupAccount(env);
  const login = await call(env, 'POST', '/api/auth/login', { body: { email: 'owner@atlas.test', password: PASSWORD } });
  assert.equal(login.status, 200);
  const cookie = cookieFrom(login.response);
  const me = await call(env, 'GET', '/api/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, 'owner@atlas.test');
});

test('CSRF : origine absente ou etrangere refusee sur une ecriture', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  const sansOrigine = await call(env, 'PUT', '/api/records/record_test_1', {
    cookie: setup.cookie,
    origin: null,
    body: { type: 'note', data: { title: 'x' } }
  });
  assert.equal(sansOrigine.status, 403);
  const origineEtrangere = await call(env, 'PUT', '/api/records/record_test_1', {
    cookie: setup.cookie,
    origin: 'https://evil.example',
    body: { type: 'note', data: { title: 'x' } }
  });
  assert.equal(origineEtrangere.status, 403);
});

test('deconnexion : la session est supprimee cote serveur', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  const logout = await call(env, 'POST', '/api/auth/logout', { cookie: setup.cookie });
  assert.equal(logout.status, 200);
  assert.match(logout.response.headers.get('set-cookie'), /Max-Age=0/);
  const after = await call(env, 'GET', '/api/auth/me', { cookie: setup.cookie });
  assert.equal(after.status, 401);
  const sessions = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first();
  assert.equal(sessions.n, 0);
});

test('session expiree rejetee et purgee', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  await env.DB.prepare('UPDATE sessions SET expires_at = 1').run();
  const res = await call(env, 'GET', '/api/auth/me', { cookie: setup.cookie });
  assert.equal(res.status, 401);
  const sessions = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first();
  assert.equal(sessions.n, 0);
});

test('injection SQL neutralisee sur les identifiants et les types', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  const injectionId = await call(env, 'PUT', "/api/records/abc%27%29%3B%20DROP%20TABLE%20records%3B--", {
    cookie: setup.cookie,
    body: { type: 'note', data: { title: 'test' } }
  });
  assert.equal(injectionId.status, 400);
  const injectionType = await call(env, 'PUT', '/api/records/record_sql_1', {
    cookie: setup.cookie,
    body: { type: "note'; DROP TABLE records;--", data: { title: 'test' } }
  });
  assert.equal(injectionType.status, 400);
  const stillThere = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='records'").first();
  assert.ok(stillThere, 'la table records doit exister');
  const rows = await env.DB.prepare('SELECT COUNT(*) AS n FROM records').first();
  assert.equal(rows.n, 0);
});

test('cloisonnement : un second compte ne voit ni ne modifie les donnees du proprietaire', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  const created = await call(env, 'PUT', '/api/records/record_owner_1', {
    cookie: setup.cookie,
    body: { type: 'note', data: { title: 'secret du proprietaire' } }
  });
  assert.equal(created.status, 200);

  const otherHash = await hashPassword('AutreMotDePasse2026!');
  await env.DB.prepare('INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind('user_second', 'second@atlas.test', otherHash, 'Second', Date.now())
    .run();
  const login = await call(env, 'POST', '/api/auth/login', {
    body: { email: 'second@atlas.test', password: 'AutreMotDePasse2026!' }
  });
  assert.equal(login.status, 200);
  const otherCookie = cookieFrom(login.response);

  const list = await call(env, 'GET', '/api/records', { cookie: otherCookie });
  assert.equal(list.status, 200);
  assert.equal(list.json.records.length, 0);

  const overwrite = await call(env, 'PUT', '/api/records/record_owner_1', {
    cookie: otherCookie,
    body: { type: 'note', data: { title: 'tentative' }, force: true }
  });
  assert.equal(overwrite.status, 200);

  const ownerView = await call(env, 'GET', '/api/records', { cookie: setup.cookie });
  const ownerRecord = ownerView.json.records.find((r) => r.id === 'record_owner_1');
  assert.equal(ownerRecord.data.title, 'secret du proprietaire');
  const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM records').first();
  assert.equal(total.n, 2, 'chaque compte possede sa propre copie');
});

test('la reponse export ne contient aucun secret', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  await call(env, 'PUT', '/api/records/record_export_1', {
    cookie: setup.cookie,
    body: { type: 'note', data: { title: 'note exportable', body: 'contenu' } }
  });
  const res = await call(env, 'GET', '/api/export', { cookie: setup.cookie });
  assert.equal(res.status, 200);
  assert.ok(!res.text.includes('password'));
  assert.ok(!res.text.includes('pbkdf2'));
  assert.ok(!res.text.includes('GROQ'));
  assert.ok(!res.text.includes('token'));
  assert.equal(res.json.records.length, 1);
});

test('IA non configuree : statut honnete et refus explicite', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  const status = await call(env, 'GET', '/api/ai/status', { cookie: setup.cookie });
  assert.equal(status.status, 200);
  assert.equal(status.json.configured, false);
  const chat = await call(env, 'POST', '/api/ai/chat', { cookie: setup.cookie, body: { messages: [{ role: 'user', content: 'bonjour' }] } });
  assert.equal(chat.status, 501);
  assert.equal(chat.json.error, 'ai_not_configured');
});

test('corps invalide rejete (mauvais content-type)', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  const request = new Request(`${ORIGIN}/api/records/record_bad_1`, {
    method: 'PUT',
    headers: { origin: ORIGIN, cookie: setup.cookie, 'content-type': 'text/plain' },
    body: 'type=note'
  });
  const response = await handle(request, env, {});
  assert.equal(response.status, 415);
});

test('changement de mot de passe : ancien invalide, autres sessions revoquees', async () => {
  const env = makeEnv();
  const setup = await setupAccount(env);
  const second = await call(env, 'POST', '/api/auth/login', { body: { email: 'owner@atlas.test', password: PASSWORD } });
  const otherCookie = cookieFrom(second.response);
  const change = await call(env, 'POST', '/api/account/password', {
    cookie: setup.cookie,
    body: { current: PASSWORD, next: 'NouveauMotDePasse2026!' }
  });
  assert.equal(change.status, 200);
  const revoked = await call(env, 'GET', '/api/auth/me', { cookie: otherCookie });
  assert.equal(revoked.status, 401);
  const stillValid = await call(env, 'GET', '/api/auth/me', { cookie: setup.cookie });
  assert.equal(stillValid.status, 200);
});
