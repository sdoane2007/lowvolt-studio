// Nightly database backups to file storage (R2).
//
// Each backup is one gzipped JSON file with every table's columns and rows, written to backups/db/.
// Uploaded files (prints, photos, logos, signatures) already live in R2 and are not copied again.
// A backup is taken automatically with the first request each day (see worker/index.ts), and the
// platform admin can take one on demand from Company & users. scripts/backup-to-sql.mjs turns a
// backup file back into SQL for a restore.

import { archiveStaleProposals } from "./maintenance";

export const BACKUP_PREFIX = "backups/db/";
const LOCK_PREFIX = "backups/locks/";
const PAGE_SIZE = 500;
const KEEP_DAILY = 30;
const KEEP_MONTHLY = 12;

type Table = { columns: string[]; rows: unknown[][] };
export type BackupFile = { format: "lowvolt-studio-backup"; version: 1; createdAt: string; reason: string; tables: Record<string, Table> };
export type BackupInfo = { key: string; createdAt: string; size: number; reason: string; tables: number; rows: number };

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** Reads every application table, page by page. Internal SQLite and Cloudflare tables are skipped. */
export async function readDatabase(db: D1Database): Promise<Record<string, Table>> {
  const { results: tables } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all<{ name: string }>();
  const output: Record<string, Table> = {};
  for (const { name } of tables) {
    const { results: info } = await db.prepare(`PRAGMA table_info(${quote(name)})`).all<{ name: string }>();
    const columns = info.map((column) => column.name);
    const rows: unknown[][] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { results } = await db.prepare(`SELECT * FROM ${quote(name)} ORDER BY rowid LIMIT ? OFFSET ?`).bind(PAGE_SIZE, offset).all<Record<string, unknown>>();
      for (const row of results) rows.push(columns.map((column) => row[column] ?? null));
      if (results.length < PAGE_SIZE) break;
    }
    output[name] = { columns, rows };
  }
  return output;
}

async function gzip(text: string) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Takes a backup now and prunes old ones. Returns what was written. */
export async function runBackup(db: D1Database, bucket: R2Bucket, reason: string): Promise<BackupInfo> {
  const now = new Date();
  const tables = await readDatabase(db);
  const file: BackupFile = { format: "lowvolt-studio-backup", version: 1, createdAt: now.toISOString(), reason, tables };
  const bytes = await gzip(JSON.stringify(file));
  const key = `${BACKUP_PREFIX}${now.toISOString().replace(/[:.]/g, "-")}.json.gz`;
  const rows = Object.values(tables).reduce((sum, table) => sum + table.rows.length, 0);
  await bucket.put(key, bytes, {
    httpMetadata: { contentType: "application/gzip" },
    customMetadata: { createdAt: now.toISOString(), reason, tables: String(Object.keys(tables).length), rows: String(rows) },
  });
  await pruneBackups(bucket);
  return { key, createdAt: now.toISOString(), size: bytes.length, reason, tables: Object.keys(tables).length, rows };
}

/** Lists backups, newest first. */
export async function listBackups(bucket: R2Bucket): Promise<BackupInfo[]> {
  const items: BackupInfo[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: BACKUP_PREFIX, cursor, include: ["customMetadata"] } as R2ListOptions);
    for (const object of page.objects) {
      const meta = object.customMetadata || {};
      items.push({ key: object.key, createdAt: meta.createdAt || object.uploaded.toISOString(), size: object.size, reason: meta.reason || "", tables: Number(meta.tables || 0), rows: Number(meta.rows || 0) });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Which backups to keep: everything from the last 30 days, plus the newest backup of each of the last 12 months. */
export function backupsToDelete(items: Pick<BackupInfo, "key" | "createdAt">[], now = new Date()) {
  const sorted = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const dailyCutoff = new Date(now.getTime() - KEEP_DAILY * 86_400_000).toISOString();
  const keepMonths = new Set<string>();
  const keep = new Set<string>();
  for (const item of sorted) {
    if (item.createdAt >= dailyCutoff) { keep.add(item.key); continue; }
    const month = item.createdAt.slice(0, 7);
    if (!keepMonths.has(month) && keepMonths.size < KEEP_MONTHLY) { keepMonths.add(month); keep.add(item.key); }
  }
  return sorted.filter((item) => !keep.has(item.key)).map((item) => item.key);
}

async function pruneBackups(bucket: R2Bucket) {
  const stale = backupsToDelete(await listBackups(bucket));
  if (stale.length) await bucket.delete(stale);
}

// Remembered per worker instance so most requests skip the storage check entirely.
let checkedDay = "";

/** Runs the day's housekeeping and takes today's backup if nobody has yet. Cheap after the first call of the day; safe to call on every request. */
export async function ensureDailyBackup(db: D1Database, bucket: R2Bucket) {
  const today = dayOf(new Date());
  if (checkedDay === today) return;
  checkedDay = today;
  const existing = await bucket.list({ prefix: `${BACKUP_PREFIX}${today}`, limit: 1 });
  if (existing.objects.length) return;
  // A lock file stops several worker instances from all backing up at the same moment.
  const lockKey = `${LOCK_PREFIX}${today}`;
  const lock = await bucket.head(lockKey);
  if (lock && Date.now() - lock.uploaded.getTime() < 10 * 60_000) return;
  await bucket.put(lockKey, "1");
  try {
    // Housekeeping first, so the backup reflects it. A failure here must not stop the backup.
    try { await archiveStaleProposals(db); } catch (error) { console.error("Archiving stale proposals failed", error); }
    await runBackup(db, bucket, "daily");
  }
  catch (error) { checkedDay = ""; throw error; }
  finally { await bucket.delete(lockKey); }
}
