// Creation idempotente du schema D1 au premier appel.
// Les instructions sont volontairement sans "PRAGMA" : D1 les applique a la
// creation de la base via schema.sql et ce module sert de filet de securite.

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    ip_hash TEXT,
    user_agent TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS records (
    id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    data TEXT NOT NULL,
    rev INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_records_sync ON records(user_id, updated_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_records_type ON records(user_id, type, deleted)`,
  `CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    records_count INTEGER NOT NULL,
    payload TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_snapshots_user ON snapshots(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip_hash TEXT NOT NULL,
    email_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    ok INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_ip ON login_attempts(ip_hash, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    event TEXT NOT NULL,
    ip_hash TEXT,
    created_at INTEGER NOT NULL,
    detail TEXT
  )`
];

let ready = false;

export async function ensureSchema(db) {
  if (ready) return;
  for (const statement of STATEMENTS) {
    await db.prepare(statement).run();
  }
  ready = true;
}

export function resetSchemaCache() {
  ready = false;
}
