import { api, ApiError } from './api.js';
import { store } from './store.js';
import { ring, bars } from './charts.js';
import { accounts } from './accounts.js';
import { resetCache } from './local.js';

const appEl = document.getElementById('app');
const overlayEl = document.getElementById('overlay');
const toastsEl = document.getElementById('toasts');
const bootEl = document.getElementById('boot');

const state = {
  user: null,
  records: new Map(),
  cursor: '0:',
  route: 'dashboard',
  sync: 'idle',
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  ai: { configured: false, model: '' },
  chat: [],
  taskFilter: 'all',
  installEvent: null,
  accountsList: [],
  lastEmail: ''
};

const ICONS = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  check: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  note: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  spark: 'M12 3v3M12 18v3M4.2 7.5l2.1 2.1M17.7 14.4l2.1 2.1M3 12h3M18 12h3M4.2 16.5l2.1-2.1M17.7 9.6l2.1-2.1M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 8a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  trash: 'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6',
  x: 'M18 6L6 18M6 6l12 12',
  chevron: 'M9 18l6-6-6-6',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  bolt: 'M13 2L3 14h8l-1 8 10-12h-8z',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'
};

function icon(name, size = 18) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.grid}"/></svg>`;
}

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (prefix) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;

function toast(message, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  el.textContent = message;
  toastsEl.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function setSync(status, label) {
  state.sync = status;
  const el = document.getElementById('syncPill');
  if (el) {
    el.dataset.state = status;
    el.innerHTML = `<span class="sync__dot"></span>${esc(label)}`;
  }
}

/* ---------- Donnees ---------- */
const recordsOf = (type) => [...state.records.values()].filter((r) => r.type === type && !r.deleted);
const find = (id) => state.records.get(id) || null;
const sorted = (list, key = 'updatedAt') => [...list].sort((a, b) => (b.data?.[key] || b.updatedAt) - (a.data?.[key] || a.updatedAt));

function settings() {
  const record = find('settings_main');
  return { record, data: record?.data || { accent: 'aurora', density: 'confort', greeting: 'Reprendre le contrôle.' } };
}

function profile() {
  const record = find('profile_main');
  return { record, data: record?.data || { firstName: '', role: '', goal: '' } };
}

function displayName() {
  return profile().data.firstName || state.user?.name || (state.user?.email || '').split('@')[0] || 'vous';
}

function initial() {
  return (displayName()[0] || 'A').toUpperCase();
}

function dayKey(ts) {
  const date = new Date(ts);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function fmtDay(iso) {
  if (!iso) return '';
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);
}

function timeAgo(ts) {
  if (!ts) return '';
  const delta = Math.round((Date.now() - ts) / 1000);
  if (delta < 60) return "à l'instant";
  if (delta < 3600) return `il y a ${Math.floor(delta / 60)} min`;
  if (delta < 86400) return `il y a ${Math.floor(delta / 3600)} h`;
  if (delta < 604800) return `il y a ${Math.floor(delta / 86400)} j`;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(ts));
}

