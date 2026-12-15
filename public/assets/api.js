// Client API : meme origine, cookies de session, aucune cle secrete.
// Si aucune API n'est joignable (hebergement statique), bascule en mode local.
import { localApi } from './local.js';

const BASE = './api';

export class ApiError extends Error {
  constructor(status, code, message, payload) {
    super(message);
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

let modePromise = null;

async function detectMode() {
  if (modePromise) return modePromise;
  modePromise = (async () => {
    if (typeof fetch !== 'function') return 'local';
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
    try {
      const response = await fetch(BASE + '/health', {
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        signal: controller ? controller.signal : undefined
      });
      if (!response.ok) return 'local';
      const data = await response.json().catch(() => null);
      if (!data || data.ok === false) return 'local';
      return 'server';
    } catch {
      return 'local';
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();
  return modePromise;
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const options = {
    method,
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
    signal
  };
  if (body !== undefined) {
    options.headers['content-type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(BASE + path, options);
  } catch (error) {
    throw new ApiError(0, 'network', 'Connexion au serveur impossible.');
  }
  if (response.status === 204) return null;
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok || (payload && payload.ok === false)) {
    throw new ApiError(
      response.status,
      payload?.error || 'http_error',
      payload?.message || 'Erreur ' + response.status,
      payload
    );
  }
  return payload;
}

const ROUTES = {
  setup: (data) => ['/setup', { method: 'POST', body: data }],
  register: (data) => ['/auth/register', { method: 'POST', body: data }],
  login: (data) => ['/auth/login', { method: 'POST', body: data }],
  logout: () => ['/auth/logout', { method: 'POST' }],
  me: () => ['/auth/me'],
  pull: (since) => ['/records' + (since ? '?since=' + encodeURIComponent(since) : '')],
  put: (id, data) => ['/records/' + encodeURIComponent(id), { method: 'PUT', body: data }],
  remove: (id, rev) => ['/records/' + encodeURIComponent(id) + (Number.isInteger(rev) ? '?rev=' + rev : ''), { method: 'DELETE' }],
  bulk: (items) => ['/records/bulk', { method: 'POST', body: { items } }],
  stats: () => ['/stats'],
  exportAll: () => ['/export'],
  importData: (payload, mode) => ['/import', { method: 'POST', body: { payload, mode } }],
  backups: () => ['/backups'],
  createBackup: () => ['/backups', { method: 'POST' }],
  restoreBackup: (id) => ['/backups/' + encodeURIComponent(id) + '/restore', { method: 'POST' }],
  deleteBackup: (id) => ['/backups/' + encodeURIComponent(id), { method: 'DELETE' }],
  sessions: () => ['/sessions'],
  revokeSessions: (body) => ['/sessions', { method: 'DELETE', body }],
  changePassword: (body) => ['/account/password', { method: 'POST', body }],
  aiStatus: () => ['/ai/status'],
  aiChat: (messages) => ['/ai/chat', { method: 'POST', body: { messages } }]
};

async function dispatch(name, args) {
  const mode = await detectMode();
  api.mode = mode;
  if (mode === 'server') {
    if (name === 'health') return request('/health');
    const [path, options] = ROUTES[name](...args);
    return request(path, options);
  }
  try {
    if (name === 'health') return await localApi.health();
    return await localApi[name](...args);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(error.status || 500, error.code || 'local_error', error.message || 'Action indisponible en mode local.', error);
  }
}

export const api = {
  mode: 'unknown',
  health: () => dispatch('health', []),
  setup: (data) => dispatch('setup', [data]),
  register: (data) => dispatch('register', [data]),
  login: (data) => dispatch('login', [data]),
  logout: () => dispatch('logout', []),
  me: () => dispatch('me', []),
  pull: (since) => dispatch('pull', [since]),
  put: (id, data) => dispatch('put', [id, data]),
  remove: (id, rev) => dispatch('remove', [id, rev]),
  bulk: (items) => dispatch('bulk', [items]),
  stats: () => dispatch('stats', []),
  exportAll: () => dispatch('exportAll', []),
  importData: (payload, mode) => dispatch('importData', [payload, mode]),
  backups: () => dispatch('backups', []),
  createBackup: () => dispatch('createBackup', []),
  restoreBackup: (id) => dispatch('restoreBackup', [id]),
  deleteBackup: (id) => dispatch('deleteBackup', [id]),
  sessions: () => dispatch('sessions', []),
  revokeSessions: (body) => dispatch('revokeSessions', [body]),
  changePassword: (body) => dispatch('changePassword', [body]),
  aiStatus: () => dispatch('aiStatus', []),
  aiChat: (messages) => dispatch('aiChat', [messages])
};
