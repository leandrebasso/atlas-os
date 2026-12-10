// Client API : meme origine, cookies de session, aucune cle secrete.
const BASE = '/api';

export class ApiError extends Error {
  constructor(status, code, message, payload) {
    super(message);
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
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
    response = await fetch(`${BASE}${path}`, options);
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
      payload?.message || `Erreur ${response.status}`,
      payload
    );
  }
  return payload;
}

export const api = {
  health: () => request('/health'),
  setup: (data) => request('/setup', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  pull: (since) => request(`/records${since ? `?since=${encodeURIComponent(since)}` : ''}`),
  put: (id, data) => request(`/records/${encodeURIComponent(id)}`, { method: 'PUT', body: data }),
  remove: (id, rev) => request(`/records/${encodeURIComponent(id)}${Number.isInteger(rev) ? `?rev=${rev}` : ''}`, { method: 'DELETE' }),
  bulk: (items) => request('/records/bulk', { method: 'POST', body: { items } }),
  stats: () => request('/stats'),
  exportAll: () => request('/export'),
  importData: (payload, mode) => request('/import', { method: 'POST', body: { payload, mode } }),
  backups: () => request('/backups'),
  createBackup: () => request('/backups', { method: 'POST' }),
  restoreBackup: (id) => request(`/backups/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  deleteBackup: (id) => request(`/backups/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  sessions: () => request('/sessions'),
  revokeSessions: (body) => request('/sessions', { method: 'DELETE', body }),
  changePassword: (body) => request('/account/password', { method: 'POST', body }),
  aiStatus: () => request('/ai/status'),
  aiChat: (messages) => request('/ai/chat', { method: 'POST', body: { messages } })
};
