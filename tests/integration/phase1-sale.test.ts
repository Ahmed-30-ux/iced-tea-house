import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { assertTestDatabaseUrl, clearTestData, initTestDb, seedBusiness } from "../harness/db";

// Mock only at the authentication boundary: session cookies belong to Next.js,
// the sale command, persistence and reporting under test are all real.
const sessionState: { value: SessionUser | null } = { value: null };
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, getSession: vi.fn(async () => sessionState.value), requireAuth: vi.fn(async () => sessionState.value) };
});

beforeAll(async () => {
  await initTestDb();
});

beforeEach(async () => {
  assertTestDatabaseUrl(process.env.DATABASE_URL);
  await clearTestData();
  sessionState.value = null;
});

async function setupDrinks(prisma: PrismaClient, stockTracking = true) {
  const ctx = await seedBusiness(prisma);
  const product = await prisma.product.create({
    data: {
      businessId: ctx.business.id,
      categoryId: ctx.category.id,
      name: "Regular Iced Tea",
      sellingPrice: 300,
      largePrice: 400,
      costPrice: 100,
      currentStock: stockTracking ? 50 : 0,
    },
  });
  return { ...ctx, product };
}

describe("Phase 1 · 01 P0 cash sale — real persistence", () => {
  it("posts 2 regular drinks at Rs 300, cost Rs 100, cash Rs 600 through the normal action path", async () => {
    const prisma = await clearTestData();
    const { business, owner, product } = await setupDrinks(prisma);
    sessionState.value = { id: owner.id, name: owner.name, email: owner.email, role: "OWNER", businessId: business.id };

    const { createOrderAction } = await import("@/actions/orders");
    const form = new FormData();
    form.append("operationId", "op-normal-2-drinks");
    form.append("itemProductId", product.id);
    form.append("itemName", product.name);
    form.append("itemQty", "2");
    form.append("itemPrice", "300");
    form.append("itemCost", "0"); // staff UI sends zero cost — must be ignored
    form.append("paymentMethod", "CASH");
    form.append("amountPaid", "600");
    form.append("customerName", "Ali");
    form.append("instructions", "Less ice");

    const res = await createOrderAction(null, form);
    if (!res.ok) throw new Error(`createOrderAction failed: ${res.error}`);
    const orderId = (res.data as { id: string }).id;

    const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true, payments: true } });
    expect(order).toBeTruthy();
    expect(order!.status).toBe("COMPLETED");
    expect(order!.paymentStatus).toBe("PAID");
    expect(order!.subtotal).toBe(600);
    expect(order!.total).toBe(600);
    expect(order!.amountPaid).toBe(600);
    expect(order!.totalCogs).toBe(200);
    expect(order!.grossProfit).toBe(400);
    expect(order!.items).toHaveLength(1);
    expect(order!.items[0].costPrice).toBe(100);
    expect(order!.items[0].lineTotal).toBe(600);
    expect(order!.payments).toHaveLength(1);
    expect(order!.payments[0].amount).toBe(600);

    const sales = await prisma.sale.findMany({ where: { orderId } });
    expect(sales).toHaveLength(1);
    expect(sales[0].quantity).toBe(2);
    expect(sales[0].revenue).toBe(600);
    expect(sales[0].cost).toBe(200);
    expect(sales[0].profit).toBe(400);

    const txs = await prisma.financialTransaction.findMany({ where: { businessId: business.id, referenceId: orderId } });
    expect(txs).toHaveLength(1);
    expect(txs[0].type).toBe("SALE");
    expect(txs[0].moneyIn).toBe(600);
    expect(txs[0].moneyOut).toBe(0);

    const movements = await prisma.inventoryMovement.findMany({ where: { referenceId: orderId } });
    expect(movements).toHaveLength(1);
    expect(movements[0].quantity).toBe(-2);
    expect(movements[0].balanceAfter).toBe(48);
    expect((await prisma.product.findUnique({ where: { id: product.id } }))!.currentStock).toBe(48);

    const audit = await prisma.auditLog.findMany({ where: { businessId: business.id, entityId: orderId } });
    expect(audit.length).toBeGreaterThan(0);

    const op = await prisma.saleOperation.findUnique({ where: { businessId_operationId: { businessId: business.id, operationId: "op-normal-2-drinks" } } });
    expect(op).toBeTruthy();
    expect(op!.orderId).toBe(orderId);
  });

  it("posts the same 2-drink sale through the sync entry point with identical effects", async () => {
    const prisma = await clearTestData();
    const { business, staff, product } = await setupDrinks(prisma);
    sessionState.value = { id: staff.id, name: staff.name, email: staff.email, role: "STAFF", businessId: business.id };

    const { POST } = await import("@/app/api/sync/push/route");
    const res = await POST(new Request("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "order",
        localId: "op-sync-2-drinks",
        payload: {
          cupName: "Ali",
          paymentMethod: "CASH",
          amountPaid: 600,
          staffUserId: staff.id,
          items: [{ productId: product.id, productName: product.name, quantity: 2, unitPrice: 300, costPrice: 0 }],
        },
      }),
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const order = await prisma.order.findUnique({ where: { id: body.orderId }, include: { items: true, payments: true } });
    expect(order!.subtotal).toBe(600);
    expect(order!.total).toBe(600);
    expect(order!.totalCogs).toBe(200);
    expect(order!.grossProfit).toBe(400);
    expect(order!.items[0].costPrice).toBe(100);
    expect(order!.payments).toHaveLength(1);
    const txs = await prisma.financialTransaction.findMany({ where: { businessId: business.id, referenceId: order!.id } });
    expect(txs).toHaveLength(1);
    expect(txs[0].moneyIn).toBe(600);
    const sales = await prisma.sale.findMany({ where: { orderId: order!.id } });
    expect(sales[0].quantity).toBe(2);
    expect(sales[0].cost).toBe(200);
    expect(sales[0].profit).toBe(400);
    expect((await prisma.product.findUnique({ where: { id: product.id } }))!.currentStock).toBe(48);
  });

  it("rejects offline payloads that try to attribute the sale to another user", async () => {
    const prisma = await clearTestData();
    const { business, owner, staff, product } = await setupDrinks(prisma);
    sessionState.value = { id: staff.id, name: staff.name, email: staff.email, role: "STAFF", businessId: business.id };
    const { POST } = await import("@/app/api/sync/push/route");
    const res = await POST(new Request("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "order",
        localId: "op-sync-impersonation",
        payload: {
          staffUserId: owner.id,
          items: [{ productId: product.id, productName: product.name, quantity: 1, unitPrice: 300 }],
          paymentMethod: "CASH",
          amountPaid: 300,
        },
      }),
    }));
    expect(res.status).toBe(403);
    expect(await prisma.order.count()).toBe(0);
  });

  it("retries the legacy createOrder wrapper using the caller's stable operation ID", async () => {
    const prisma = await clearTestData();
    const { business, owner, product } = await setupDrinks(prisma);
    const { createOrder } = await import("@/lib/business");
    const params = {
      operationId: "op-legacy-create-retry",
      session: { id: owner.id, name: owner.name, businessId: business.id, role: "OWNER" as const },
      items: [{ productId: product.id, productName: product.name, quantity: 1, unitPrice: 300, costPrice: 0 }],
      paymentMethod: "CASH",
      amountPaid: 300,
    };
    const first = await createOrder(params);
    const retry = await createOrder(params);
    expect(first!.id).toBe(retry!.id);
    expect(await prisma.order.count()).toBe(1);
  });
});
