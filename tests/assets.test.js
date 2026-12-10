import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.git' || entry === 'node_modules') continue;
    const full = join(dir, entry);
    acc.push(full);
    if (statSync(full).isDirectory()) walk(full, acc);
  }
  return acc;
}

test('les fichiers references par index.html existent', () => {
  const html = readFileSync(join(root, 'public/index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((v) => !/^(?:https?:|data:|#|mailto:)/.test(v));
  assert.ok(refs.length >= 4);
  for (const ref of refs) {
    assert.ok(!ref.startsWith('/'), `les chemins doivent rester relatifs : ${ref}`);
    const path = join(root, 'public', ref.replace(/^\.\//, ''));
    assert.ok(existsSync(path), `fichier manquant : ${ref}`);
  }
});

test('le service worker ne met en cache que des fichiers presents', () => {
  const sw = readFileSync(join(root, 'public/sw.js'), 'utf8');
  const list = sw.slice(sw.indexOf('const SHELL'), sw.indexOf('];'));
  const refs = [...list.matchAll(/^\s*'([^']*)',?$/gm)].map((m) => m[1]);
  assert.ok(refs.length >= 8);
  for (const ref of refs) {
    const path = join(root, 'public', ref);
    assert.ok(existsSync(path), `fichier manquant pour le cache : ${ref || '(racine)'}`);
  }
  assert.ok(sw.includes("url.pathname.includes('/api/')"), 'l API ne doit jamais etre servie depuis le cache');
});

test('le manifeste PWA est valide et installable', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'public/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.ok(manifest.icons.length >= 3);
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(root, 'public', icon.src.replace(/^\.?\//, ''))), `icone manquante : ${icon.src}`);
  }
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
});

test('le .gitignore couvre les secrets et les donnees locales', () => {
  const ignore = readFileSync(join(root, '.gitignore'), 'utf8');
  for (const pattern of ['.dev.vars', '.env', 'node_modules/', '*.sqlite', 'wrangler.toml.bak', '*.pem']) {
    assert.ok(ignore.includes(pattern), `motif absent : ${pattern}`);
  }
});

test('aucun secret en clair dans les fichiers du depot', () => {
  const patterns = [
    /gsk_[A-Za-z0-9]{20,}/,
    /sk-[A-Za-z0-9]{32,}/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /ghp_[A-Za-z0-9]{30,}/,
    /AIza[0-9A-Za-z_-]{30,}/
  ];
  const offenders = [];
  for (const file of walk(root)) {
    if (!statSync(file).isFile()) continue;
    if (/\.(png|jpg|jpeg|webp|gif|ico|woff2?)$/i.test(file)) continue;
    if (file.includes('/.git/')) continue;
    const text = readFileSync(file, 'utf8');
    for (const pattern of patterns) {
      if (pattern.test(text)) offenders.push(`${file} → ${pattern}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('la cle IA n est jamais renvoyee par l API', () => {
  const router = readFileSync(join(root, 'functions/api/_lib/router.js'), 'utf8');
  assert.ok(router.includes('Boolean(env.GROQ_API_KEY)'));
  assert.ok(!/apiKey\s*:/.test(router));
  assert.ok(!router.includes('key: env.GROQ_API_KEY'));
});

test('les routes de donnees exigent une session serveur', () => {
  const router = readFileSync(join(root, 'functions/api/_lib/router.js'), 'utf8');
  const guard = router.indexOf('await requireUser(db, request)');
  assert.ok(guard > 0);
  for (const marker of ["path === 'records'", "path === 'export'", "path === 'import'"]) {
    assert.ok(router.indexOf(marker) > guard, `${marker} doit etre apres le controle de session`);
  }
});

test('le mode local prend le relais sans API', () => {
  const api = readFileSync(join(root, 'public/assets/api.js'), 'utf8');
  const local = readFileSync(join(root, 'public/assets/local.js'), 'utf8');
  assert.ok(api.includes("from './local.js'"), 'api.js doit charger le mode local');
  assert.ok(api.includes("return 'local'"), 'api.js doit basculer en local sans serveur');
  for (const method of ['pull', 'put', 'remove', 'bulk', 'exportAll', 'importData']) {
    assert.ok(local.includes(method + '('), 'le mode local doit implementer ' + method);
  }
});
