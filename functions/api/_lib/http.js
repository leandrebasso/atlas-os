// Helpers HTTP communs aux Pages Functions.
// Aucune dependance externe : compatible Workers et Node 22 (tests).

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer'
};

export class HttpError extends Error {
  constructor(status, code, message, headers = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...headers }
  });
}

export function ok(data = {}, status = 200, headers = {}) {
  return json({ ok: true, ...data }, status, headers);
}

export function fail(status, code, message, headers = {}) {
  return json({ ok: false, error: code, message }, status, headers);
}

export async function readJson(request, limit = 262144) {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new HttpError(415, 'unsupported_media_type', 'Corps JSON attendu.');
  }
  const text = await request.text();
  if (text.length > limit) {
    throw new HttpError(413, 'payload_too_large', 'Requete trop volumineuse.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'JSON invalide.');
  }
}

export function clientIp(request) {
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return cf.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return '0.0.0.0';
}

export async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) out[name] = decodeURIComponent(value);
  }
  return out;
}

// Defense CSRF : SameSite=Lax sur le cookie + verification d'origine sur
// toute methode qui modifie l'etat. Un formulaire HTML tiers ne peut pas
// envoyer du JSON, et l'origine serait de toute facon refusee.
export function assertSameOrigin(request, env) {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  const origin = request.headers.get('origin');
  const url = new URL(request.url);
  const allowed = new Set();
  if (url.origin) allowed.add(url.origin);
  if (env && env.APP_ORIGIN) {
    for (const value of String(env.APP_ORIGIN).split(',')) {
      const trimmed = value.trim();
      if (trimmed) allowed.add(trimmed.replace(/\/$/, ''));
    }
  }
  if (!origin) throw new HttpError(403, 'origin_required', 'Origine de la requete absente.');
  if (!allowed.has(origin.replace(/\/$/, ''))) {
    throw new HttpError(403, 'origin_forbidden', 'Origine de la requete refusee.');
  }
}

export function nowMs() {
  return Date.now();
}

export function newId(bytes = 16) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return [...buffer].map((b) => b.toString(16).padStart(2, '0')).join('');
}
