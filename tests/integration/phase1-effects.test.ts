import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { assertTestDatabaseUrl, clearTestData, initTestDb, seedBusiness } from "../harness/db";

const sessionState: { value: SessionUser | null } = { value: null };
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, getSession: vi.fn(async () => sessionState.value), requireAuth: vi.fn(async () => sessionState.value) };
});

beforeAll(async () => { await initTestDb(); });
beforeEach(async () => {
  assertTestDatabaseUrl(process.env.DATABASE_URL);
  await clearTestData();
  sessionState.value = null;
});

async function setup(opts: { allowUnpaid?: boolean; cardFeePercent?: number; trackStock?: boolean } = {}) {
  const prisma = await clearTestData();
  const ctx = await seedBusiness(prisma);
  if (opts.allowUnpaid || opts.cardFeePercent != null || opts.trackStock === false) {
    await prisma.business.update({
      where: { id: ctx.business.id },
      data: {
        settings: JSON.stringify({
          allowUnpaid: !!opts.allowUnpaid,
          cardFeePercent: opts.cardFeePercent ?? 2.5,
          trackStock: opts.trackStock !== false,
          paymentMethods: ["CASH", "CARD", "BANK_TRANSFER", "OTHER"],
        }),
      },
    });
  }
  const regular = await prisma.product.create({
    data: { businessId: ctx.business.id, categoryId: ctx.category.id, name: "Regular Iced Tea", sellingPrice: 300, largePrice: 400, costPrice: 100, currentStock: 100 },
  });
  const large = await prisma.product.create({
    data: { businessId: ctx.business.id, categoryId: ctx.category.id, name: "Large Iced Tea", sellingPrice: 400, largePrice: 400, costPrice: 130, currentStock: 100 },
  });
  const snack = await prisma.product.create({
    data: { businessId: ctx.business.id, categoryId: ctx.category.id, name: "Snack", sellingPrice: 100, costPrice: 40, currentStock: 20 },
  });
  sessionState.value = { id: ctx.owner.id, name: ctx.owner.name, email: ctx.owner.email, role: "OWNER", businessId: ctx.business.id };
  return { prisma, ...ctx, regular, large, snack };
}

