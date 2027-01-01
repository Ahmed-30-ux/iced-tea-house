import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const CLI = path.join(ROOT, "node_modules/prisma/build/index.js");
const RUNNER = path.join(ROOT, "scripts/migrate-additive.mjs");
const BASELINE = path.join(ROOT, "prisma/migrations/baseline-pre-phase1.prisma");
const MIGRATION_NAME = "20270101_phase1_authoritative_sales";

function run(nodeArgs: string[], env: Record<string, string | undefined>) {
  return execFileSync(process.execPath, nodeArgs, {
    cwd: ROOT,
    env: { ...process.env, ...env } as NodeJS.ProcessEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function applyBaseline(dbPath: string) {
  run([CLI, "db", "push", "--skip-generate", "--schema", BASELINE], { DATABASE_URL: `file:${dbPath}` });
}

function applyMigration(dbPath: string) {
  return run([RUNNER, `--confirm-db=${dbPath}`], { DATABASE_URL: `file:${dbPath}` });
}

function diffToCurrentSchema(dbPath: string) {
  const sql = run([CLI, "migrate", "diff", "--from-url", `file:${dbPath}`, "--to-schema-datamodel", path.join(ROOT, "prisma/schema.prisma"), "--script"], {
    DATABASE_URL: `file:${dbPath}`,
  }).trim();
  // The only extra table is the runner's own migration ledger.
  return sql.replace(/^-- DropTable\nPRAGMA foreign_keys=off;\nDROP TABLE "_ith_migrations";\nPRAGMA foreign_keys=on;\s*$/, "").trim();
}

/** Direct SQLite access via node:sqlite (Vite 6 does not resolve the node:sqlite builtin). */
function execSql(dbPath: string, sql: string) {
  const script = `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1]);
    db.exec(process.argv[2]);
    db.close();
  `;
  return run(["-e", script, dbPath, sql], {});
}

function querySql(dbPath: string, sql: string): Record<string, unknown>[] {
  const script = `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1]);
    const rows = db.prepare(process.argv[2]).all();
    db.close();
    console.log(JSON.stringify(rows));
  `;
  return JSON.parse(run(["-e", script, dbPath, sql], {}).trim()) as Record<string, unknown>[];
}

describe("Phase 1 · additive versioned migration", () => {
  let tmp: string;
  beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ith-test-migrate-")); });
  afterAll(() => {
    // Windows may briefly retain SQLite handles from child processes; cleanup is best-effort.
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* temp dir */ }
  });

  it("applies cleanly on an empty fresh store and leaves zero schema drift", () => {
    const dbPath = path.join(tmp, "empty.sqlite");
    applyBaseline(dbPath);
    expect(applyMigration(dbPath)).toContain(`Applied ${MIGRATION_NAME}`);
    expect(applyMigration(dbPath)).toContain("no pending migrations");
    expect(diffToCurrentSchema(dbPath)).toBe("");
  });

  it("refuses to run without an exact --confirm-db path match", () => {
    const dbPath = path.join(tmp, "empty.sqlite");
    expect(() => run([RUNNER, `--confirm-db=${path.join(tmp, "other.sqlite")}`], { DATABASE_URL: `file:${dbPath}` }))
      .toThrow(/--confirm-db must equal/);
  });

  it("preserves legacy orders and pending sync markers on an older store without backfilling", async () => {
    const dbPath = path.join(tmp, "legacy.sqlite");
    applyBaseline(dbPath);
    execSql(dbPath, `
      INSERT INTO Business (id, name, currency, createdAt, updatedAt) VALUES ('biz-legacy', 'Legacy ITH', 'PKR', '2026-01-01 00:00:00', '2026-01-01 00:00:00');
      INSERT INTO User (id, businessId, name, email, passwordHash, role, active, createdAt, updatedAt) VALUES ('owner-legacy', 'biz-legacy', 'Owner', 'owner-legacy@example.test', 'hash', 'OWNER', 1, '2026-01-01 00:00:00', '2026-01-01 00:00:00');
      INSERT INTO Category (id, businessId, name, createdAt) VALUES ('cat-legacy', 'biz-legacy', 'Drinks', '2026-01-01 00:00:00');
      INSERT INTO Product (id, businessId, categoryId, name, sellingPrice, largePrice, costPrice, currentStock, reorderLevel, status, isDemo, createdAt, updatedAt)
        VALUES ('prod-legacy', 'biz-legacy', 'cat-legacy', 'Regular Iced Tea', 300, 400, 100, 50, 5, 'ACTIVE', 0, '2026-01-01 00:00:00', '2026-01-01 00:00:00');
      INSERT INTO "Order" (id, businessId, orderNumber, orderDate, status, paymentStatus, paymentMethod, orderType, isComplimentary, cardFee, source, subtotal, discount, total, totalCogs, grossProfit, amountPaid, notes, createdAt, updatedAt)
        VALUES ('order-1', 'biz-legacy', '#1', '2026-05-01 12:00:00', 'COMPLETED', 'PAID', 'CASH', 'DINE_IN', 0, 0, 'WALK_IN', 600, 0, 600, 200, 400, 600, 'legacy sale', '2026-05-01 12:00:00', '2026-05-01 12:00:00'),
               ('order-2', 'biz-legacy', '#2', '2026-05-02 12:00:00', 'COMPLETED', 'PAID', 'CASH', 'DINE_IN', 0, 0, 'WALK_IN', 300, 0, 300, 100, 200, 300, '[offline:legacy-op-1]', '2026-05-02 12:00:00', '2026-05-02 12:00:00');
      INSERT INTO OrderItem (id, orderId, productId, productName, quantity, unitPrice, costPrice, lineTotal) VALUES
        ('item-1', 'order-1', 'prod-legacy', 'Regular Iced Tea', 2, 300, 100, 600),
        ('item-2', 'order-2', 'prod-legacy', 'Regular Iced Tea', 1, 300, 100, 300);
      INSERT INTO Payment (id, businessId, orderId, amount, method, date, reference, createdAt) VALUES
        ('pay-1', 'biz-legacy', 'order-1', 600, 'CASH', '2026-05-01 12:00:00', '#1', '2026-05-01 12:00:00');
      INSERT INTO Sale (id, businessId, orderId, productId, productName, quantity, revenue, cost, profit, date) VALUES
        ('sale-1', 'biz-legacy', 'order-1', 'prod-legacy', 'Regular Iced Tea', 2, 600, 200, 400, '2026-05-01 12:00:00');
      INSERT INTO FinancialTransaction (id, businessId, date, type, category, description, moneyIn, moneyOut, balance, createdAt) VALUES
        ('tx-1', 'biz-legacy', '2026-05-01 12:00:00', 'SALE', 'Sales', 'Sale — #1', 600, 0, 600, '2026-05-01 12:00:00');
    `);

    expect(applyMigration(dbPath)).toContain(`Applied ${MIGRATION_NAME}`);
    expect(diffToCurrentSchema(dbPath)).toBe("");

    const orders = querySql(dbPath, 'SELECT orderNumber, total, totalMinor, notes FROM "Order" ORDER BY orderNumber');
    expect(orders).toHaveLength(2);
    expect(orders[0].total).toBe(600);
    expect(orders[0].totalMinor).toBeNull(); // no silent backfill of legacy rows
    expect(orders[1].notes).toContain("[offline:legacy-op-1]");
    expect(querySql(dbPath, "SELECT isDrink FROM Product WHERE id = 'prod-legacy'")[0].isDrink).toBe(1);
    expect(querySql(dbPath, 'SELECT refundedMinor FROM "Order" WHERE id = \'order-1\'')[0].refundedMinor).toBe(0);

    // The authoritative sale command continues numbering after legacy slips and converts legacy stock exactly.
    process.env.DATABASE_URL = `file:${dbPath}`;
    const { postSale } = await import("@/lib/sale");
    const result = await postSale({
      operationId: "op-after-migration",
      actor: { id: "owner-legacy", name: "Owner", role: "OWNER", businessId: "biz-legacy" },
      items: [{ productId: "prod-legacy", quantity: 2, unitPrice: 300 }],
      paymentMethod: "CASH",
      amountPaid: 600,
    });
    expect(result.orderNumber).toBe("#3");
    expect(result.totalMinor).toBe(60000);
    expect(result.amountPaidMinor).toBe(60000);
    delete process.env.DATABASE_URL;
  });

  it("stops atomically without changes when legacy order numbers collide", () => {
    const dbPath = path.join(tmp, "collision.sqlite");
    applyBaseline(dbPath);
    execSql(dbPath, `
      INSERT INTO Business (id, name, createdAt, updatedAt) VALUES ('biz-dup', 'Dup', '2026-01-01 00:00:00', '2026-01-01 00:00:00');
      INSERT INTO "Order" (id, businessId, orderNumber, createdAt, updatedAt) VALUES
        ('o1', 'biz-dup', '#1', '2026-01-01 00:00:00', '2026-01-01 00:00:00'),
        ('o2', 'biz-dup', '#1', '2026-01-01 00:00:00', '2026-01-01 00:00:00');
    `);
    expect(() => applyMigration(dbPath)).toThrow(/UNIQUE constraint failed/);
    expect(() => querySql(dbPath, "SELECT * FROM SaleOperation")).toThrow(/no such table/);
    expect(querySql(dbPath, "SELECT count(*) as n FROM _ith_migrations")[0].n).toBe(0);
    expect(querySql(dbPath, 'SELECT count(*) as n FROM "Order"')[0].n).toBe(2);
  });
});
