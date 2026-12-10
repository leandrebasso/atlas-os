// Adaptateur minimal : expose l'API de Cloudflare D1 au-dessus de node:sqlite.
// Il permet d'executer la vraie logique serveur (SQL inclus) dans les tests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function createTestDb() {
  const sqlite = new DatabaseSync(':memory:');
  const schema = readFileSync(new URL('../../schema.sql', import.meta.url), 'utf8');
  sqlite.exec(schema);

  function bindable(sql, args) {
    const statement = sqlite.prepare(sql);
    return {
      async all() {
        return { results: statement.all(...args), success: true };
      },
      async first() {
        const row = statement.get(...args);
        return row === undefined ? null : row;
      },
      async run() {
        const info = statement.run(...args);
        return { success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
      }
    };
  }

  const db = {
    prepare(sql) {
      return {
        ...bindable(sql, []),
        bind: (...args) => bindable(sql, args)
      };
    },
    async batch(statements) {
      return Promise.all(statements.map((statement) => statement.all()));
    },
    sqlite
  };
  return db;
}
