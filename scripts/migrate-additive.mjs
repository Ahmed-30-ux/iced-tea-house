#!/usr/bin/env node
/**
 * Additive, tracked SQLite migration runner (no db push, no force-reset, no wipes).
 *
 * Usage:
 *   node scripts/migrate-additive.mjs --confirm-db=<absolute path to database file>
 *   node scripts/migrate-additive.mjs --confirm-db=<absolute path> --rollback=20270101_phase1_authoritative_sales
 *
 * --confirm-db must match the resolved DATABASE_URL file path exactly. This prevents
 * accidental migration of an unintended or production database. Take a file backup
 * before running against a live store. Requires Node >= 23.4 (node:sqlite).
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const confirmArg = args.find((a) => a.startsWith("--confirm-db="))?.slice("--confirm-db=".length);
const rollbackArg = args.find((a) => a.startsWith("--rollback="))?.slice("--rollback=".length);
const migrationsDir = path.resolve(process.cwd(), "prisma/migrations");
const dbUrl = process.env.DATABASE_URL || "";

if (!dbUrl.startsWith("file:")) {
  console.error("Refusing to migrate: DATABASE_URL must be a local file: URL.");
  process.exit(1);
}
const rawPath = dbUrl.slice(5).split("?")[0];
const dbPath = path.resolve(rawPath.startsWith("/") || /^[A-Za-z]:/.test(rawPath) ? rawPath : path.join(process.cwd(), "prisma", rawPath));
if (!confirmArg || path.resolve(confirmArg) !== dbPath) {
  console.error(`Refusing to migrate: --confirm-db must equal the resolved DATABASE_URL path.\n  DATABASE_URL resolves to: ${dbPath}`);
  process.exit(1);
}
if (!fs.existsSync(dbPath)) {
  console.error(`Refusing to migrate: database file does not exist: ${dbPath}`);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA foreign_keys=OFF;");
db.exec("CREATE TABLE IF NOT EXISTS _ith_migrations (name TEXT PRIMARY KEY, appliedAt TEXT NOT NULL);");
const applied = new Set(db.prepare("SELECT name FROM _ith_migrations").all().map((r) => r.name));

if (rollbackArg) {
  const file = path.join(migrationsDir, rollbackArg, "migration_rollback.sql");
  if (!applied.has(rollbackArg)) {
    console.error(`Refusing to roll back '${rollbackArg}': not recorded as applied.`);
    process.exit(1);
  }
  if (!fs.existsSync(file)) {
    console.error(`Rollback file missing: ${file}`);
    process.exit(1);
  }
  const sql = fs.readFileSync(file, "utf8");
  db.exec("BEGIN IMMEDIATE;");
  try {
    db.exec(sql);
    db.prepare("DELETE FROM _ith_migrations WHERE name = ?").run(rollbackArg);
    db.exec("COMMIT;");
  } catch (e) {
    db.exec("ROLLBACK;");
    console.error("Rollback failed; database unchanged. Restore from backup if DROP COLUMN is unsupported.");
    console.error(e);
    process.exit(1);
  }
  console.log(`Rolled back ${rollbackArg}`);
  process.exit(0);
}

const dirs = fs.readdirSync(migrationsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
let count = 0;
for (const name of dirs) {
  if (applied.has(name)) continue;
  const file = path.join(migrationsDir, name, "migration.sql");
  if (!fs.existsSync(file)) continue;
  const sql = fs.readFileSync(file, "utf8");
  db.exec("BEGIN IMMEDIATE;");
  try {
    db.exec(sql);
    db.prepare("INSERT INTO _ith_migrations (name, appliedAt) VALUES (?, ?)").run(name, new Date().toISOString());
    db.exec("COMMIT;");
    count++;
    console.log(`Applied ${name}`);
  } catch (e) {
    db.exec("ROLLBACK;");
    console.error(`Migration ${name} failed; no changes were committed (backup first, inspect duplicate keys/columns).`);
    console.error(e);
    process.exit(1);
  }
}
console.log(count ? `Done: ${count} migration(s) applied.` : "Done: no pending migrations.");