describe("Phase 1 · 01 mixed cart exactness", () => {
  it("posts 2 regular @300, 1 large @400, 1 snack @100, 10% discount, cash 1000", async () => {
    const { prisma, business, regular, large, snack } = await setup();
    const { postSale } = await import("@/lib/sale");
    const result = await postSale({
      operationId: "op-01-mixed",
      actor: sessionState.value!,
      items: [
        { productId: regular.id, quantity: 2, unitPrice: 300 },
        { productId: large.id, size: "LARGE", quantity: 1, unitPrice: 400 },
        { productId: snack.id, quantity: 1, unitPrice: 100 },
      ],
      discountMinor: 11000,
      paymentMethod: "CASH",
      amountPaidMinor: 100000,
      cupName: "Sana",
    });
    expect(result.totalMinor).toBe(99000);
    expect(result.amountPaidMinor).toBe(99000);
    const order = await prisma.order.findUnique({ where: { id: result.orderId }, include: { items: true, payments: true } });
    expect(order!.subtotal).toBe(1100);
    expect(order!.discount).toBe(110);
    expect(order!.total).toBe(990);
    expect(order!.cardFee).toBe(0);
    expect(order!.amountPaid).toBe(990);
    expect(order!.totalCogs).toBe(370); // 2*100 + 130 + 40
    expect(order!.grossProfit).toBe(620);
    expect(order!.payments).toHaveLength(1);
    expect(order!.payments[0].amount).toBe(990);
    const allocated = order!.items.reduce((s, i) => s + i.discount, 0);
    expect(allocated).toBe(110);
    const txs = await prisma.financialTransaction.findMany({ where: { businessId: business.id, referenceId: order!.id } });
    expect(txs).toHaveLength(1);
    expect(txs[0].moneyIn).toBe(990);
    const paidDrinkUnits = await prisma.sale.findMany({ where: { orderId: order!.id } });
    expect(paidDrinkUnits.reduce((s, r) => s + r.quantity, 0)).toBe(4); // 3 drinks + 1 snack; drink-only = 3
    expect(paidDrinkUnits.filter((r) => r.productName.includes("Tea")).reduce((s, r) => s + r.quantity, 0)).toBe(3);
    expect((await prisma.product.findUnique({ where: { id: regular.id } }))!.currentStock).toBe(98);
    expect((await prisma.product.findUnique({ where: { id: large.id } }))!.currentStock).toBe(99);
    expect((await prisma.product.findUnique({ where: { id: snack.id } }))!.currentStock).toBe(19);
  });

  it("allocates complimentary quantities as zero-revenue lines without losing paid revenue", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    const result = await postSale({
      operationId: "op-mixed-pr",
      actor: sessionState.value!,
      items: [
        { productId: regular.id, quantity: 2, unitPrice: 300, isComplimentary: true },
        { productId: regular.id, quantity: 1, unitPrice: 300 },
      ],
      paymentMethod: "CASH",
      amountPaid: 300,
    });
    expect(result.totalMinor).toBe(30000);
    const order = await prisma.order.findUnique({ where: { id: result.orderId }, include: { items: true, sales: true } });
    expect(order!.discount).toBe(600);
    expect(order!.items.map((i) => i.lineTotal).sort()).toEqual([0, 300]);
    expect(order!.items.reduce((sum, i) => sum + i.discount, 0)).toBe(600);
    expect(order!.sales.map((s) => s.revenue).sort()).toEqual([0, 300]);
    expect(order!.totalCogs).toBe(300);
    expect(order!.grossProfit).toBe(0);
  });

  it("does not allow a reason alone to authorize a discount above 20%", async () => {
    const { prisma, regular, staff } = await setup();
    const { postSale } = await import("@/lib/sale");
    await expect(postSale({
      operationId: "op-over-20-reason-only",
      actor: { ...sessionState.value!, id: staff.id, role: "STAFF" },
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      discountMinor: 6300,
      discountReason: "Manager said yes",
      paymentMethod: "CASH",
      amountPaid: 237,
    })).rejects.toThrow(/authorization/i);
    expect(await prisma.order.count()).toBe(0);
  });

  it("uses the persisted actor role, not the caller-supplied role", async () => {
    const { prisma, regular, staff } = await setup();
    const { postSale } = await import("@/lib/sale");
    await expect(postSale({
      operationId: "op-staff-role-spoof",
      actor: { id: staff.id, name: staff.name, role: "OWNER", businessId: staff.businessId },
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      discountMinor: 6300,
      discountReason: "Caller claimed owner",
      paymentMethod: "CASH",
      amountPaid: 237,
    })).rejects.toThrow(/authorization/i);
    expect(await prisma.order.count()).toBe(0);
  });

  it("requires an exact approved operation and amount for a staff complimentary line", async () => {
    const { prisma, business, regular, staff } = await setup();
    const { postSale } = await import("@/lib/sale");
    const { createApprovalRequest, decideApprovalRequest } = await import("@/lib/approvals");
    const operationId = "op-staff-pr";
    const request = await createApprovalRequest({
      businessId: business.id,
      kind: "PR",
      requestedBy: { id: staff.id, name: staff.name, role: "STAFF", businessId: business.id },
      targetId: operationId,
      amountMinor: 30000,
      payload: { operationId, items: [{ productId: regular.id, quantity: 1, complimentary: true }] },
      reason: "Approved guest drink",
    });
    await decideApprovalRequest({
      businessId: business.id,
      approver: sessionState.value!,
      requestId: request.id,
      decision: "APPROVED",
    });
    const result = await postSale({
      operationId,
      actor: { id: staff.id, name: staff.name, role: "STAFF", businessId: business.id },
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300, isComplimentary: true }],
      paymentMethod: "CASH",
      amountPaid: 0,
      approvalId: request.id,
    });
    expect(result.totalMinor).toBe(0);
    expect(result.amountPaidMinor).toBe(0);
    expect((await prisma.order.findUnique({ where: { id: result.orderId } }))!.grossProfit).toBe(-100);
  });
});