function dueLabel(iso) {
  if (!iso) return '';
  const today = dayKey(Date.now());
  if (iso === today) return "aujourd'hui";
  const diff = Math.round((new Date(`${iso}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000);
  if (diff === 1) return 'demain';
  if (diff === -1) return 'hier';
  if (diff < -1) return `en retard (${fmtDay(iso)})`;
  return fmtDay(iso);
}

/* ---------- Synchronisation ---------- */
async function pullAll() {
  let cursor = null;
  let guard = 0;
  do {
    const page = await api.pull(cursor);
    for (const record of page.records) state.records.set(record.id, record);
    await store.saveRecords(page.records);
    cursor = page.hasMore ? page.cursor : null;
    state.cursor = page.cursor;
    guard += 1;
  } while (cursor && guard < 40);
  await store.setMeta('cursor', state.cursor);
}

async function refresh({ silent = true } = {}) {
  if (!state.user) return;
  setSync('syncing', 'Synchronisation');
  try {
    await pullAll();
    state.online = true;
    setSync(api.mode === 'local' ? 'offline' : 'idle', api.mode === 'local' ? 'Local' : 'Synchronisé');
    if (!silent) toast('Données à jour.');
    render();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      state.user = null;
      renderLogin('Session expirée. Reconnectez-vous.');
      return;
    }
    state.online = false;
    setSync('offline', 'Hors connexion');
  }
}

async function persist(id, type, data, { baseRev = null, force = false } = {}) {
  const previous = find(id);
  const optimistic = {
    id,
    type,
    data,
    rev: previous ? previous.rev : 1,
    updatedAt: Date.now(),
    deleted: false
  };
  state.records.set(id, optimistic);
  render();
  try {
    const result = await api.put(id, { type, data, baseRev, force });
    state.records.set(id, { ...optimistic, rev: result.record.rev, updatedAt: result.record.updatedAt });
    await store.saveRecords([state.records.get(id)]);
    setSync(api.mode === 'local' ? 'offline' : 'idle', api.mode === 'local' ? 'Local' : 'Synchronisé');
    render();
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      await resolveConflict(id, type, data);
      return false;
    }
    if (error instanceof ApiError && error.status === 0) {
      await store.queueOperation({ id, type, data, baseRev });
      setSync('offline', 'En attente');
      toast('Hors connexion : modification conservée localement.', 'err');
      return true;
    }
    if (previous) state.records.set(id, previous);
    else state.records.delete(id);
    render();
    toast(error.message || 'Enregistrement impossible.', 'err');
    return false;
  }
}

async function resolveConflict(id, type, data) {
  try {
    await pullAll();
  } catch {
    // on garde la version locale en copie
  }
  const copyId = uid(type);
  const title = data.title || data.name || 'Sans titre';
  const copy = { ...data, title: `${title} (copie locale)`, conflictOf: id, createdAt: Date.now(), updatedAt: Date.now() };
  state.records.set(copyId, { id: copyId, type, data: copy, rev: 1, updatedAt: Date.now(), deleted: false });
  try {
    const result = await api.put(copyId, { type, data: copy, baseRev: null });
    state.records.set(copyId, { ...state.records.get(copyId), rev: result.record.rev });
  } catch {
    // copie locale conservee en memoire
  }
  toast('Conflit détecté : votre version a été conservée en copie.', 'err');
  render();
}

async function removeRecord(id) {
  const record = find(id);
  if (!record) return;
  const snapshot = { ...record };
  state.records.set(id, { ...record, deleted: true });
  render();
  try {
    await api.remove(id, record.rev);
    await store.removeRecord(id);
    toast('Élément supprimé.');
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      state.records.set(id, snapshot);
      toast('Suppression refusée : élément modifié ailleurs. Resynchronisez.', 'err');
    } else {
      state.records.set(id, snapshot);
      toast('Suppression impossible.', 'err');
    }
    render();
  }
}

async function flushQueue() {
  const queued = await store.queuedOperations();
  if (queued.length === 0 || !state.user) return;
  try {
    const result = await api.bulk(queued.map(({ id, type, data, baseRev }) => ({ id, type, data, baseRev })));
    await store.clearQueue(queued.map((item) => item.key));
    if (result.conflicts.length > 0) {
      toast(`${result.conflicts.length} conflit(s) détecté(s) à la reconnexion.`, 'err');
    }
    await pullAll();
    render();
  } catch {
    setSync('offline', 'En attente');
  }
}

/* ---------- Rendu ---------- */
function navItems() {
  const tasks = recordsOf('task').filter((t) => t.data.status !== 'done').length;
  return [
    { route: 'dashboard', label: 'Tableau de bord', short: 'Bord', icon: 'grid' },
    { route: 'tasks', label: 'Tâches', short: 'Tâches', icon: 'check', count: tasks },
    { route: 'projects', label: 'Projets', short: 'Projets', icon: 'folder' },
    { route: 'notes', label: 'Notes', short: 'Notes', icon: 'note' },
    { route: 'assistant', label: 'Assistant', short: 'IA', icon: 'spark' },
    { route: 'settings', label: 'Réglages', short: 'Réglages', icon: 'settings' }
  ];
}

function shell(view, subtitle) {
  const items = navItems();
  const active = items.find((item) => item.route === state.route) || items[0];
  return `
    <aside class="sidebar">
      <div class="brand">
        <div class="brand__mark">${icon('bolt', 20)}</div>
        <div>
          <div class="brand__name">ATLAS</div>
          <div class="brand__sub">Personal OS</div>
        </div>
      </div>
      <nav class="nav" aria-label="Navigation principale">
        ${items.map((item) => `
          <button class="nav__link ${item.route === state.route ? 'is-active' : ''}" data-action="nav" data-route="${item.route}">
            ${icon(item.icon)}<span>${item.label}</span>
            ${item.count ? `<span class="nav__count">${item.count}</span>` : ''}
          </button>`).join('')}
      </nav>
      <div class="sidebar__foot">
        <div class="userbox">
          <div class="avatar">${esc(initial())}</div>
          <div style="min-width:0">
            <div class="userbox__name">${esc(displayName())}</div>
            <div class="userbox__mail">${esc(state.user?.email || '')}</div>
          </div>
        </div>
        <button class="btn btn--ghost btn--block btn--sm" data-action="switch-account">${icon('user')} Changer de compte</button>
        <button class="btn btn--ghost btn--block btn--sm" data-action="logout">${icon('logout')} Déconnexion</button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div>
          <div class="topbar__title">${esc(active.label)}</div>
          <div class="topbar__sub">${esc(subtitle)}</div>
        </div>
        <div class="topbar__spacer"></div>
        <span class="sync" id="syncPill" data-state="${state.sync === 'idle' ? 'idle' : state.sync}">
          <span class="sync__dot"></span>${state.online ? 'Synchronisé' : 'Hors connexion'}
        </span>
        <button class="btn btn--icon btn--ghost" data-action="nav" data-route="assistant" aria-label="Assistant">${icon('spark')}</button>
        <button class="btn btn--icon btn--ghost" data-action="refresh" aria-label="Synchroniser">${icon('refresh')}</button>
      </header>
      <main class="content">${view}</main>
    </div>

    <nav class="bottomnav" aria-label="Navigation mobile">
      ${items.filter((item) => item.route !== 'assistant').map((item) => `
        <button class="bottomnav__link ${item.route === state.route ? 'is-active' : ''}" data-action="nav" data-route="${item.route}">
          ${icon(item.icon, 21)}<span>${item.short}</span>
        </button>`).join('')}
    </nav>`;
}

function render() {
  if (!state.user) return;
  const routes = {
    dashboard: viewDashboard,
    tasks: viewTasks,
    projects: viewProjects,
    notes: viewNotes,
    assistant: viewAssistant,
    settings: viewSettings
  };
  const current = routes[state.route] ? state.route : 'dashboard';
  const built = routes[current]();
  appEl.innerHTML = shell(built.html, built.subtitle);
  appEl.hidden = false;
  if (current === 'settings') { loadBackups(); loadSessionCount(); }
}

/* ---------- Tableau de bord ---------- */
function viewDashboard() {
  const tasks = recordsOf('task');
  const projects = recordsOf('project');
  const notes = recordsOf('note');
  const open = tasks.filter((t) => t.data.status !== 'done');
  const done = tasks.filter((t) => t.data.status === 'done');
  const activeProjects = projects.filter((p) => p.data.status !== 'termine');
  const ratio = tasks.length ? Math.round((done.length / tasks.length) * 100) : 0;

  const days = [];
  for (let i = 13; i >= 0; i -= 1) {
    const date = new Date(Date.now() - i * 86400000);
    const key = dayKey(date.getTime());
    const count = done.filter((t) => dayKey(t.data.doneAt || t.updatedAt) === key).length;
    days.push({ key, count, label: new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date) });
  }
  const weekDone = done.filter((t) => (t.data.doneAt || t.updatedAt) > Date.now() - 7 * 86400000).length;

  const upcoming = open
    .filter((t) => t.data.due)
    .sort((a, b) => String(a.data.due).localeCompare(String(b.data.due)))
    .slice(0, 5);

  const html = `
    <section class="hero">
      <div>
        <h1>Bonjour, <span class="gradient-text">${esc(displayName())}</span>.</h1>
        <p>${esc(profile().data.goal || 'Votre centre de contrôle personnel : projets, tâches et notes, synchronisés et protégés.')}</p>
      </div>
      <div class="actions">
        <button class="btn" data-action="modal-task">${icon('plus')} Nouvelle tâche</button>
        <button class="btn btn--primary" data-action="modal-note">${icon('note')} Nouvelle note</button>
      </div>
    </section>

    <div class="grid grid--kpi">
      <article class="card kpi">
        <div class="kpi__icon">${icon('folder')}</div>
        <div class="kpi__label">Projets actifs</div>
        <div class="kpi__value">${activeProjects.length}</div>
        <div class="kpi__hint">${projects.length} au total</div>
      </article>
      <article class="card kpi">
        <div class="kpi__icon">${icon('check')}</div>
        <div class="kpi__label">Tâches ouvertes</div>
        <div class="kpi__value">${open.length}</div>
        <div class="kpi__hint">${done.length} terminées</div>
      </article>
      <article class="card kpi">
        <div class="kpi__icon">${icon('bolt')}</div>
        <div class="kpi__label">Terminées · 7 j</div>
        <div class="kpi__value">${weekDone}</div>
        <div class="kpi__hint">rythme hebdomadaire</div>
      </article>
      <article class="card kpi">
        <div class="kpi__icon">${icon('note')}</div>
        <div class="kpi__label">Notes</div>
        <div class="kpi__value">${notes.length}</div>
        <div class="kpi__hint">${notes.filter((n) => n.data.pinned).length} épinglées</div>
      </article>
    </div>

    <div class="grid grid--2" style="margin-top:16px">
      <article class="card">
        <div class="card__head">
          <h2>Activité · 14 jours</h2>
          <div class="spacer"></div>
          <span class="chip chip--blue">${weekDone} cette semaine</span>
        </div>
        ${bars(days.map((d) => d.count), { labels: days.map((d) => d.label) })}
        <div class="inline" style="justify-content:space-between;margin-top:10px">
          <span class="small muted">${esc(days[0].label)}</span>
          <span class="small muted">aujourd’hui</span>
        </div>
      </article>

      <article class="card" style="display:grid;place-items:center;gap:10px">
        <div class="card__head" style="width:100%">
          <h2>Complétion</h2>
        </div>
        ${ring(ratio, { label: 'tâches', sub: `${done.length}/${tasks.length}` })}
        <p class="hint" style="text-align:center;margin:0">Les tâches terminées comptent pour la progression globale.</p>
      </article>
    </div>

    <div class="grid grid--2" style="margin-top:16px">
      <article class="card">
        <div class="card__head">
          <h2>Échéances proches</h2>
          <div class="spacer"></div>
          <button class="btn btn--sm btn--ghost" data-action="nav" data-route="tasks">Tout voir</button>
        </div>
        ${upcoming.length === 0
          ? `<div class="empty"><strong>Rien d’urgent.</strong><span>Ajoutez une échéance à vos tâches pour la voir ici.</span></div>`
          : `<div class="list">${upcoming.map((task) => `
              <div class="row">
                <button class="check" data-action="toggle-task" data-id="${task.id}" aria-label="Terminer">${icon('check', 12)}</button>
                <div class="row__main">
                  <div class="row__title">${esc(task.data.title || 'Sans titre')}</div>
                  <div class="row__meta"><span>${esc(dueLabel(task.data.due))}</span>${task.data.priority === 'haute' ? '<span class="chip chip--red">haute</span>' : ''}</div>
                </div>
              </div>`).join('')}</div>`}
      </article>

      <article class="card">
        <div class="card__head">
          <h2>Projets</h2>
          <div class="spacer"></div>
          <button class="btn btn--sm btn--ghost" data-action="nav" data-route="projects">Gérer</button>
        </div>
        ${activeProjects.length === 0
          ? `<div class="empty"><strong>Aucun projet actif.</strong><span>Créez votre premier projet pour organiser vos tâches.</span></div>`
          : `<div class="stack--sm">${activeProjects.slice(0, 4).map((project) => `
              <div>
                <div class="inline" style="justify-content:space-between;margin-bottom:6px">
                  <span style="font-size:13.5px">${esc(project.data.title || 'Projet')}</span>
                  <span class="small muted">${Number(project.data.progress || 0)}%</span>
                </div>
                <div class="bar"><span style="width:${Math.max(0, Math.min(100, Number(project.data.progress || 0)))}%"></span></div>
              </div>`).join('')}</div>`}
      </article>
    </div>

    <article class="card" style="margin-top:16px">
      <div class="card__head"><h2>Ajout rapide</h2></div>
      <form data-form="quick-task" class="inline">
        <input class="input" name="title" placeholder="Une tâche à ne pas oublier…" required maxlength="160" style="flex:1 1 260px" />
        <select class="select" name="priority" style="flex:0 1 150px">
          <option value="normale">Normale</option>
          <option value="haute">Haute</option>
          <option value="basse">Basse</option>
        </select>
        <button class="btn btn--primary" type="submit">${icon('plus')} Ajouter</button>
      </form>
    </article>`;
  return { html, subtitle: new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()) };
}

/* ---------- Taches ---------- */
function viewTasks() {
  const tasks = recordsOf('task');
  const projects = recordsOf('project');
  const projectName = (id) => projects.find((p) => p.id === id)?.data.title || '';
  const filters = [
    { key: 'all', label: 'Toutes' },
    { key: 'todo', label: 'À faire' },
    { key: 'doing', label: 'En cours' },
    { key: 'done', label: 'Terminées' }
  ];
  const filtered = tasks
    .filter((t) => state.taskFilter === 'all' || (t.data.status || 'todo') === state.taskFilter)
    .sort((a, b) => {
      const order = { haute: 0, normale: 1, basse: 2 };
      const pa = order[a.data.priority || 'normale'] ?? 1;
      const pb = order[b.data.priority || 'normale'] ?? 1;
      if ((a.data.status === 'done') !== (b.data.status === 'done')) return a.data.status === 'done' ? 1 : -1;
      if (pa !== pb) return pa - pb;
      return String(a.data.due || '9999').localeCompare(String(b.data.due || '9999'));
    });

  const html = `
    <section class="hero">
      <div>
        <h1>Tâches</h1>
        <p>${tasks.filter((t) => t.data.status !== 'done').length} en cours · ${tasks.filter((t) => t.data.status === 'done').length} terminées.</p>
      </div>
      <button class="btn btn--primary" data-action="modal-task">${icon('plus')} Nouvelle tâche</button>
    </section>

    <div class="filters" style="margin-bottom:14px">
      ${filters.map((f) => `<button class="chip ${state.taskFilter === f.key ? 'is-active' : ''}" data-action="filter-tasks" data-filter="${f.key}">${f.label}</button>`).join('')}
    </div>

    <article class="card card--flat">
      ${filtered.length === 0
        ? `<div class="empty"><strong>Aucune tâche ici.</strong><span>Changez de filtre ou créez une nouvelle tâche.</span></div>`
        : `<div class="list">${filtered.map((task) => {
            const isDone = task.data.status === 'done';
            const meta = [];
            if (task.data.due) meta.push(`<span>${esc(dueLabel(task.data.due))}</span>`);
            if (task.data.projectId && projectName(task.data.projectId)) meta.push(`<span>${esc(projectName(task.data.projectId))}</span>`);
            return `
              <div class="row ${isDone ? 'is-done' : ''}">
                <button class="check ${isDone ? 'is-done' : ''}" data-action="toggle-task" data-id="${task.id}" aria-label="${isDone ? 'Rouvrir' : 'Terminer'}">${icon('check', 12)}</button>
                <div class="row__main">
                  <div class="row__title">${esc(task.data.title || 'Sans titre')}</div>
                  <div class="row__meta">
                    ${meta.join('')}
                    <span class="chip ${task.data.priority === 'haute' ? 'chip--red' : task.data.priority === 'basse' ? 'chip--green' : ''}">${esc(task.data.priority || 'normale')}</span>
                  </div>
                </div>
                <button class="btn btn--icon btn--ghost" data-action="edit-task" data-id="${task.id}" aria-label="Modifier">${icon('chevron')}</button>
              </div>`;
          }).join('')}</div>`}
    </article>`;
  return { html, subtitle: 'Priorités, échéances, projets' };
}

/* ---------- Projets ---------- */
function viewProjects() {
  const projects = recordsOf('project');
  const tasks = recordsOf('task');
  const html = `
    <section class="hero">
      <div>
        <h1>Projets</h1>
        <p>Vos chantiers en cours, leur avancement et les tâches rattachées.</p>
      </div>
      <button class="btn btn--primary" data-action="modal-project">${icon('plus')} Nouveau projet</button>
    </section>
    ${projects.length === 0
      ? `<div class="empty"><strong>Aucun projet.</strong><span>Un projet regroupe des tâches et affiche son avancement.</span></div>`
      : `<div class="grid grid--projects">${projects.map((project) => {
          const linked = tasks.filter((t) => t.data.projectId === project.id);
          const done = linked.filter((t) => t.data.status === 'done').length;
          const progress = Number(project.data.progress ?? (linked.length ? Math.round((done / linked.length) * 100) : 0));
          const color = project.data.color || '#6d8dff';
          return `
            <article class="card" style="border-top:2px solid ${esc(color)}">
              <div class="card__head">
                <h2 style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff">${esc(project.data.title || 'Projet')}</h2>
                <div class="spacer"></div>
                <span class="chip ${project.data.status === 'termine' ? 'chip--green' : project.data.status === 'pause' ? 'chip--amber' : 'chip--blue'}">${esc(project.data.status || 'actif')}</span>
              </div>
              <p class="muted small" style="margin:0 0 14px;min-height:34px">${esc(project.data.description || 'Pas de description.')}</p>
              <div class="inline" style="justify-content:space-between;margin-bottom:6px">
                <span class="small muted">${done}/${linked.length} tâches</span>
                <span class="small">${Math.round(progress)}%</span>
              </div>
              <div class="bar"><span style="width:${Math.max(0, Math.min(100, progress))}%"></span></div>
              <div class="actions" style="margin-top:14px">
                <button class="btn btn--sm" data-action="edit-project" data-id="${project.id}">Modifier</button>
                <button class="btn btn--sm btn--danger" data-action="delete" data-id="${project.id}" data-kind="projet">Supprimer</button>
              </div>
            </article>`;
        }).join('')}</div>`}`;
  return { html, subtitle: `${projects.length} projet(s)` };
}

/* ---------- Notes ---------- */
function viewNotes() {
  const notes = sorted(recordsOf('note'), 'updatedAt');
  const pinned = notes.filter((n) => n.data.pinned);
  const others = notes.filter((n) => !n.data.pinned);
  const card = (note) => `
    <article class="card note" data-action="edit-note" data-id="${note.id}">
      <div class="inline" style="justify-content:space-between">
        <span class="chip ${note.data.pinned ? 'chip--violet' : ''}">${note.data.pinned ? 'épinglée' : 'note'}</span>
        <span class="small muted">${esc(timeAgo(note.updatedAt))}</span>
      </div>
      <h3>${esc(note.data.title || 'Sans titre')}</h3>
      <p>${esc(String(note.data.body || '').slice(0, 320))}</p>
    </article>`;
  const html = `
    <section class="hero">
      <div>
        <h1>Notes</h1>
        <p>Idées, comptes rendus, références. Tout est chiffré en transit et rattaché à votre compte.</p>
      </div>
      <button class="btn btn--primary" data-action="modal-note">${icon('plus')} Nouvelle note</button>
    </section>
    ${notes.length === 0
      ? `<div class="empty"><strong>Aucune note.</strong><span>Votre première note peut être une idée de projet.</span></div>`
      : `${pinned.length ? `<div class="card__head"><h2>Épinglées</h2></div><div class="grid grid--notes">${pinned.map(card).join('')}</div><div class="divider"></div>` : ''}
         <div class="grid grid--notes">${others.map(card).join('')}</div>`}`;
  return { html, subtitle: `${notes.length} note(s)` };
}

/* ---------- Assistant ---------- */
function viewAssistant() {
  const messages = state.chat.length === 0
    ? [{ role: 'assistant', content: state.ai.configured
        ? 'Assistant prêt. Vos échanges passent par le serveur ATLAS, la clé du fournisseur ne quitte jamais Cloudflare.'
        : "L’assistant n’est pas encore configuré. Ajoutez une clé côté serveur (variable secrète GROQ_API_KEY) : elle ne sera jamais exposée au navigateur." }]
    : state.chat;
  const html = `
    <section class="hero">
      <div>
        <h1>Assistant</h1>
        <p>Un point d’entrée unique vers votre fournisseur IA, sans clé dans le navigateur.</p>
      </div>
      <span class="chip ${state.ai.configured ? 'chip--green' : 'chip--amber'}">${state.ai.configured ? `actif · ${esc(state.ai.model)}` : 'non configuré'}</span>
    </section>
    ${state.ai.configured ? '' : `
      <div class="notice" style="margin-bottom:14px">
        <div>${icon('alert')}</div>
        <div><strong>Aucune connexion IA simulée.</strong> Pour activer l’assistant, la clé doit être stockée comme secret serveur (<code>GROQ_API_KEY</code>). Tant qu’elle est absente, le serveur répond explicitement « non configuré ».</div>
      </div>`}
    <article class="card card--flat">
      <div class="chat" id="chatLog">
        ${messages.map((m) => `<div class="chat__msg chat__msg--${m.role === 'user' ? 'user' : 'bot'}">${esc(m.content)}</div>`).join('')}
      </div>
      <form data-form="chat" class="chat__input">
        <input class="input" name="message" placeholder="${state.ai.configured ? 'Écrire un message…' : 'Assistant inactif'}" ${state.ai.configured ? '' : 'disabled'} autocomplete="off" />
        <button class="btn btn--primary" type="submit" ${state.ai.configured ? '' : 'disabled'}>${icon('spark')} Envoyer</button>
      </form>
    </article>`;
  requestAnimationFrame(() => {
    const log = document.getElementById('chatLog');
    if (log) log.scrollTop = log.scrollHeight;
  });
  return { html, subtitle: 'Clés côté serveur uniquement' };
}

/* ---------- Reglages ---------- */
function viewSettings() {
  const data = profile().data;
  const html = `
    <section class="hero">
      <div><h1>Réglages</h1><p>Profil, sécurité, sauvegardes et état de l’application.</p></div>
    </section>

    <article class="card" style="margin-bottom:16px">
      <div class="card__head"><h2>Comptes sur cet appareil</h2><div class="spacer"></div><span class="chip chip--blue">${state.accountsList.length}</span></div>
      <p class="hint">Chaque compte possède ses propres projets, tâches et notes. Changer de compte ne supprime aucune donnée.</p>
      <div class="list">
        ${state.accountsList.map((account) => `
          <div class="row">
            <div class="row__main">
              <div class="row__title">${esc(account.name || account.email)}</div>
              <div class="row__meta"><span>${esc(account.email)}</span></div>
            </div>
            <div class="inline">
              ${state.user && account.email === state.user.email
                ? '<span class="chip chip--green">actif</span>'
                : `<button class="btn btn--ghost btn--sm" data-action="pick-account" data-email="${esc(account.email)}">Ouvrir</button>`}
              <button class="btn btn--ghost btn--sm" data-action="forget-account" data-email="${esc(account.email)}">Oublier</button>
            </div>
          </div>`).join('')}
      </div>
      <div class="divider"></div>
      <button class="btn btn--block" data-action="add-account">${icon('plus')} Ajouter un compte</button>
    </article>

    <div class="grid grid--2">
      <article class="card">
        <div class="card__head"><h2>Profil</h2></div>
        <form data-form="profile">
          <div class="field"><label class="label" for="firstName">Prénom affiché</label><input class="input" id="firstName" name="firstName" value="${esc(data.firstName || '')}" maxlength="60" /></div>
          <div class="field"><label class="label" for="role">Rôle</label><input class="input" id="role" name="role" value="${esc(data.role || '')}" maxlength="80" placeholder="Fondateur, indépendant…" /></div>
          <div class="field"><label class="label" for="goal">Phrase d’objectif</label><textarea class="textarea" id="goal" name="goal" maxlength="240">${esc(data.goal || '')}</textarea></div>
          <button class="btn btn--primary" type="submit">Enregistrer</button>
        </form>
        <div class="divider"></div>
        <div class="inline" style="justify-content:space-between">
          <div><div class="small">Compte</div><div class="muted small">${esc(state.user.email)}</div></div>
          <button class="btn btn--ghost btn--sm" data-action="logout">${icon('logout')} Déconnexion</button>
        </div>
      </article>

      <article class="card">
        <div class="card__head"><h2>Sécurité</h2><div class="spacer"></div><span class="chip chip--green">${icon('shield', 12)} session active</span></div>
        <form data-form="password">
          <div class="field"><label class="label" for="current">Mot de passe actuel</label><input class="input" id="current" name="current" type="password" autocomplete="current-password" required /></div>
          <div class="field"><label class="label" for="next">Nouveau mot de passe (12 caractères min.)</label><input class="input" id="next" name="next" type="password" autocomplete="new-password" minlength="12" required /></div>
          <button class="btn" type="submit">Changer le mot de passe</button>
        </form>
        <div class="divider"></div>
        <div class="inline" style="justify-content:space-between">
          <div><div class="small">Sessions ouvertes</div><div class="muted small" id="sessionCount">—</div></div>
          <button class="btn btn--ghost btn--sm" data-action="revoke-sessions">Fermer les autres sessions</button>
        </div>
      </article>
    </div>

    <article class="card" style="margin-top:16px">
      <div class="card__head"><h2>Données</h2><div class="spacer"></div><span class="chip chip--blue">${state.records.size} enregistrements</span></div>
      <div class="actions">
        <button class="btn" data-action="export">${icon('download')} Exporter en JSON</button>
        <button class="btn" data-action="import">${icon('upload')} Importer un JSON</button>
        <button class="btn" data-action="backup">${icon('shield')} Sauvegarder maintenant</button>
        <button class="btn btn--ghost" data-action="refresh">${icon('refresh')} Synchroniser</button>
      </div>
      <input type="file" id="importFile" accept="application/json,.json" class="hide" />
      <div class="divider"></div>
      <div class="card__head"><h2>Sauvegardes serveur</h2><div class="spacer"></div><span class="small muted">10 dernières</span></div>
      <div id="backupList" class="list"><div class="small muted">Chargement…</div></div>
    </article>

    <div class="grid grid--2" style="margin-top:16px">
      <article class="card">
        <div class="card__head"><h2>Application</h2></div>
        <div class="stack--sm small">
          <div class="inline" style="justify-content:space-between"><span class="muted">Version</span><span class="mono">2.0.0</span></div>
          <div class="inline" style="justify-content:space-between"><span class="muted">Hébergement</span><span>Cloudflare Pages</span></div>
          <div class="inline" style="justify-content:space-between"><span class="muted">Base</span><span>Cloudflare D1</span></div>
          <div class="inline" style="justify-content:space-between"><span class="muted">Sessions</span><span>cookie HttpOnly · 30 j</span></div>
          <div class="inline" style="justify-content:space-between"><span class="muted">Assistant IA</span><span>${state.ai.configured ? 'configuré' : 'non configuré'}</span></div>
        </div>
        <div class="divider"></div>
        <button class="btn btn--block" data-action="install">${icon('download')} Installer l’application</button>
        <p class="hint" style="margin-top:10px">Sur iPhone : Partager → « Sur l’écran d’accueil ». Sur Android ou ordinateur : bouton du navigateur.</p>
      </article>

      <article class="card">
        <div class="card__head"><h2>Bonnes pratiques</h2></div>
        <ul class="small muted" style="margin:0;padding-left:18px;line-height:1.9">
          <li>Un seul compte autorisé, inscription publique fermée.</li>
          <li>Mot de passe de 12 caractères minimum, jamais réutilisé.</li>
          <li>Les clés IA restent des secrets serveur, hors dépôt Git.</li>
          <li>Export JSON à conserver hors ligne pour vos archives.</li>
        </ul>
      </article>
    </div>`;
  return { html, subtitle: 'Profil · sécurité · données' };
}

async function loadBackups() {
  const target = document.getElementById('backupList');
  if (!target) return;
  try {
    const { backups } = await api.backups();
    if (!backups.length) {
      target.innerHTML = '<div class="small muted">Aucune sauvegarde pour le moment.</div>';
      return;
    }
    target.innerHTML = backups.map((b) => `
      <div class="row">
        <div class="row__main">
          <div class="row__title">${esc(new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(b.createdAt)))}</div>
          <div class="row__meta"><span>${b.recordsCount} enregistrements</span><span>${Math.round(b.bytes / 1024)} Ko</span><span>${esc(b.kind)}</span></div>
        </div>
        <button class="btn btn--sm" data-action="restore" data-id="${b.id}">Restaurer</button>
        <button class="btn btn--sm btn--danger" data-action="delete-backup" data-id="${b.id}" aria-label="Supprimer">${icon('trash', 14)}</button>
      </div>`).join('');
  } catch {
    target.innerHTML = '<div class="small muted">Sauvegardes indisponibles hors connexion.</div>';
  }
}

async function loadSessionCount() {
  const target = document.getElementById('sessionCount');
  if (!target) return;
  try {
    const { sessions } = await api.sessions();
    target.textContent = `${sessions.length} session(s)`;
  } catch {
    target.textContent = '—';
  }
}

/* ---------- Modales ---------- */
function openModal(html) {
  overlayEl.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  overlayEl.hidden = false;
  const first = overlayEl.querySelector('input, textarea, select');
  if (first) setTimeout(() => first.focus(), 60);
}

function closeModal() {
  overlayEl.hidden = true;
  overlayEl.innerHTML = '';
}

function modalTask(task = null) {
  const projects = recordsOf('project');
  const data = task?.data || {};
  openModal(`
    <h2>${task ? 'Modifier la tâche' : 'Nouvelle tâche'}</h2>
    <p class="modal__sub">Rattachez-la à un projet et fixez une échéance.</p>
    <form data-form="task" data-id="${task?.id || ''}">
      <div class="field"><label class="label" for="tTitle">Intitulé</label><input class="input" id="tTitle" name="title" value="${esc(data.title || '')}" required maxlength="160" /></div>
      <div class="inline">
        <div class="field"><label class="label" for="tProject">Projet</label>
          <select class="select" id="tProject" name="projectId">
            <option value="">Aucun</option>
            ${projects.map((p) => `<option value="${p.id}" ${data.projectId === p.id ? 'selected' : ''}>${esc(p.data.title)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label class="label" for="tPriority">Priorité</label>
          <select class="select" id="tPriority" name="priority">
            ${['haute', 'normale', 'basse'].map((p) => `<option value="${p}" ${(data.priority || 'normale') === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="inline">
        <div class="field"><label class="label" for="tDue">Échéance</label><input class="input" id="tDue" name="due" type="date" value="${esc(data.due || '')}" /></div>
        <div class="field"><label class="label" for="tStatus">Statut</label>
          <select class="select" id="tStatus" name="status">
            <option value="todo" ${(data.status || 'todo') === 'todo' ? 'selected' : ''}>À faire</option>
            <option value="doing" ${data.status === 'doing' ? 'selected' : ''}>En cours</option>
            <option value="done" ${data.status === 'done' ? 'selected' : ''}>Terminée</option>
          </select>
        </div>
      </div>
      <div class="field"><label class="label" for="tNotes">Détails</label><textarea class="textarea" id="tNotes" name="notes" maxlength="2000">${esc(data.notes || '')}</textarea></div>
      <div class="modal__foot">
        ${task ? `<button type="button" class="btn btn--danger" data-action="delete" data-id="${task.id}" data-kind="tâche">Supprimer</button>` : ''}
        <button type="button" class="btn btn--ghost" data-action="close-modal">Annuler</button>
        <button class="btn btn--primary" type="submit">Enregistrer</button>
      </div>
    </form>`);
}

function modalProject(project = null) {
  const data = project?.data || {};
  openModal(`
    <h2>${project ? 'Modifier le projet' : 'Nouveau projet'}</h2>
    <p class="modal__sub">L’avancement s’affiche sur le tableau de bord.</p>
    <form data-form="project" data-id="${project?.id || ''}">
      <div class="field"><label class="label" for="pTitle">Nom</label><input class="input" id="pTitle" name="title" value="${esc(data.title || '')}" required maxlength="120" /></div>
      <div class="field"><label class="label" for="pDesc">Description</label><textarea class="textarea" id="pDesc" name="description" maxlength="600">${esc(data.description || '')}</textarea></div>
      <div class="inline">
        <div class="field"><label class="label" for="pStatus">Statut</label>
          <select class="select" id="pStatus" name="status">
            ${['actif', 'pause', 'termine'].map((s) => `<option value="${s}" ${(data.status || 'actif') === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label class="label" for="pProgress">Avancement (%)</label><input class="input" id="pProgress" name="progress" type="number" min="0" max="100" value="${Number(data.progress || 0)}" /></div>
        <div class="field"><label class="label" for="pColor">Couleur</label><input class="input" id="pColor" name="color" type="color" value="${esc(data.color || '#6d8dff')}" style="height:44px;padding:4px" /></div>
      </div>
      <div class="modal__foot">
        ${project ? `<button type="button" class="btn btn--danger" data-action="delete" data-id="${project.id}" data-kind="projet">Supprimer</button>` : ''}
        <button type="button" class="btn btn--ghost" data-action="close-modal">Annuler</button>
        <button class="btn btn--primary" type="submit">Enregistrer</button>
      </div>
    </form>`);
}

function modalNote(note = null) {
  const data = note?.data || {};
  openModal(`
    <h2>${note ? 'Modifier la note' : 'Nouvelle note'}</h2>
    <p class="modal__sub">Titre court, contenu libre.</p>
    <form data-form="note" data-id="${note?.id || ''}">
      <div class="field"><label class="label" for="nTitle">Titre</label><input class="input" id="nTitle" name="title" value="${esc(data.title || '')}" required maxlength="140" /></div>
      <div class="field"><label class="label" for="nBody">Contenu</label><textarea class="textarea" id="nBody" name="body" style="min-height:180px" maxlength="20000">${esc(data.body || '')}</textarea></div>
      <div class="inline">
        <label class="inline" style="gap:8px"><input type="checkbox" name="pinned" ${data.pinned ? 'checked' : ''} /> Épingler</label>
      </div>
      <div class="modal__foot">
        ${note ? `<button type="button" class="btn btn--danger" data-action="delete" data-id="${note.id}" data-kind="note">Supprimer</button>` : ''}
        <button type="button" class="btn btn--ghost" data-action="close-modal">Annuler</button>
        <button class="btn btn--primary" type="submit">Enregistrer</button>
      </div>
    </form>`);
}

/* ---------- Actions ---------- */
async function saveTask(form) {
  const id = form.dataset.id || uid('task');
  const existing = find(id);
  const values = new FormData(form);
  const status = String(values.get('status') || 'todo');
  const data = {
    ...(existing?.data || {}),
    title: String(values.get('title') || '').trim(),
    projectId: String(values.get('projectId') || ''),
    priority: String(values.get('priority') || 'normale'),
    due: String(values.get('due') || ''),
    status,
    notes: String(values.get('notes') || ''),
    createdAt: existing?.data?.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  if (status === 'done' && !data.doneAt) data.doneAt = Date.now();
  if (status !== 'done') data.doneAt = null;
  closeModal();
  await persist(id, 'task', data, { baseRev: existing ? existing.rev : null });
  toast(existing ? 'Tâche mise à jour.' : 'Tâche créée.');
}

async function saveProject(form) {
  const id = form.dataset.id || uid('project');
  const existing = find(id);
  const values = new FormData(form);
  const data = {
    ...(existing?.data || {}),
    title: String(values.get('title') || '').trim(),
    description: String(values.get('description') || ''),
    status: String(values.get('status') || 'actif'),
    progress: Math.max(0, Math.min(100, Number(values.get('progress') || 0))),
    color: String(values.get('color') || '#6d8dff'),
    createdAt: existing?.data?.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  closeModal();
  await persist(id, 'project', data, { baseRev: existing ? existing.rev : null });
  toast(existing ? 'Projet mis à jour.' : 'Projet créé.');
}

async function saveNote(form) {
  const id = form.dataset.id || uid('note');
  const existing = find(id);
  const values = new FormData(form);
  const data = {
    ...(existing?.data || {}),
    title: String(values.get('title') || '').trim(),
    body: String(values.get('body') || ''),
    pinned: values.get('pinned') === 'on',
    createdAt: existing?.data?.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  closeModal();
  await persist(id, 'note', data, { baseRev: existing ? existing.rev : null });
  toast(existing ? 'Note mise à jour.' : 'Note créée.');
}

async function toggleTask(id) {
  const task = find(id);
  if (!task) return;
  const done = task.data.status === 'done';
  const data = {
    ...task.data,
    status: done ? 'todo' : 'done',
    doneAt: done ? null : Date.now(),
    updatedAt: Date.now()
  };
  await persist(id, 'task', data, { baseRev: task.rev });
}

async function saveProfile(form) {
  const values = new FormData(form);
  const existing = profile().record;
  const data = {
    firstName: String(values.get('firstName') || '').trim(),
    role: String(values.get('role') || '').trim(),
    goal: String(values.get('goal') || '').trim()
  };
  await persist('profile_main', 'profile', data, { baseRev: existing ? existing.rev : null });
  toast('Profil enregistré.');
}

async function changePassword(form) {
  const values = new FormData(form);
  try {
    await api.changePassword({ current: values.get('current'), next: values.get('next') });
    form.reset();
    toast('Mot de passe modifié. Les autres sessions sont fermées.');
  } catch (error) {
    toast(error.message || 'Modification impossible.', 'err');
  }
}

async function sendChat(form) {
  const input = form.querySelector('input[name="message"]');
  const message = String(input.value || '').trim();
  if (!message) return;
  input.value = '';
  state.chat.push({ role: 'user', content: message });
  state.chat.push({ role: 'assistant', content: '…' });
  render();
  try {
    const { reply } = await api.aiChat(state.chat.slice(0, -1).map(({ role, content }) => ({ role, content })));
    state.chat[state.chat.length - 1] = { role: 'assistant', content: reply || 'Réponse vide.' };
  } catch (error) {
    state.chat[state.chat.length - 1] = { role: 'assistant', content: `Erreur : ${error.message}` };
  }
  render();
}

function exportJson() {
  const records = [...state.records.values()].filter((r) => !r.deleted).map((r) => ({ id: r.id, type: r.type, data: r.data }));
  const blob = new Blob([JSON.stringify({ app: 'atlas-os', version: '2.0.0', exportedAt: new Date().toISOString(), records }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `atlas-os-${dayKey(Date.now())}.json`;
  link.click();
  URL.revokeObjectURL(url);
  toast('Export téléchargé.');
}

async function importJson(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    toast('Fichier trop volumineux (5 Mo max).', 'err');
    return;
  }
  const text = await file.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    toast('JSON invalide.', 'err');
    return;
  }
  const mode = window.confirm('Remplacer toutes les données actuelles ?\n\nOK = remplacer · Annuler = fusionner') ? 'replace' : 'merge';
  try {
    const result = await api.importData(payload, mode);
    await pullAll();
    render();
    toast(`${result.imported} enregistrement(s) importé(s).`);
  } catch (error) {
    toast(error.message || 'Import refusé.', 'err');
  }
}

/* ---------- Authentification ---------- */
function authShell(inner) {
  return `
    <div class="auth">
      <div class="auth__card">
        <div class="auth__logo">
          <div class="brand__mark">${icon('bolt', 20)}</div>
          <div><strong>ATLAS</strong><span>Personal operating system</span></div>
        </div>
        ${inner}
      </div>
    </div>`;
}

function accountChoices() {
  if (!state.accountsList.length) return '';
  return '<div class="accounts">' + state.accountsList.map((account) => {
    const label = account.name || account.email;
    const tag = account.email === state.lastEmail ? '<span class="account__tag">dernier</span>' : '';
    return '<button class="account" type="button" data-action="pick-account" data-email="' + esc(account.email) + '">' +
      '<span class="account__avatar">' + esc(label.slice(0, 1).toUpperCase()) + '</span>' +
      '<span class="account__body"><span class="account__name">' + esc(label) + '</span>' +
      '<span class="account__mail">' + esc(account.email) + '</span></span>' + tag + '</button>';
  }).join('') + '</div>';
}

function renderLogin(message = '') {
  appEl.hidden = false;
  bootEl.hidden = true;
  appEl.innerHTML = authShell(`
    <h1>Connexion</h1>
    <p class="lead">Choisissez un compte ou entrez une autre adresse. Vos données restent attachées à chaque compte.</p>
    ${accountChoices()}
    <p class="auth__error" ${message ? '' : 'hidden'}>${esc(message)}</p>
    <form data-form="login">
      <div class="field"><label class="label" for="email">Adresse e-mail</label><input class="input" id="email" name="email" type="email" autocomplete="username" value="${esc(state.lastEmail || '')}" required /></div>
      <div class="field"><label class="label" for="password">Mot de passe</label><input class="input" id="password" name="password" type="password" autocomplete="current-password" required /></div>
      <button class="btn btn--primary btn--block" type="submit">Entrer dans ATLAS</button>
    </form>
    <button class="btn btn--ghost btn--block" type="button" data-action="add-account">Créer un autre compte</button>
    <p class="auth__foot">Changer de compte ne supprime rien : chaque compte garde ses projets, ses tâches et ses notes.</p>`);
  const password = appEl.querySelector('#password');
  if (password && document.activeElement === document.body) password.focus();
}

function renderRegister({ first = false, token = false, message = '' } = {}) {
  appEl.hidden = false;
  bootEl.hidden = true;
  appEl.innerHTML = authShell(`
    <h1>${first ? 'Votre compte' : 'Nouveau compte'}</h1>
    <p class="lead">${first ? 'Créez le compte qui protège ATLAS sur cet appareil. Les données déjà présentes sont reprises automatiquement.' : 'Un compte de plus sur cet appareil. Ses données restent séparées de celles des autres comptes.'}</p>
    <p class="auth__error" data-role="error" ${message ? '' : 'hidden'}>${esc(message)}</p>
    <form data-form="register">
      <div class="field"><label class="label" for="rName">Prénom</label><input class="input" id="rName" name="name" maxlength="60" autocomplete="given-name" /></div>
      <div class="field"><label class="label" for="rEmail">Adresse e-mail</label><input class="input" id="rEmail" name="email" type="email" autocomplete="username" required /></div>
      <div class="field"><label class="label" for="rPassword">Mot de passe (12 caractères minimum)</label><input class="input" id="rPassword" name="password" type="password" minlength="12" autocomplete="new-password" required /></div>
      <div class="field"><label class="label" for="rConfirm">Confirmer le mot de passe</label><input class="input" id="rConfirm" name="confirm" type="password" minlength="12" autocomplete="new-password" required /></div>
      ${token ? '<div class="field"><label class="label" for="rToken">Jeton d’installation</label><input class="input" id="rToken" name="token" autocomplete="off" required /></div>' : ''}
      <button class="btn btn--primary btn--block" type="submit">Créer le compte</button>
    </form>
    <button class="btn btn--ghost btn--block" type="button" data-action="switch-account">J’ai déjà un compte</button>
    <p class="auth__foot">Le mot de passe protège l’accès à ce compte. Il n’est jamais stocké en clair.</p>`);
}

function renderSetup() {
  renderRegister({ first: true, token: api.mode === 'server' });
}

/* ---------- Demarrage ---------- */
async function openAccount(account) {
  store.setNamespace(accounts.namespaceFor(account.email));
  resetCache();
  state.records.clear();
  state.cursor = '0:';
  state.user = { email: account.email, name: account.name || '' };
  state.lastEmail = account.email;
  await pullAll();
  state.online = true;
  bootEl.hidden = true;
  render();
}

async function start() {
  try {
    const health = await api.health();
    accounts.setMode(api.mode);
    state.accountsList = await accounts.list();

    if (api.mode === 'local') {
      const current = await accounts.current();
      state.lastEmail = current ? current.email : (state.accountsList[0] ? state.accountsList[0].email : '');
      if (!current) {
        renderRegister({ first: state.accountsList.length === 0 });
        return;
      }
      await openAccount(current);
      setSync('offline', 'Local');
      return;
    }

    if (health.setupRequired) {
      renderSetup();
      return;
    }
    state.ai = { configured: health.configured.ai, model: '' };
    try {
      const me = await api.me();
      state.user = me.user;
      state.lastEmail = me.user.email;
      await accounts.remember({ email: me.user.email, name: me.user.name }).catch(() => {});
      state.accountsList = await accounts.list();
      await pullAll();
      state.online = true;
      setSync('idle', 'Synchronisé');
      const ai = await api.aiStatus().catch(() => null);
      if (ai) state.ai = { configured: ai.configured, model: ai.model };
      bootEl.hidden = true;
      render();
      await flushQueue();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        renderLogin();
        return;
      }
      const cached = await store.allRecords().catch(() => []);
      if (cached.length) {
        for (const record of cached) state.records.set(record.id, record);
        state.user = { email: state.lastEmail || '', name: '' };
        state.online = false;
        bootEl.hidden = true;
        render();
        setSync('offline', 'Hors connexion');
        toast('Mode hors connexion : cache local affiché.', 'err');
      } else {
        bootEl.hidden = true;
        renderLogin('Serveur indisponible. Réessayez dans un instant.');
      }
    }
  } catch (error) {
    bootEl.hidden = true;
    appEl.hidden = false;
    appEl.innerHTML = authShell(`
      <h1>ATLAS indisponible</h1>
      <p class="lead">${esc(error.message || 'Impossible de démarrer l’application.')}</p>
      <button class="btn btn--primary btn--block" data-action="refresh">Réessayer</button>`);
  }
}

/* ---------- Evenements ---------- */
document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.form;
  try {
    if (kind === 'login') {
      const values = new FormData(form);
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        await api.login({ email: values.get('email'), password: values.get('password') });
        const me = await api.me();
        state.user = me.user;
        state.lastEmail = me.user.email;
        state.accountsList = await accounts.list();
        await openAccount({ email: me.user.email, name: me.user.name });
        const ai = await api.aiStatus().catch(() => null);
        if (ai) state.ai = { configured: ai.configured, model: ai.model };
        render();
        toast('Connecté : ' + me.user.email);
      } catch (error) {
        renderLogin(error.status === 429 ? 'Trop de tentatives. Réessayez dans 15 minutes.' : 'Adresse ou mot de passe incorrect.');
      }
      return;
    }
    if (kind === 'register') {
      const values = new FormData(form);
      const password = String(values.get('password') || '');
      const confirm = String(values.get('confirm') || '');
      const box = document.querySelector('[data-role="error"]');
      const showError = (message) => {
        if (box) {
          box.hidden = false;
          box.textContent = message;
        }
      };
      if (password !== confirm) {
        showError('Les deux mots de passe ne correspondent pas.');
        return;
      }
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const result = await api.register({
          name: values.get('name'),
          email: values.get('email'),
          password,
          token: values.get('token') || undefined
        });
        const me = await api.me();
        state.user = me.user;
        state.lastEmail = me.user.email;
        state.accountsList = await accounts.list();
        await openAccount({ email: me.user.email, name: me.user.name });
        toast(result && result.migrated ? 'Compte créé. ' + result.migrated + ' élément(s) repris de l’ancienne version.' : 'Compte créé. Bienvenue dans ATLAS.');
        render();
      } catch (error) {
        button.disabled = false;
        showError(error.message || 'Création impossible.');
      }
      return;
    }
    if (kind === 'setup') {
      const values = new FormData(form);
      try {
        await api.setup({
          name: values.get('name'),
          email: values.get('email'),
          password: values.get('password'),
          token: values.get('token')
        });
        const me = await api.me();
        state.user = me.user;
        await pullAll();
        render();
        toast('Compte créé. Bienvenue dans ATLAS.');
      } catch (error) {
        const box = document.querySelector('[data-role="error"]');
        if (box) {
          box.hidden = false;
          box.textContent = error.message || 'Installation impossible.';
        }
      }
      return;
    }
    if (kind === 'task') return saveTask(form);
    if (kind === 'project') return saveProject(form);
    if (kind === 'note') return saveNote(form);
    if (kind === 'profile') return saveProfile(form);
    if (kind === 'password') return changePassword(form);
    if (kind === 'chat') return sendChat(form);
    if (kind === 'quick-task') {
      const values = new FormData(form);
      const title = String(values.get('title') || '').trim();
      if (!title) return;
      const id = uid('task');
      form.reset();
      await persist(id, 'task', {
        title,
        status: 'todo',
        priority: String(values.get('priority') || 'normale'),
        createdAt: Date.now(),
        updatedAt: Date.now()
      }, { baseRev: null });
      toast('Tâche ajoutée.');
    }
  } catch (error) {
    toast(error.message || 'Action impossible.', 'err');
  }
});

document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) {
    if (event.target === overlayEl) closeModal();
    return;
  }
  const action = target.dataset.action;
  const id = target.dataset.id;
  try {
    switch (action) {
      case 'nav':
        state.route = target.dataset.route;
        if (location.hash !== `#/${state.route}`) history.replaceState(null, '', `#/${state.route}`);
        render();
        break;
      case 'modal-task': modalTask(); break;
      case 'modal-project': modalProject(); break;
      case 'modal-note': modalNote(); break;
      case 'edit-task': modalTask(find(id)); break;
      case 'edit-project': modalProject(find(id)); break;
      case 'edit-note': modalNote(find(id)); break;
      case 'close-modal': closeModal(); break;
      case 'toggle-task': await toggleTask(id); break;
      case 'filter-tasks': state.taskFilter = target.dataset.filter; render(); break;
      case 'delete':
        if (window.confirm(`Supprimer ce ${target.dataset.kind || 'élément'} ?`)) {
          closeModal();
          await removeRecord(id);
        }
        break;
      case 'refresh': await refresh({ silent: false }); break;
      case 'logout':
        await api.logout().catch(() => {});
        state.user = null;
        state.records.clear();
        resetCache();
        renderLogin();
        break;
      case 'switch-account':
        state.accountsList = await accounts.list();
        renderLogin();
        break;
      case 'add-account':
        renderRegister({ first: false });
        break;
      case 'pick-account':
        state.lastEmail = target.dataset.email || '';
        state.accountsList = await accounts.list();
        renderLogin();
        break;
      case 'forget-account': {
        const email = target.dataset.email || '';
        if (!email) break;
        if (!window.confirm('Oublier le compte ' + email + ' sur cet appareil ?\nSes données locales seront supprimées. Exportez-les avant si nécessaire.')) break;
        const password = window.prompt('Mot de passe de ' + email + ' pour confirmer :') || '';
        try {
          await accounts.forget({ email, password });
          if (state.user && state.user.email === email) {
            await api.logout().catch(() => {});
            state.user = null;
            state.records.clear();
          }
          state.accountsList = await accounts.list();
          toast('Compte oublié sur cet appareil.');
          if (state.user) render();
          else renderLogin();
        } catch (error) {
          toast(error.message || 'Suppression impossible.', 'err');
        }
        break;
      }
      case 'export': exportJson(); break;
      case 'import': document.getElementById('importFile')?.click(); break;
      case 'backup':
        try {
          await api.createBackup();
          toast('Sauvegarde créée.');
          loadBackups();
        } catch (error) { toast(error.message || 'Sauvegarde impossible.', 'err'); }
        break;
      case 'restore':
        if (window.confirm('Restaurer cette sauvegarde ? Les données actuelles seront sauvegardées puis remplacées.')) {
          try {
            await api.restoreBackup(id);
            await pullAll();
            render();
            toast('Sauvegarde restaurée.');
          } catch (error) { toast(error.message || 'Restauration impossible.', 'err'); }
        }
        break;
      case 'delete-backup':
        if (window.confirm('Supprimer cette sauvegarde ?')) {
          try { await api.deleteBackup(id); loadBackups(); } catch { toast('Suppression impossible.', 'err'); }
        }
        break;
      case 'revoke-sessions':
        try {
          const { sessions } = await api.sessions();
          const others = sessions.filter((s) => !s.current).length;
          if (others === 0) { toast('Aucune autre session ouverte.'); break; }
          await api.revokeSessions({ all: true });
          loadSessionCount();
          toast(`${others} session(s) fermée(s).`);
        } catch { toast('Action impossible.', 'err'); }
        break;
      case 'install':
        if (state.installEvent) {
          state.installEvent.prompt();
        } else {
          toast("Utilisez le menu du navigateur : « Installer l'application » ou « Sur l'écran d'accueil ».");
        }
        break;
      default:
        break;
    }
  } catch (error) {
    toast(error.message || 'Action impossible.', 'err');
  }
});

document.addEventListener('change', (event) => {
  if (event.target.id === 'importFile') importJson(event.target.files?.[0]);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !overlayEl.hidden) closeModal();
});

window.addEventListener('online', async () => {
  state.online = true;
  setSync('syncing', 'Reconnexion');
  await flushQueue();
  await refresh({ silent: true });
});
window.addEventListener('offline', () => {
  state.online = false;
  setSync('offline', 'Hors connexion');
});
window.addEventListener('focus', () => {
  if (state.user && document.visibilityState === 'visible') refresh({ silent: true });
});
window.addEventListener('hashchange', () => {
  const route = location.hash.replace('#/', '');
  if (route && ['dashboard', 'tasks', 'projects', 'notes', 'assistant', 'settings'].includes(route)) {
    state.route = route;
    render();
  }
});
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  state.installEvent = event;
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

const initialRoute = location.hash.replace('#/', '');
if (['dashboard', 'tasks', 'projects', 'notes', 'assistant', 'settings'].includes(initialRoute)) {
  state.route = initialRoute;
}

setInterval(() => {
  if (state.user && document.visibilityState === 'visible') refresh({ silent: true });
}, 45000);

start();
