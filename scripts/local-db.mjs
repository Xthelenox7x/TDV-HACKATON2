import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

class LocalStatement {
  constructor(db, query, params = []) {
    this.db = db;
    this.query = query;
    this.params = params;
  }

  bind(...params) {
    return new LocalStatement(this.db, this.query, params);
  }

  async first() {
    return this.db.prepare(this.query).get(...this.params) ?? null;
  }

  async all() {
    return { results: this.db.prepare(this.query).all(...this.params) };
  }

  async run() {
    const { changes } = this.db.prepare(this.query).run(...this.params);
    return { meta: { changes } };
  }
}

export function localDatabase(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS local_migrations (filename TEXT PRIMARY KEY);');
  for (const file of readdirSync('drizzle').filter(name => name.endsWith('.sql')).sort()) {
    if (db.prepare('SELECT filename FROM local_migrations WHERE filename=?').get(file)) continue;
    db.exec('BEGIN');
    try {
      db.exec(readFileSync('drizzle/' + file, 'utf8'));
      db.prepare('INSERT INTO local_migrations VALUES (?)').run(file);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return {
    prepare: query => new LocalStatement(db, query),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(({ query, params }) => {
          const statement = db.prepare(query);
          if (statement.columns().length) return { results: statement.all(...params) };
          return { results: [], meta: { changes: statement.run(...params).changes } };
        });
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close()
  };
}