describe("Phase 1 · 02 tender and fee rules", () => {
  it("rejects blank, zero and short cash; requires receipt confirmation for non-cash", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    const base = { operationId: "", actor: sessionState.value!, items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }], paymentMethod: "CASH" };
    for (const [i, amountPaid] of [undefined, 0, 299].entries()) {
      await expect(postSale({ ...base, operationId: `bad-cash-${i}`, amountPaid })).rejects.toThrow(/cash|total|less/i);
    }
    expect(await prisma.order.count()).toBe(0);
    await expect(postSale({ ...base, operationId: "card-unconfirmed", paymentMethod: "CARD", amountPaid: 300, receiptConfirmed: false }))
      .rejects.toThrow(/external receipt/i);
    expect(await prisma.order.count()).toBe(0);

    for (const method of ["CASH", "CARD", "BANK_TRANSFER", "OTHER"]) {
      const res = await postSale({
        ...base,
        operationId: `tender-${method}`,
        paymentMethod: method,
        amountPaid: 300,
        receiptConfirmed: method !== "CASH",
      });
      expect(res.totalMinor).toBe(method === "CARD" ? 30750 : 30000); // 2.5% of Rs 300 = Rs 7.50
      expect(res.amountPaidMinor).toBe(res.totalMinor);
    }
    expect(await prisma.order.count()).toBe(4);
  });

  it("applies a configured 3% card fee once on a Rs 1,000 no-discount sale", async () => {
    const { prisma, business, regular } = await setup({ cardFeePercent: 3 });
    await prisma.product.update({ where: { id: regular.id }, data: { sellingPrice: 1000 } });
    const { postSale } = await import("@/lib/sale");
    const res = await postSale({
      operationId: "op-card-fee-3",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 1000 }],
      paymentMethod: "CARD",
      amountPaidMinor: 103000,
      receiptConfirmed: true,
    });
    expect(res.totalMinor).toBe(103000);
    const order = await prisma.order.findUnique({ where: { id: res.orderId } });
    expect(order!.cardFee).toBe(30);
    expect(order!.total).toBe(1030);
    expect(order!.amountPaid).toBe(1030);
    const txs = await prisma.financialTransaction.findMany({ where: { businessId: business.id } });
    expect(txs).toHaveLength(1);
    expect(txs[0].moneyIn).toBe(1030);
  });

  it("does not assess a card fee on complimentary item value", async () => {
    const { prisma, regular } = await setup({ cardFeePercent: 3 });
    await prisma.product.update({ where: { id: regular.id }, data: { sellingPrice: 1000 } });
    const { postSale } = await import("@/lib/sale");
    const result = await postSale({
      operationId: "op-card-fee-free-item",
      actor: sessionState.value!,
      items: [
        { productId: regular.id, quantity: 1, unitPrice: 1000 },
        { productId: regular.id, quantity: 1, unitPrice: 1000, isComplimentary: true },
      ],
      paymentMethod: "CARD",
      amountPaidMinor: 103000,
      receiptConfirmed: true,
    });
    expect(result.totalMinor).toBe(103000);
    const order = await prisma.order.findUnique({ where: { id: result.orderId } });
    expect(order!.cardFee).toBe(30);
  });

  it("uses trusted product prices and costs, rejecting tampered prices and sold-out items", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    await expect(postSale({
      operationId: "op-price-tamper",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 1 }],
      paymentMethod: "CASH", amountPaid: 1,
    })).rejects.toThrow(/Price changed/i);
    await prisma.product.update({ where: { id: regular.id }, data: { status: "INACTIVE" } });
    await expect(postSale({
      operationId: "op-sold-out",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH", amountPaid: 300,
    })).rejects.toThrow(/sold out/i);
  });
});

