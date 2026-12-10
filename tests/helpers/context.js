import { handle } from '../../functions/api/_lib/router.js';
import { createTestDb } from './d1.js';

export const ORIGIN = 'https://atlas.test';
export const SETUP_TOKEN = 'jeton-installation-de-test-tres-long-1234';

export function makeEnv(overrides = {}) {
  return { DB: createTestDb(), SETUP_TOKEN, APP_ORIGIN: ORIGIN, ...overrides };
}

export async function call(env, method, path, { body, cookie, origin = ORIGIN, headers = {} } = {}) {
  const init = { method, headers: { ...headers } };
  if (body !== undefined && !init.headers['content-type']) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  } else if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  if (origin !== null) init.headers.origin = origin;
  if (cookie) init.headers.cookie = cookie;
  const request = new Request(`${ORIGIN}${path}`, init);
  const response = await handle(request, env, {});
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { response, status: response.status, json, text, headers: response.headers };
}

export function cookieFrom(response) {
  const raw = response.headers.get('set-cookie') || '';
  return raw.split(';')[0];
}

export async function setupAccount(env, { email = 'owner@atlas.test', password = 'MotDePasseAtlas2026!', name = 'Proprietaire' } = {}) {
  const result = await call(env, 'POST', '/api/setup', { body: { email, password, name, token: SETUP_TOKEN } });
  return { ...result, cookie: cookieFrom(result.response) };
}
