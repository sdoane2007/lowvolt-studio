import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveStaleProposals } from '../app/lib/maintenance.ts';

let sqlite = null;
try { sqlite = await import('node:sqlite'); } catch { /* older Node */ }

// The parts of the Cloudflare D1 binding the cleanup uses, over an in-memory SQLite database.
function fakeD1(db) {
  const statement = (sql) => { let args = []; const api = { bind: (...values) => { args = values; return api; }, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => db.prepare(sql).run(...args) }; return api; };
  return { prepare: statement, batch: async (statements) => Promise.all(statements.map((item) => item.all())) };
}

test('unanswered and declined bids are archived after 30 days, once, and never jobs with an install', { skip: !sqlite && 'node:sqlite is not available' }, async () => {
  const db = new sqlite.DatabaseSync(':memory:');
  db.exec(`CREATE TABLE projects (id text PRIMARY KEY, status text, updated_at integer);
    CREATE TABLE project_proposals (project_id text PRIMARY KEY, status text, sent_at integer, decided_at integer, archived_at integer, updated_at integer);
    CREATE TABLE install_jobs (project_id text);`);
  const day = 86_400_000, now = Date.UTC(2026, 9, 15);
  const rows = [
    ['old-sent', 'SENT', now - 31 * day, null],
    ['new-sent', 'SENT', now - 10 * day, null],
    ['old-declined', 'DECLINED', now - 60 * day, now - 31 * day],
    ['recent-declined', 'DECLINED', now - 40 * day, now - 5 * day],
    ['old-sent-with-install', 'SENT', now - 90 * day, null],
    ['draft', 'DRAFT', null, null],
  ];
  for (const [id, status, sentAt, decidedAt] of rows) {
    db.prepare("INSERT INTO projects VALUES (?, 'ACTIVE', 0)").run(id);
    db.prepare('INSERT INTO project_proposals VALUES (?, ?, ?, ?, NULL, 0)').run(id, status, sentAt, decidedAt);
  }
  db.prepare('INSERT INTO install_jobs VALUES (?)').run('old-sent-with-install');

  assert.deepEqual(await archiveStaleProposals(fakeD1(db), now), { expired: 1, declined: 1 });
  const state = Object.fromEntries(db.prepare('SELECT p.id, p.status AS project, q.status AS proposal FROM projects p JOIN project_proposals q ON q.project_id = p.id').all().map((row) => [row.id, `${row.project}/${row.proposal}`]));
  assert.deepEqual(state, {
    'old-sent': 'STORED/EXPIRED', 'new-sent': 'ACTIVE/SENT', 'old-declined': 'STORED/DECLINED', 'recent-declined': 'ACTIVE/DECLINED',
    'old-sent-with-install': 'ACTIVE/SENT', draft: 'ACTIVE/DRAFT',
  });

  // Someone restores the declined job; the next night leaves it alone.
  db.exec("UPDATE projects SET status = 'ACTIVE' WHERE id = 'old-declined'");
  assert.deepEqual(await archiveStaleProposals(fakeD1(db), now + day), { expired: 0, declined: 0 });
  assert.equal(db.prepare("SELECT status FROM projects WHERE id = 'old-declined'").get().status, 'ACTIVE');
});
