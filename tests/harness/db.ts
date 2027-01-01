import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Isolated disposable SQLite harness for integration tests.
 * Hard-refuses any DATABASE_URL that is not a generated ith-test-* file.
 */
const TEST_DB_RE = /(^|[\\/])ith-test-[^\\/]+[\\/][^\\/]+\.(db|sqlite)$/;

let dbReady = false;
let dbUrl = "";

export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url || !url.startsWith("file:") || !TEST_DB_RE.test(url.replace(/^file:/, ""))) {
    throw new Error(
      `Refusing to run integration tests against non-test DATABASE_URL. Expected a disposable file:.../ith-test-*.db, got: ${url ?? "(unset)"}`
    );
  }
  return url.replace(/^file:/, "");
}

export async function initTestDb() {
  if (dbReady) return dbUrl;
  if (process.env.DATABASE_URL) assertTestDatabaseUrl(process.env.DATABASE_URL);
  const base = fs.existsSync(path.join(os.tmpdir(), "opencode"))
    ? path.join(os.tmpdir(), "opencode")
    : os.tmpdir();
  const dir = fs.mkdtempSync(path.join(base, "ith-test-"));
  const file = path.join(dir, "ith-test.sqlite");
  dbUrl = `file:${file}`;
  process.env.DATABASE_URL = dbUrl;
  process.env.JWT_SECRET = "ith-test-only-secret";
  (process.env as Record<string, string>).NODE_ENV = "test";
  const prismaCli = path.resolve(process.cwd(), "node_modules/prisma/build/index.js");
  execFileSync(process.execPath, [prismaCli, "db", "push", "--skip-generate"], {
    cwd: path.resolve(process.cwd()),
    env: { ...process.env, DATABASE_URL: dbUrl },
    stdio: "pipe",
  });
  dbReady = true;
  return dbUrl;
}

export async function getTestPrisma() {
  await initTestDb();
  const { prisma } = await import("@/lib/prisma");
  return prisma;
}

export async function clearTestData() {
  const prisma = await getTestPrisma();
  assertTestDatabaseUrl(process.env.DATABASE_URL);
  // Only ever called on the disposable test DB created above.
  await prisma.saleOperation.deleteMany();
  await prisma.sale.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.financialTransaction.deleteMany();
  await prisma.inventoryMovement.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.slipSequence.deleteMany();
  await prisma.approvalRequest.deleteMany();
  await prisma.refundRecord.deleteMany();
  await prisma.orderCorrection.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.purchaseItem.deleteMany();
  await prisma.purchase.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.eventDay.deleteMany();
  await prisma.event.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.user.deleteMany();
  await prisma.location.deleteMany();
  await prisma.business.deleteMany();
  return prisma;
}

export async function seedBusiness(prisma: Awaited<ReturnType<typeof getTestPrisma>>) {
  const business = await prisma.business.create({ data: { name: "Test Iced Tea House" } });
  const owner = await prisma.user.create({
    data: { businessId: business.id, name: "Owner", email: `owner-${business.id}@test.local`, passwordHash: "x", role: "OWNER" },
  });
  const staff = await prisma.user.create({
    data: { businessId: business.id, name: "Cashier", email: `staff-${business.id}@test.local`, passwordHash: "x", role: "STAFF" },
  });
  const category = await prisma.category.create({ data: { businessId: business.id, name: "Drinks" } });
  return { business, owner, staff, category };
}
