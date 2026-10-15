import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { backupsToDelete, readDatabase } from '../app/lib/backup.ts';

test('keeps 30 days of backups plus one per month for a year', () => {
  const now = new Date('2026-10-14T12:00:00Z');
  const items = [];
  for (let day = 0; day < 400; day += 1) { const date = new Date(now.getTime() - day * 86_400_000); items.push({ key: `k${day}`, createdAt: date.toISOString() }); }
  const deleted = new Set(backupsToDelete(items, now));
  const kept = items.filter(item => !deleted.has(item.key));
  assert.equal(kept.filter(item => item.createdAt >= new Date(now.getTime() - 30 * 86_400_000).toISOString()).length, 31);
  const older = kept.filter(item => item.createdAt < new Date(now.getTime() - 30 * 86_400_000).toISOString());
  assert.equal(older.length, 12);
  assert.equal(new Set(older.map(item => item.createdAt.slice(0, 7))).size, 12);
});

let sqlite = null;
try { sqlite = await import('node:sqlite'); } catch { /* older Node without node:sqlite */ }

test('a backup restores to the same rows', { skip: !sqlite && 'node:sqlite is not available' }, () => {
  const schema = `CREATE TABLE users (email text PRIMARY KEY, name text);
    CREATE TABLE notes (id integer PRIMARY KEY, email text REFERENCES users(email), body text, score real);
    CREATE TABLE d1_migrations (id integer PRIMARY KEY, name text);`;
  const source = new sqlite.DatabaseSync(':memory:');
  source.exec(schema);
  source.exec(`INSERT INTO users VALUES ('a@x', 'O''Brien'), ('b@x', NULL);
    INSERT INTO d1_migrations VALUES (1, '0000_init');`);
  const insert = source.prepare('INSERT INTO notes (email, body, score) VALUES (?, ?, ?)');
  for (let i = 0; i < 1203; i += 1) insert.run(i % 2 ? 'a@x' : 'b@x', `note ${i}; "quoted" \n line`, i / 3);
  // The same calls the Cloudflare D1 binding offers.
  const d1 = { prepare: (sql) => { const statement = source.prepare(sql); let args = []; const api = { bind: (...values) => { args = values; return api; }, all: async () => ({ results: statement.all(...args) }) }; return api; } };
  return readDatabase(d1).then((tables) => {
    assert.equal(tables.notes.rows.length, 1203);
    const dir = mkdtempSync(join(tmpdir(), 'lv-backup-'));
    const file = join(dir, 'backup.json.gz');
    writeFileSync(file, gzipSync(JSON.stringify({ format: 'lowvolt-studio-backup', version: 1, createdAt: '2026-10-14T00:00:00Z', reason: 'test', tables })));
    const sql = execFileSync(process.execPath, ['scripts/backup-to-sql.mjs', file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    assert.doesNotMatch(sql, /d1_migrations/);
    const target = new sqlite.DatabaseSync(':memory:');
    target.exec(schema);
    target.exec("INSERT INTO users VALUES ('stale@x', 'old')");
    // D1 runs an imported file as one batch; a transaction here gives the same deferred foreign-key check.
    target.exec('PRAGMA foreign_keys = ON; BEGIN;' + sql + 'COMMIT;');
    const dump = (db) => JSON.stringify([db.prepare('SELECT * FROM users ORDER BY email').all(), db.prepare('SELECT * FROM notes ORDER BY id').all()]);
    assert.equal(dump(target), dump(source));
  });
});
