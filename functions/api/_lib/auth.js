// Authentification : un seul compte, mots de passe PBKDF2-SHA256, sessions
// opaques stockees en base sous forme de hash. Aucun secret cote client.

import { HttpError, sha256Hex, parseCookies, clientIp, newId, nowMs } from './http.js';

export const SESSION_COOKIE = 'atlas_session';
export const SESSION_TTL_SECONDS = 30 * 24 * 3600;
const PBKDF2_ITERATIONS = 210000;
const DERIVED_BITS = 256;
const MAX_LOGIN_FAILURES = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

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
    DERIVED_BITS
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derive(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(derived)}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000) return false;
  let salt;
  let expected;
  try {
    salt = fromBase64(parts[2]);
    expected = fromBase64(parts[3]);
  } catch {
    return false;
  }
  const actual = await derive(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12) {
    throw new HttpError(400, 'weak_password', 'Le mot de passe doit contenir au moins 12 caracteres.');
  }
  if (password.length > 200) {
    throw new HttpError(400, 'weak_password', 'Mot de passe trop long.');
  }
  const lower = password.toLowerCase();
  const banned = ['password', 'motdepasse', 'atlas123456', 'azertyuiop12', '123456789012'];
  if (banned.includes(lower)) {
    throw new HttpError(400, 'weak_password', 'Ce mot de passe est trop courant.');
  }
}

export function validateEmail(email) {
  if (typeof email !== 'string') throw new HttpError(400, 'invalid_email', 'Adresse e-mail invalide.');
  const value = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(value) || value.length > 254) {
    throw new HttpError(400, 'invalid_email', 'Adresse e-mail invalide.');
  }
  return value;
}

export function sessionCookie(token, maxAge = SESSION_TTL_SECONDS) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function createSession(db, userId, request) {
  const token = toBase64(crypto.getRandomValues(new Uint8Array(32)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const tokenHash = await sha256Hex(token);
  const now = nowMs();
  const ipHash = await sha256Hex(`ip:${clientIp(request)}`);
  await db
    .prepare(
      `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen, ip_hash, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      newId(),
      userId,
      tokenHash,
      now,
      now + SESSION_TTL_SECONDS * 1000,
      now,
      ipHash,
      String(request.headers.get('user-agent') || '').slice(0, 180)
    )
    .run();
  await db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run();
  return { token, expiresAt: now + SESSION_TTL_SECONDS * 1000 };
}

export async function readSession(db, request) {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token || token.length < 20) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at, s.created_at, s.last_seen,
              u.id AS user_id, u.email, u.name
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`
    )
    .bind(tokenHash)
    .first();
  if (!row) return null;
  if (Number(row.expires_at) <= nowMs()) {
    await db.prepare('DELETE FROM sessions WHERE id = ?').bind(row.session_id).run();
    return null;
  }
  if (nowMs() - Number(row.last_seen) > 6 * 3600 * 1000) {
    await db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').bind(nowMs(), row.session_id).run();
  }
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    email: row.email,
    name: row.name,
    expiresAt: Number(row.expires_at)
  };
}

export async function requireUser(db, request) {
  const session = await readSession(db, request);
  if (!session) {
    throw new HttpError(401, 'unauthenticated', 'Connexion requise.');
  }
  return session;
}

export async function destroyCurrentSession(db, request) {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export async function loginGuard(db, request, email) {
  const ipHash = await sha256Hex(`ip:${clientIp(request)}`);
  const emailHash = await sha256Hex(`email:${String(email || '').trim().toLowerCase()}`);
  const since = nowMs() - LOGIN_WINDOW_MS;
  const row = await db
    .prepare('SELECT COUNT(*) AS failures FROM login_attempts WHERE ip_hash = ? AND created_at > ? AND ok = 0')
    .bind(ipHash, since)
    .first();
  if (Number(row?.failures || 0) >= MAX_LOGIN_FAILURES) {
    throw new HttpError(429, 'too_many_attempts', 'Trop de tentatives. Reessayez dans 15 minutes.', {
      'retry-after': '900'
    });
  }
  return { ipHash, emailHash };
}

export async function recordAttempt(db, ipHash, emailHash, success) {
  await db
    .prepare('INSERT INTO login_attempts (ip_hash, email_hash, created_at, ok) VALUES (?, ?, ?, ?)')
    .bind(ipHash, emailHash, nowMs(), success ? 1 : 0)
    .run();
  await db.prepare('DELETE FROM login_attempts WHERE created_at < ?').bind(nowMs() - 7 * 24 * 3600 * 1000).run();
}

export async function audit(db, userId, event, request, detail = null) {
  try {
    await db
      .prepare('INSERT INTO audit (user_id, event, ip_hash, created_at, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(userId || null, event, await sha256Hex(`ip:${clientIp(request)}`), nowMs(), detail)
      .run();
  } catch {
    // L'audit ne doit jamais faire echouer une requete metier.
  }
}

export async function countUsers(db) {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM users').first();
  return Number(row?.n || 0);
}