describe("Phase 1 · 03 idempotency, concurrency and uncertain results", () => {
  it("replays same operation id + content without duplicate effects, and conflicts on different content", async () => {
    const { prisma, business, regular } = await setup();
    const { postSale, lookupSaleOperation } = await import("@/lib/sale");
    const input = {
      operationId: "op-retry-safe",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 2, unitPrice: 300 }],
      paymentMethod: "CASH" as const,
      amountPaid: 600,
    };
    const first = await postSale(input);
    const second = await postSale(input);
    expect(first.orderId).toBe(second.orderId);
    expect(first.orderNumber).toBe(second.orderNumber);
    expect(second.duplicate).toBe(true);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.financialTransaction.count()).toBe(1);
    expect(await prisma.sale.count()).toBe(1);
    expect((await lookupSaleOperation(business.id, "op-retry-safe"))!.result!.orderId).toBe(first.orderId);
    await expect(postSale({ ...input, amountPaid: 700 })).rejects.toThrow(/already used/i);
  });

  it("allocates distinct slip numbers and orders for simultaneous distinct sales", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => postSale({
        operationId: `op-parallel-${i}`,
        actor: sessionState.value!,
        items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
        paymentMethod: "CASH",
        amountPaid: 300,
      }))
    );
    expect(new Set(results.map((r) => r.orderId)).size).toBe(5);
    expect(new Set(results.map((r) => r.orderNumber)).size).toBe(5);
    expect((await prisma.order.findMany()).map((o) => o.orderNumber).sort()).toEqual(["#1", "#2", "#3", "#4", "#5"]);
    expect(await prisma.financialTransaction.count()).toBe(5);
    expect((await prisma.product.findUnique({ where: { id: regular.id } }))!.currentStock).toBe(95);
  });

  it("concurrent retries for one operation ID produce one acknowledged sale", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    const input = {
      operationId: "op-parallel-same",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH",
      amountPaid: 300,
    };
    const results = await Promise.allSettled([postSale(input), postSale(input)]);
    const fulfilled = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof postSale>>> => r.status === "fulfilled");
    expect(fulfilled).toHaveLength(2);
    expect(new Set(fulfilled.map((r) => r.value.orderId)).size).toBe(1);
    expect(fulfilled.filter((r) => r.value.duplicate)).toHaveLength(1);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.financialTransaction.count()).toBe(1);
  });

  it("rolls back all sale effects when a mid-transaction audit write fails", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER fail_phase1_audit
      BEFORE INSERT ON "AuditLog"
      WHEN NEW.action = 'Sale posted'
      BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END;
    `);
    try {
      await expect(postSale({
        operationId: "op-rollback-audit",
        actor: sessionState.value!,
        items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
        paymentMethod: "CASH",
        amountPaid: 300,
      })).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER IF EXISTS fail_phase1_audit");
    }
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.sale.count()).toBe(0);
    expect(await prisma.financialTransaction.count()).toBe(0);
    expect(await prisma.saleOperation.count()).toBe(0);
    expect((await prisma.product.findUnique({ where: { id: regular.id } }))!.currentStock).toBe(100);
  });
});

describe("Phase 1 · 04 unpaid settlement linked operation", () => {
  it("keeps unpaid sales uncollected, then settles once via a linked operation", async () => {
    const { prisma, regular } = await setup({ allowUnpaid: true });
    const { postSale } = await import("@/lib/sale");
    const { addPayment } = await import("@/lib/business");
    const { POST } = await import("@/app/api/sync/push/route");
    const sale = await postSale({
      operationId: "op-unpaid-1",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH",
      paymentStatus: "UNPAID",
      amountPaid: 0,
    });
    expect(sale.amountPaidMinor).toBe(0);
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.financialTransaction.count()).toBe(0);

    const settle = await addPayment({
      operationId: "op-settle-1", session: sessionState.value!, orderId: sale.orderId, amount: 300, method: "CASH",
    });
    const replay = await addPayment({
      operationId: "op-settle-1", session: sessionState.value!, orderId: sale.orderId, amount: 300, method: "CASH",
    });
    expect(replay.duplicate).toBe(true);
    expect(settle.orderId).toBe(sale.orderId);
    expect(await prisma.payment.count()).toBe(1);
    expect(await prisma.financialTransaction.count()).toBe(1);
    expect((await prisma.order.findUnique({ where: { id: sale.orderId } }))!.paymentStatus).toBe("PAID");
    // Sync endpoint also resolves the original unpaid sale instead of creating a second one.
    const syncRes = await POST(new Request("http://localhost/api/sync/push", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "order", localId: "op-unpaid-1", payload: { paymentMethod: "CASH", paymentStatus: "UNPAID", amountPaid: 0, items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }] } }),
    }));
    const syncBody = await syncRes.json();
    expect(syncBody.orderId).toBe(sale.orderId);
    expect(syncBody.duplicate).toBe(true);
    expect(await prisma.order.count()).toBe(1);
  });

  it("does not create an order when unpaid sales are disabled", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    await expect(postSale({
      operationId: "op-unpaid-disabled", actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH", paymentStatus: "UNPAID", amountPaid: 0,
    })).rejects.toThrow(/not enabled/i);
    expect(await prisma.order.count()).toBe(0);
  });
});

describe("Phase 1 · 05 full refunds, approvals and reconciliation", () => {
  it("refunds test 01 in full with approval on the same day and on a later day without double reversal", async () => {
    const { prisma, business, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    const { postRefund } = await import("@/lib/sale-operations");
    const { createApprovalRequest, decideApprovalRequest } = await import("@/lib/approvals");

    const sale = await postSale({
      operationId: "op-refund-1", actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 2, unitPrice: 300 }],
      paymentMethod: "CASH", amountPaid: 600,
    });
    const req = await createApprovalRequest({
      businessId: business.id, kind: "REFUND", requestedBy: sessionState.value!, targetId: sale.orderId,
      payload: { amountMinor: 60000 }, reason: "Customer returned", amountMinor: 60000,
    });
    const decided = await decideApprovalRequest({
      businessId: business.id, approver: { ...sessionState.value!, id: "other-owner", name: "Second Owner" },
      requestId: req.id, decision: "APPROVED",
    });
    expect(decided!.status).toBe("APPROVED");
    const laterDay = new Date(Date.now() + 2 * 86400000);
    const refund = await postRefund({
      operationId: "op-refund-exec-1", actor: sessionState.value!, orderId: sale.orderId,
      reason: "Customer returned", approvalId: req.id, date: laterDay,
    });
    expect(refund.refundedMinor).toBe(60000);
    await expect(postRefund({
      operationId: "op-refund-exec-1", actor: sessionState.value!, orderId: sale.orderId,
      reason: "Customer returned", approvalId: req.id, date: laterDay,
    })).resolves.toMatchObject({ duplicate: true });
    await expect(postRefund({
      operationId: "op-refund-exec-2", actor: sessionState.value!, orderId: sale.orderId,
      reason: "Again", approvalId: req.id,
    })).rejects.toThrow(/already been reversed/i);

    const order = await prisma.order.findUnique({ where: { id: sale.orderId }, include: { payments: true, refunds: true } });
    expect(order!.status).toBe("REFUNDED");
    expect(order!.payments).toHaveLength(1); // original payment preserved
    expect(order!.refunds).toHaveLength(1);
    expect(order!.refunds[0].date.toISOString()).toBe(laterDay.toISOString());
    const txs = await prisma.financialTransaction.findMany({ where: { businessId: business.id, referenceId: sale.orderId } });
    expect(txs).toHaveLength(2);
    expect(txs.reduce((s, t) => s + t.moneyIn - t.moneyOut, 0)).toBe(0);
    expect((await prisma.product.findUnique({ where: { id: regular.id } }))!.currentStock).toBe(98); // stock NOT fictitiously restored
    expect(await prisma.inventoryMovement.count({ where: { referenceId: sale.orderId, type: "RETURN" } })).toBe(0);
  });

  it("reconciliation flags missing/inconsistent effects and ambiguous offline matches on synthetic cases", async () => {
    const { prisma, business, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    const { reconcileBusiness } = await import("@/lib/sale-operations");
    const good = await postSale({
      operationId: "op-clean", actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH", amountPaid: 300,
    });
    const clean = await reconcileBusiness(business.id);
    expect(clean).toEqual([]);

    // Synthetic damaged historical record (no backfill / replay).
    await prisma.financialTransaction.deleteMany({ where: { referenceId: good.orderId } });
    await prisma.payment.deleteMany({ where: { orderId: good.orderId } });
    await prisma.order.update({ where: { id: good.orderId }, data: { notes: "[offline:legacy-marker-1]" } });
    const flags = await reconcileBusiness(business.id);
    expect(flags.map((f) => f.code)).toEqual(expect.arrayContaining(["MISSING_LEDGER", "MISSING_PAYMENT", "AMBIGUOUS_OFFLINE_MATCH"]));
  });
});

describe("Phase 1 · shared reporting compatibility", () => {
  it("uses legacy paid totals without Payment rows and breaks mixed settlement tenders down by actual receipt", async () => {
    const { prisma, business, regular } = await setup({ allowUnpaid: true });
    const { postSale } = await import("@/lib/sale");
    const { postSettlement } = await import("@/lib/sale-operations");
    const { getSharedReport } = await import("@/lib/reporting-core");
    const actor = sessionState.value!;
    const legacy = await postSale({
      operationId: "op-report-legacy",
      actor,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH",
      amountPaid: 300,
    });
    await prisma.payment.deleteMany({ where: { orderId: legacy.orderId } });
    const unpaid = await postSale({
      operationId: "op-report-mixed-tenders",
      actor,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH",
      paymentStatus: "UNPAID",
      amountPaid: 0,
    });
    await postSettlement({ operationId: "op-report-cash", actor, orderId: unpaid.orderId, amountMinor: 10000, method: "CASH" });
    await postSettlement({ operationId: "op-report-card", actor, orderId: unpaid.orderId, amountMinor: 20000, method: "CARD", receiptConfirmed: true });
    const report = await getSharedReport(business.id, { from: new Date(0), to: new Date(Date.now() + 60_000) });
    expect(report.netCollected).toBe(600);
    expect(report.paymentBreakdown).toEqual({ CASH: 400, CARD: 200 });
  });

  it("recomputes running balances when an offline sale is posted with an earlier sale date", async () => {
    const { prisma, regular } = await setup();
    const { postSale } = await import("@/lib/sale");
    const now = Date.now();
    await postSale({
      operationId: "op-ledger-future",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH",
      amountPaid: 300,
      orderDate: new Date(now + 60_000),
    });
    await postSale({
      operationId: "op-ledger-backdated",
      actor: sessionState.value!,
      items: [{ productId: regular.id, quantity: 1, unitPrice: 300 }],
      paymentMethod: "CASH",
      amountPaid: 300,
      orderDate: new Date(now),
    });
    const ledger = await prisma.financialTransaction.findMany({ where: { businessId: sessionState.value!.businessId! }, orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }] });
    expect(ledger.map((row) => row.balance)).toEqual([300, 600]);
    expect(ledger.map((row) => row.balanceMinor)).toEqual([30000, 60000]);
  });
});
