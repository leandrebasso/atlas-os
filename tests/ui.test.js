import test from 'node:test';
import assert from 'node:assert/strict';

// Verifie que le client demarre et affiche le bon ecran, sans navigateur :
// DOM minimal, fetch simule, modules reels.

function makeElement() {
  const el = {
    id: '',
    hidden: false,
    dataset: {},
    _html: '',
    textContent: '',
    classList: { add() {}, remove() {}, contains() { return false; } },
    style: {},
    set innerHTML(value) { this._html = value; },
    get innerHTML() { return this._html; },
    appendChild() {},
    remove() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    closest() { return null; },
    focus() {},
    reset() {},
    click() {}
  };
  return el;
}

function installDom() {
  const elements = new Map();
  globalThis.document = {
    visibilityState: 'visible',
    getElementById(id) {
      if (!elements.has(id)) {
        const el = makeElement();
        el.id = id;
        elements.set(id, el);
      }
      return elements.get(id);
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return makeElement(); },
    addEventListener() {}
  };
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.dispatchEvent = () => true;
  globalThis.location = { hash: '', protocol: 'https:', origin: 'https://atlas.test' };
  globalThis.history = { replaceState() {} };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, serviceWorker: { register: () => Promise.resolve() } }, configurable: true });
  globalThis.requestAnimationFrame = (cb) => cb();
  globalThis.confirm = () => false;
  globalThis.setInterval = () => 0;
  return elements;
}

function mockFetch(handler) {
  globalThis.fetch = async (url, options = {}) => {
    const result = handler(String(url), options);
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'content-type': 'application/json' }
    });
  };
}

test('le client affiche la creation de compte quand la base est vide', async () => {
  const elements = installDom();
  mockFetch((url) => {
    if (url.endsWith('/api/health')) {
      return { status: 200, body: { ok: true, setupRequired: true, configured: { database: true, ai: false } } };
    }
    return { status: 404, body: { ok: false, error: 'not_found' } };
  });
  await import(`../public/assets/app.js?boot=setup-${Date.now()}`);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const app = elements.get('app');
  assert.ok(app, 'le conteneur app doit exister');
  assert.match(app.innerHTML, /Votre compte/);
  assert.match(app.innerHTML, /Jeton d’installation/);
  assert.match(app.innerHTML, /Créer le compte/);
  assert.equal(elements.get('boot').hidden, true);
});

test('le client affiche la connexion quand un compte existe deja', async () => {
  const elements = installDom();
  mockFetch((url) => {
    if (url.endsWith('/api/health')) {
      return { status: 200, body: { ok: true, setupRequired: false, configured: { database: true, ai: false } } };
    }
    if (url.endsWith('/api/auth/me')) {
      return { status: 401, body: { ok: false, error: 'unauthenticated', message: 'Connexion requise.' } };
    }
    return { status: 404, body: { ok: false, error: 'not_found' } };
  });
  await import(`../public/assets/app.js?boot=login-${Date.now()}`);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const app = elements.get('app');
  assert.match(app.innerHTML, /Connexion/);
  assert.match(app.innerHTML, /Créer un autre compte/);
  assert.match(app.innerHTML, /Changer de compte ne supprime rien/);
  assert.doesNotMatch(app.innerHTML, /Votre compte/);
});
