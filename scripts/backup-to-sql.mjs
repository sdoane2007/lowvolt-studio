// Turns a LowVolt Studio backup file into SQL that restores it.
//
//   node scripts/backup-to-sql.mjs lowvolt-studio-2026-10-14T23-50-00-000Z.json.gz > restore.sql
//
// The SQL empties each table and inserts the backed-up rows. Run it against a database that already has the
// current schema (all migrations applied), for example with: wrangler d1 execute <db> --file restore.sql
// Review it first: restoring replaces everything written since the backup.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const path = process.argv[2];
if (!path) { console.error("Usage: node scripts/backup-to-sql.mjs <backup.json.gz> > restore.sql"); process.exit(1); }
const raw = readFileSync(path);
const backup = JSON.parse((path.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"));
if (backup.format !== "lowvolt-studio-backup") { console.error("This is not a LowVolt Studio backup file."); process.exit(1); }

export function toSql(file) {
  const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;
  const literal = (value) => value === null || value === undefined ? "NULL" : typeof value === "number" ? (Number.isFinite(value) ? String(value) : "NULL") : typeof value === "boolean" ? (value ? "1" : "0") : `'${String(value).replace(/'/g, "''")}'`;
  // Migration history is left alone so the database keeps knowing which schema it has.
  const tables = Object.entries(file.tables).filter(([name]) => !/^(d1_migrations|__drizzle_migrations)$/.test(name));
  const lines = [`-- LowVolt Studio restore from backup taken ${file.createdAt}`, "PRAGMA defer_foreign_keys = ON;"];
  for (const [name] of tables) lines.push(`DELETE FROM ${quote(name)};`);
  for (const [name, table] of tables) for (const row of table.rows) lines.push(`INSERT INTO ${quote(name)} (${table.columns.map(quote).join(", ")}) VALUES (${row.map(literal).join(", ")});`);
  return lines.join("\n") + "\n";
}
process.stdout.write(toSql(backup));
