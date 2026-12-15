// Routeur unique de l'API ATLAS OS V2.
// Regle d'or : toute route de donnees commence par requireUser() et toutes
// les requetes SQL filtrent sur user_id. Le client ne fournit jamais son
// identifiant utilisateur.

import { HttpError, readJson, json, ok, fail, assertSameOrigin, sha256Hex, timingSafeEqual, nowMs, newId } from './http.js';
import {
  SESSION_TTL_SECONDS,
  hashPassword,
  verifyPassword,
  validatePassword,
  validateEmail,
  sessionCookie,
  clearCookie,
  createSession,
  requireUser,
  destroyCurrentSession,
  loginGuard,
  recordAttempt,
  audit,
  countUsers
} from './auth.js';
import { ensureSchema } from './db.js';
import {
  pullRecords,
  writeRecord,
  deleteRecord,
  allRecords,
  createSnapshot,
  validateImportPayload,
  validateRecordInput,
  validateRecordId,
  countRecords,
  MAX_BULK_ITEMS
} from './records.js';

const VERSION = '2.2.0';

function route(path) {
  return path.replace(/^\/+|\/+$/g, '');
}

export async function handle(request, env, context) {
  try {
    if (!env || !env.DB) {
      return fail(500, 'no_database', 'Base de donnees non configuree.');
    }
    await ensureSchema(env.DB);
    assertSameOrigin(request, env);

    const url = new URL(request.url);
    const path = route(url.pathname.replace(/^\/api/, ''));
    const method = request.method.toUpperCase();
    const db = env.DB;

    if (path === 'health' && method === 'GET') {
      const users = await countUsers(db);
      return ok({
        version: VERSION,
        setupRequired: users === 0,
        accounts: users,
        maxAccounts: Number(env.MAX_ACCOUNTS || 25),
        configured: { database: true, ai: Boolean(env.GROQ_API_KEY) },
        time: nowMs()
      });
    }

    // --- Premiere installation : un seul compte, jeton obligatoire ---------
    if (path === 'setup' && method === 'POST') {
      if ((await countUsers(db)) > 0) {
        return fail(403, 'setup_closed', 'Un compte existe deja. Inscription publique desactivee.');
      }
      if (!env.SETUP_TOKEN) {
        return fail(503, 'setup_disabled', 'Jeton d installation non configure sur le serveur.');
      }
      const body = await readJson(request, 8192);
      if (!timingSafeEqual(body.token, env.SETUP_TOKEN)) {
        await recordAttempt(db, await sha256Hex('ip:setup'), await sha256Hex('email:setup'), false);
        return fail(403, 'bad_setup_token', 'Jeton d installation incorrect.');
      }
      const email = validateEmail(body.email);
      validatePassword(body.password);
      const passwordHash = await hashPassword(body.password);
      const userId = newId();
      await db
        .prepare('INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(userId, email, passwordHash, String(body.name || '').slice(0, 80), nowMs())
        .run();
      const session = await createSession(db, userId, request);
      await createSnapshot(db, userId, 'initial');
      await audit(db, userId, 'account.created', request);
      return ok(
        { user: { id: userId, email, name: String(body.name || '') }, expiresAt: session.expiresAt },
        201,
        { 'set-cookie': sessionCookie(session.token) }
      );
    }

    // --- Creation d'un compte supplementaire -------------------------------
    // L'inscription est ouverte, mais limitee par IP et par un plafond de
    // comptes. Chaque compte ne voit que ses propres enregistrements.
    if (path === 'auth/register' && method === 'POST') {
      const body = await readJson(request, 8192);
      const email = validateEmail(body.email);
      validatePassword(body.password);
      const { ipHash, emailHash } = await loginGuard(db, request, email);
      const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (existing) {
        await recordAttempt(db, ipHash, emailHash, false);
        return fail(409, 'account_exists', 'Cette adresse est deja utilisee.');
      }
      const total = await countUsers(db);
      const maxAccounts = Number(env.MAX_ACCOUNTS || 25);
      if (total >= maxAccounts) {
        return fail(403, 'registration_closed', 'Nombre maximal de comptes atteint sur ce serveur.');
      }
      const passwordHash = await hashPassword(body.password);
      const userId = newId();
      await db
        .prepare('INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(userId, email, passwordHash, String(body.name || '').slice(0, 80), nowMs())
        .run();
      const session = await createSession(db, userId, request);
      await createSnapshot(db, userId, 'initial');
      await recordAttempt(db, ipHash, emailHash, true);
      await audit(db, userId, 'account.created', request, 'register');
      return ok(
        { user: { id: userId, email, name: String(body.name || '') }, expiresAt: session.expiresAt },
        201,
        { 'set-cookie': sessionCookie(session.token) }
      );
    }

    // --- Connexion ---------------------------------------------------------
    if (path === 'auth/login' && method === 'POST') {
      const body = await readJson(request, 8192);
      const email = validateEmail(body.email);
      const { ipHash, emailHash } = await loginGuard(db, request, email);
      const user = await db
        .prepare('SELECT id, email, name, password_hash FROM users WHERE email = ?')
        .bind(email)
        .first();
      const password = typeof body.password === 'string' ? body.password : '';
      const valid = user ? await verifyPassword(password, user.password_hash) : false;
      if (!valid) {
        await recordAttempt(db, ipHash, emailHash, false);
        await audit(db, user?.id || null, 'auth.login_failed', request);
        return fail(401, 'bad_credentials', 'E-mail ou mot de passe incorrect.');
      }
      await recordAttempt(db, ipHash, emailHash, true);
      const session = await createSession(db, user.id, request);
      await audit(db, user.id, 'auth.login', request);
      return ok(
        { user: { id: user.id, email: user.email, name: user.name }, expiresAt: session.expiresAt },
        200,
        { 'set-cookie': sessionCookie(session.token) }
      );
    }

    if (path === 'auth/logout' && method === 'POST') {
      await destroyCurrentSession(db, request);
      return ok({}, 200, { 'set-cookie': clearCookie() });
    }

    if (path === 'auth/me' && method === 'GET') {
      const session = await requireUser(db, request);
      const counts = await countRecords(db, session.userId);
      return ok({
        user: { id: session.userId, email: session.email, name: session.name },
        session: { expiresAt: session.expiresAt },
        counts
      });
    }

    // --- A partir d'ici, tout exige une session valide ---------------------
    if (path.startsWith('records') || path === 'export' || path === 'import' || path.startsWith('backups') || path.startsWith('sessions') || path === 'account/password' || path.startsWith('ai/') || path === 'stats') {
      const session = await requireUser(db, request);
      const userId = session.userId;

      if (path === 'records' && method === 'GET') {
        const result = await pullRecords(db, userId, {
          since: url.searchParams.get('since') || undefined,
          type: url.searchParams.get('type') || undefined,
          limit: url.searchParams.get('limit') || undefined
        });
        return json({ ok: true, ...result });
      }

      if (path === 'records/bulk' && method === 'POST') {
        const body = await readJson(request, 4 * 1024 * 1024);
        const items = Array.isArray(body.items) ? body.items : null;
        if (!items) throw new HttpError(400, 'invalid_bulk', 'Liste items manquante.');
        if (items.length > MAX_BULK_ITEMS) throw new HttpError(413, 'bulk_too_large', 'Trop d enregistrements dans un lot.');
        const applied = [];
        const conflicts = [];
        for (const raw of items) {
          const item = validateRecordInput(raw);
          try {
            const saved = await writeRecord(db, userId, item);
            applied.push(saved);
          } catch (error) {
            if (error instanceof HttpError && error.status === 409) {
              const server = await db
                .prepare('SELECT id, type, data, rev, updated_at, deleted FROM records WHERE user_id = ? AND id = ?')
                .bind(userId, item.id)
                .first();
              conflicts.push({ id: item.id, server });
            } else {
              throw error;
            }
          }
        }
        if (applied.length > 0) await createSnapshot(db, userId, 'auto');
        return json({ ok: true, applied, conflicts });
      }

      if (path.startsWith('records/') && method === 'PUT') {
        const id = validateRecordId(decodeURIComponent(path.slice('records/'.length)));
        const body = await readJson(request, 512 * 1024);
        const item = validateRecordInput({ ...body, id });
        const saved = await writeRecord(db, userId, { ...item, force: body.force === true });
        await createSnapshot(db, userId, 'auto');
        return json({ ok: true, record: saved });
      }

      if (path.startsWith('records/') && method === 'DELETE') {
        const id = validateRecordId(decodeURIComponent(path.slice('records/'.length)));
        const revParam = url.searchParams.get('rev');
        const rev = revParam === null ? null : Number(revParam);
        const result = await deleteRecord(db, userId, id, Number.isInteger(rev) ? rev : null);
        await createSnapshot(db, userId, 'auto');
        return json({ ok: true, record: result });
      }

      if (path === 'stats' && method === 'GET') {
        const counts = await countRecords(db, userId);
        return ok({ counts });
      }

      if (path === 'export' && method === 'GET') {
        const records = await allRecords(db, userId);
        const payload = {
          app: 'atlas-os',
          version: VERSION,
          exportedAt: new Date(nowMs()).toISOString(),
          records
        };
        return json(payload, 200, {
          'content-disposition': `attachment; filename="atlas-os-export-${new Date(nowMs()).toISOString().slice(0, 10)}.json"`
        });
      }

      if (path === 'import' && method === 'POST') {
        const body = await readJson(request, 6 * 1024 * 1024);
        const items = validateImportPayload(body.payload || body);
        const mode = body.mode === 'replace' ? 'replace' : 'merge';
        const backup = await createSnapshot(db, userId, 'before-import');
        if (mode === 'replace') {
          const existing = await db.prepare('SELECT id, rev FROM records WHERE user_id = ? AND deleted = 0').bind(userId).all();
          for (const row of existing.results || []) {
            await deleteRecord(db, userId, row.id, null);
          }
        }
        let imported = 0;
        for (const item of items) {
          await writeRecord(db, userId, { ...item, baseRev: null, force: true });
          imported += 1;
        }
        await createSnapshot(db, userId, 'after-import');
        await audit(db, userId, 'data.imported', request, `${imported} enregistrements (${mode})`);
        return ok({ imported, mode, backupId: backup.id });
      }

      if (path === 'backups' && method === 'GET') {
        const { results } = await db
          .prepare('SELECT id, created_at, kind, records_count, LENGTH(payload) AS bytes FROM snapshots WHERE user_id = ? ORDER BY created_at DESC LIMIT 10')
          .bind(userId)
          .all();
        return ok({
          backups: (results || []).map((row) => ({
            id: row.id,
            createdAt: Number(row.created_at),
            kind: row.kind,
            recordsCount: Number(row.records_count),
            bytes: Number(row.bytes)
          }))
        });
      }

      if (path === 'backups' && method === 'POST') {
        const created = await createSnapshot(db, userId, 'manual');
        return ok({ backup: created }, 201);
      }

      if (path.startsWith('backups/') && path.endsWith('/restore') && method === 'POST') {
        const id = path.slice('backups/'.length, -'/restore'.length);
        const snapshot = await db
          .prepare('SELECT payload FROM snapshots WHERE user_id = ? AND id = ?')
          .bind(userId, id)
          .first();
        if (!snapshot) throw new HttpError(404, 'not_found', 'Sauvegarde introuvable.');
        const parsed = JSON.parse(snapshot.payload);
        const items = validateImportPayload(parsed);
        await createSnapshot(db, userId, 'before-restore');
        const existing = await db.prepare('SELECT id FROM records WHERE user_id = ? AND deleted = 0').bind(userId).all();
        for (const row of existing.results || []) {
          await deleteRecord(db, userId, row.id, null);
        }
        for (const item of items) {
          await writeRecord(db, userId, { ...item, baseRev: null, force: true });
        }
        await audit(db, userId, 'data.restored', request, `${items.length} enregistrements`);
        return ok({ restored: items.length });
      }

      if (path.startsWith('backups/') && method === 'DELETE') {
        const id = path.slice('backups/'.length);
        await db.prepare('DELETE FROM snapshots WHERE user_id = ? AND id = ?').bind(userId, id).run();
        return ok({ deleted: id });
      }

      if (path === 'sessions' && method === 'GET') {
        const { results } = await db
          .prepare('SELECT id, created_at, last_seen, expires_at, ip_hash, user_agent FROM sessions WHERE user_id = ? ORDER BY last_seen DESC')
          .bind(userId)
          .all();
        return ok({
          current: session.sessionId,
          sessions: (results || []).map((row) => ({
            id: row.id,
            createdAt: Number(row.created_at),
            lastSeen: Number(row.last_seen),
            expiresAt: Number(row.expires_at),
            device: row.user_agent || '',
            current: row.id === session.sessionId
          }))
        });
      }

      if (path === 'sessions' && method === 'DELETE') {
        const body = await readJson(request, 4096).catch(() => ({}));
        if (body.all === true) {
          await db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(userId, session.sessionId).run();
        } else if (body.id === session.sessionId) {
          await db.prepare('DELETE FROM sessions WHERE user_id = ? AND id = ?').bind(userId, body.id).run();
          return ok({ revoked: 1 }, 200, { 'set-cookie': clearCookie() });
        } else if (body.id) {
          await db.prepare('DELETE FROM sessions WHERE user_id = ? AND id = ?').bind(userId, body.id).run();
        }
        return ok({ revoked: true });
      }

      if (path === 'account/password' && method === 'POST') {
        const body = await readJson(request, 8192);
        const user = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(userId).first();
        if (!user || !(await verifyPassword(String(body.current || ''), user.password_hash))) {
          await recordAttempt(db, await sha256Hex('ip:pwd'), await sha256Hex(`email:${session.email}`), false);
          return fail(401, 'bad_credentials', 'Mot de passe actuel incorrect.');
        }
        validatePassword(body.next);
        const hash = await hashPassword(body.next);
        await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, userId).run();
        await db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(userId, session.sessionId).run();
        await audit(db, userId, 'account.password_changed', request);
        return ok({});
      }

      if (path === 'ai/status' && method === 'GET') {
        return ok({
          configured: Boolean(env.GROQ_API_KEY),
          provider: 'groq',
          model: env.GROQ_MODEL || 'llama-3.3-70b-versatile'
        });
      }

      if (path === 'ai/chat' && method === 'POST') {
        if (!env.GROQ_API_KEY) {
          return fail(501, 'ai_not_configured', "Aucune cle IA n'est configuree sur le serveur.");
        }
        const body = await readJson(request, 65536);
        const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
        if (messages.length === 0) throw new HttpError(400, 'invalid_messages', 'Aucun message fourni.');
        const clean = messages
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant' || m.role === 'system'))
          .map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 8000) }));
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${env.GROQ_API_KEY}`
          },
          body: JSON.stringify({
            model: env.GROQ_MODEL || 'llama-3.3-70b-versatile',
            messages: clean,
            max_tokens: 1024,
            temperature: 0.4
          })
        });
        if (!response.ok) {
          return fail(502, 'ai_provider_error', "Le fournisseur IA a refuse la requete.");
        }
        const payload = await response.json();
        const text = payload?.choices?.[0]?.message?.content || '';
        await audit(db, userId, 'ai.request', request, 'ok');
        return ok({ reply: text });
      }
    }

    return fail(404, 'not_found', 'Route inconnue.');
  } catch (error) {
    if (error instanceof HttpError) {
      return fail(error.status, error.code, error.message, error.headers);
    }
    console.error('atlas.unhandled', error && error.stack ? error.stack : error);
    return fail(500, 'server_error', 'Erreur interne du serveur.');
  }
}
