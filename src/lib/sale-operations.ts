import { PaymentMethod, PaymentStatus, Prisma, TransactionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/business-settings";
import { effectiveMinor, fromMinor } from "@/lib/money";
import type { SaleActor } from "@/lib/sale";
import { SaleError } from "@/lib/sale";
import { recomputeLedgerBalances } from "@/lib/ledger";

const REVERSED = ["CANCELLED", "ORDER_REFUND", "RETURNED", "REFUNDED", "VOID"] as const;

function parseResultJson(value: string | null) {
  const parsed: unknown = JSON.parse(value || "{}");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return parsed as Record<string, unknown>;
}

function requireOpId(operationId: string) {
  const id = String(operationId || "").trim();
  if (!id || id.length > 128 || !/^[\w:.-]+$/.test(id)) throw new SaleError("A valid immutable operationId is required", "INVALID_OPERATION_ID");
  return id;
}

async function checkActor(tx: Prisma.TransactionClient, actor: SaleActor, businessId: string) {
  const user = await tx.user.findFirst({ where: { id: actor.id, businessId, active: true }, select: { id: true, name: true } });
  if (!user) throw new SaleError("Active actor not found in this business", "UNAUTHORIZED");
  return user;
}

async function lastBalanceMinor(tx: Prisma.TransactionClient, businessId: string) {
  const last = await tx.financialTransaction.findFirst({
    where: { businessId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  return effectiveMinor(last?.balanceMinor, last?.balance);
}

/** Later settlement of an unpaid/partially-paid sale: a new linked operation, never a duplicate sale retry. */
export async function postSettlement(params: {
  operationId: string;
  actor: SaleActor;
  orderId: string;
  amountMinor: number;
  method: string;
  receiptConfirmed?: boolean;
}): Promise<{ orderId: string; orderNumber: string; amountMinor: number; status: string; duplicate: boolean }> {
  const operationId = requireOpId(params.operationId);
  const businessId = params.actor.businessId;
  if (!businessId) throw new SaleError("No business selected", "NO_BUSINESS");
  const amountMinor = Math.round(Number(params.amountMinor));
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) throw new SaleError("Settlement amount must be positive", "INVALID_AMOUNT");
  const requestedMethod = String(params.method || "").toUpperCase();
  const contentHash = `settlement:${params.orderId}:${amountMinor}:${requestedMethod}:${!!params.receiptConfirmed}`;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.saleOperation.findUnique({ where: { businessId_operationId: { businessId, operationId } } });
    if (existing) {
      if (existing.kind !== "SETTLEMENT" || existing.orderId !== params.orderId || existing.contentHash !== contentHash) {
        throw new SaleError("Operation ID was already used with different content", "OPERATION_CONFLICT");
      }
      return { ...parseResultJson(existing.resultJson), duplicate: true } as {
        orderId: string; orderNumber: string; amountMinor: number; status: string; duplicate: boolean;
      };
    }
    const actor = await checkActor(tx, params.actor, businessId);
    const settings = await getBusinessSettings(businessId);
    const method = requestedMethod;
    if (!(TENDER_LIST as readonly string[]).includes(method) || !(settings.paymentMethods || []).map((m) => String(m).toUpperCase()).includes(method)) {
      throw new SaleError("Unsupported or disabled payment method", "UNSUPPORTED_TENDER");
    }
    if (method !== "CASH" && !params.receiptConfirmed) {
      throw new SaleError("Confirm external receipt for non-cash settlement", "RECEIPT_CONFIRMATION_REQUIRED");
    }

    const order = await tx.order.findFirst({ where: { id: params.orderId, businessId }, include: { payments: true } });
    if (!order) throw new SaleError("Order not found", "NOT_FOUND");
    if ((REVERSED as readonly string[]).includes(order.status)) throw new SaleError("Order is reversed and cannot be collected", "ORDER_REVERSED");
    if (order.isComplimentary) throw new SaleError("Complimentary order has no balance", "NO_BALANCE");
    const totalMinor = effectiveMinor(order.totalMinor, order.total);
    const paidMinor = effectiveMinor(order.amountPaidMinor, order.amountPaid);
    const remaining = Math.max(0, totalMinor - paidMinor);
    if (remaining <= 0) throw new SaleError("Order is already fully paid", "NO_BALANCE");
    if (amountMinor > remaining) throw new SaleError("Settlement exceeds remaining balance", "OVERPAYMENT");

    const newPaidMinor = paidMinor + amountMinor;
    const newStatus = newPaidMinor >= totalMinor ? "PAID" : "PARTIALLY_PAID";
    await tx.payment.create({
      data: {
        businessId,
        orderId: order.id,
        customerId: order.customerId,
        amount: fromMinor(amountMinor),
        amountMinor,
        method: method as PaymentMethod,
        reference: order.orderNumber,
        operationId,
      },
    });
    await tx.order.update({
      where: { id: order.id },
      data: { amountPaid: fromMinor(newPaidMinor), amountPaidMinor: newPaidMinor, paymentStatus: newStatus as PaymentStatus, paymentMethod: method as PaymentMethod },
    });
    const balanceMinor = await lastBalanceMinor(tx, businessId);
    const newBalanceMinor = balanceMinor + amountMinor;
    await tx.financialTransaction.create({
      data: {
        businessId,
        date: new Date(),
        type: TransactionType.SALE,
        category: "Sales",
        description: `Settlement — ${order.orderNumber}`,
        referenceType: "ORDER_SETTLEMENT",
        referenceId: order.id,
        moneyIn: fromMinor(amountMinor),
        moneyOut: 0,
        moneyInMinor: amountMinor,
        moneyOutMinor: 0,
        balance: fromMinor(newBalanceMinor),
        balanceMinor: newBalanceMinor,
        paymentMethod: method as PaymentMethod,
        userId: actor.id,
        operationId,
      },
    });
    await recomputeLedgerBalances(tx, businessId);
    await tx.auditLog.create({
      data: { businessId, userId: actor.id, userName: actor.name, action: "Payment settled", entityType: "Order", entityId: order.id, details: `${order.orderNumber} settled ${fromMinor(amountMinor)} (${method}, op ${operationId}).` },
    });
    const result = { orderId: order.id, orderNumber: order.orderNumber, amountMinor, status: newStatus, duplicate: false };
    await tx.saleOperation.create({
      data: { businessId, operationId, kind: "SETTLEMENT", contentHash, status: "POSTED", orderId: order.id, resultJson: JSON.stringify(result) },
    });
    return result;
  });
}

const TENDER_LIST = ["CASH", "CARD", "BANK_TRANSFER", "OTHER"] as const;

/** Full refund only: records the actual return of funds separately from approval, never recollects or restores stock. */
export async function postRefund(params: {
  operationId: string;
  actor: SaleActor;
  orderId: string;
  reason: string;
  approvalId: string;
  method?: string;
  date?: Date;
}): Promise<{ orderId: string; orderNumber: string; refundedMinor: number; date: string; duplicate: boolean }> {
  const operationId = requireOpId(params.operationId);
  const businessId = params.actor.businessId;
  if (!businessId) throw new SaleError("No business selected", "NO_BUSINESS");
  const reason = String(params.reason || "").trim();
  if (!reason) throw new SaleError("A refund reason is required", "REASON_REQUIRED");
  const refundDate = params.date ?? new Date();
  const method = String(params.method || "").toUpperCase();
  const contentHash = `refund:${params.orderId}:${reason}:${method}:${params.date?.toISOString() ?? "server-time"}`;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.saleOperation.findUnique({ where: { businessId_operationId: { businessId, operationId } } });
    if (existing) {
      if (existing.kind !== "REFUND" || existing.orderId !== params.orderId || existing.contentHash !== contentHash) {
        throw new SaleError("Operation ID was already used with different content", "OPERATION_CONFLICT");
      }
      return { ...parseResultJson(existing.resultJson), duplicate: true } as {
        orderId: string; orderNumber: string; refundedMinor: number; date: string; duplicate: boolean;
      };
    }
    const actor = await checkActor(tx, params.actor, businessId);
    const order = await tx.order.findFirst({ where: { id: params.orderId, businessId }, include: { payments: true } });
    if (!order) throw new SaleError("Order not found", "NOT_FOUND");
    if ((REVERSED as readonly string[]).includes(order.status) || order.refundedMinor > 0) {
      throw new SaleError("Order has already been reversed", "ALREADY_REVERSED");
    }
    const paidMinor = effectiveMinor(order.amountPaidMinor, order.amountPaid);
    if (paidMinor <= 0) throw new SaleError("Only paid orders can be refunded", "NOTHING_TO_REFUND");

    const approval = await tx.approvalRequest.findFirst({
      where: {
        id: params.approvalId,
        businessId,
        kind: "REFUND",
        status: "APPROVED",
        targetId: order.id,
        expiresAt: { gt: new Date() },
      },
    });
    if (!approval) throw new SaleError("An approved refund request is required", "APPROVAL_REQUIRED");
    if (approval.requestedById === actor.id && approval.decidedById === actor.id) {
      throw new SaleError("Self-approved refund is not valid", "SELF_APPROVAL");
    }

    const refundMethod = method || order.paymentMethod || "CASH";
    await tx.refundRecord.create({
      data: {
        businessId,
        orderId: order.id,
        operationId,
        amountMinor: paidMinor,
        method: refundMethod,
        reason,
        approvedById: approval.decidedById,
        approvedByName: approval.decidedByName,
        date: refundDate,
      },
    });
    const balanceMinor = await lastBalanceMinor(tx, businessId);
    const newBalanceMinor = balanceMinor - paidMinor;
    await tx.financialTransaction.create({
      data: {
        businessId,
        date: refundDate,
        type: "REFUND",
        category: "Refunds",
        description: `Refund — ${order.orderNumber}`,
        referenceType: "ORDER_REFUND",
        referenceId: order.id,
        moneyIn: 0,
        moneyOut: fromMinor(paidMinor),
        moneyInMinor: 0,
        moneyOutMinor: paidMinor,
        balance: fromMinor(newBalanceMinor),
        balanceMinor: newBalanceMinor,
        paymentMethod: order.paymentMethod,
        userId: actor.id,
        operationId,
      },
    });
    await recomputeLedgerBalances(tx, businessId);
    await tx.order.update({
      where: { id: order.id },
      data: { status: "REFUNDED", refundedMinor: paidMinor },
    });
    await tx.auditLog.create({
      data: { businessId, userId: actor.id, userName: actor.name, action: "Full refund recorded", entityType: "Order", entityId: order.id, details: `${order.orderNumber} refunded ${fromMinor(paidMinor)} on ${refundDate.toISOString().slice(0, 10)}. Reason: ${reason}. Approval ${approval.id}.` },
    });
    const result = { orderId: order.id, orderNumber: order.orderNumber, refundedMinor: paidMinor, date: refundDate.toISOString(), duplicate: false };
    await tx.saleOperation.create({
      data: { businessId, operationId, kind: "REFUND", contentHash, status: "POSTED", orderId: order.id, resultJson: JSON.stringify(result) },
    });
    return result;
  });
}

/** Void an unpaid sale (no money moved); made drinks are never assumed restockable. */
export async function postVoid(params: {
  operationId: string;
  actor: SaleActor;
  orderId: string;
  reason: string;
  approvalId: string;
}): Promise<{ orderId: string; orderNumber: string; status: string; duplicate: boolean }> {
  const operationId = requireOpId(params.operationId);
  const businessId = params.actor.businessId;
  if (!businessId) throw new SaleError("No business selected", "NO_BUSINESS");
  const reason = String(params.reason || "").trim();
  if (!reason) throw new SaleError("A void reason is required", "REASON_REQUIRED");
  const contentHash = `void:${params.orderId}:${reason}`;
  return prisma.$transaction(async (tx) => {
    const existing = await tx.saleOperation.findUnique({ where: { businessId_operationId: { businessId, operationId } } });
    if (existing) {
      if (existing.kind !== "VOID" || existing.orderId !== params.orderId || existing.contentHash !== contentHash) {
        throw new SaleError("Operation ID was already used with different content", "OPERATION_CONFLICT");
      }
      return { ...parseResultJson(existing.resultJson), duplicate: true } as {
        orderId: string; orderNumber: string; status: string; duplicate: boolean;
      };
    }
    const actor = await checkActor(tx, params.actor, businessId);
    const order = await tx.order.findFirst({ where: { id: params.orderId, businessId } });
    if (!order) throw new SaleError("Order not found", "NOT_FOUND");
    if ((REVERSED as readonly string[]).includes(order.status)) throw new SaleError("Order is already reversed", "ALREADY_REVERSED");
    if (effectiveMinor(order.amountPaidMinor, order.amountPaid) > 0) throw new SaleError("Paid orders require a refund, not a void", "PAID_ORDER");
    const approval = await tx.approvalRequest.findFirst({
      where: { id: params.approvalId, businessId, kind: "VOID", status: "APPROVED", targetId: order.id, expiresAt: { gt: new Date() } },
    });
    if (!approval) throw new SaleError("An approved void request is required", "APPROVAL_REQUIRED");
    await tx.order.update({ where: { id: order.id }, data: { status: "VOID", voidedAt: new Date() } });
    await tx.auditLog.create({
      data: { businessId, userId: actor.id, userName: actor.name, action: "Order voided", entityType: "Order", entityId: order.id, details: `${order.orderNumber} voided. Reason: ${params.reason}.` },
    });
    const result = { orderId: order.id, orderNumber: order.orderNumber, status: "VOID", duplicate: false };
    await tx.saleOperation.create({
      data: { businessId, operationId, kind: "VOID", contentHash, status: "POSTED", orderId: order.id, resultJson: JSON.stringify(result) },
    });
    return result;
  });
}

export type ReconciliationFlag = { code: string; orderId: string; orderNumber: string; message: string };

/** Read-only audit of persisted effects. Never backfills or replays history. */
export async function reconcileBusiness(businessId: string): Promise<ReconciliationFlag[]> {
  const orders = await prisma.order.findMany({
    where: { businessId },
    include: { payments: true, sales: true, items: true, refunds: true, corrections: true },
  });
  const txs = await prisma.financialTransaction.findMany({ where: { businessId } });
  const ops = await prisma.saleOperation.findMany({ where: { businessId } });
  const movements = await prisma.inventoryMovement.findMany({ where: { businessId, referenceType: "ORDER" } });
  const flags: ReconciliationFlag[] = [];
  const add = (code: string, o: { id: string; orderNumber: string }, message: string) => flags.push({ code, orderId: o.id, orderNumber: o.orderNumber, message });

  const opOrderCounts = new Map<string, number>();
  for (const op of ops) {
    if (!op.orderId) continue;
    opOrderCounts.set(op.orderId, (opOrderCounts.get(op.orderId) ?? 0) + 1);
  }
  for (const o of orders) {
    const paidMinor = effectiveMinor(o.amountPaidMinor, o.amountPaid);
    const totalMinor = effectiveMinor(o.totalMinor, o.total);
    if ((opOrderCounts.get(o.id) ?? 0) > 1) add("MULTIPLE_OPERATIONS", o, "More than one SaleOperation acknowledged this order");
    if (o.status === "COMPLETED" && paidMinor > 0) {
      if (o.payments.length === 0) add("MISSING_PAYMENT", o, "Paid order has no Payment row");
      const paymentSum = o.payments.reduce((s, p) => s + effectiveMinor(p.amountMinor, p.amount), 0);
      if (paymentSum !== paidMinor) add("PAYMENT_MISMATCH", o, `Payments ${paymentSum} != order paid ${paidMinor}`);
      if (!txs.some((t) => t.referenceId === o.id && t.type === "SALE")) add("MISSING_LEDGER", o, "Paid order has no SALE ledger entry");
      const saleTxCount = txs.filter((t) => t.referenceId === o.id && t.type === "SALE").length;
      if (saleTxCount > 1) add("DUPLICATE_LEDGER", o, "Multiple SALE ledger entries for one order");
      if (o.sales.length === 0) add("MISSING_SALES", o, "Completed order has no Sale rows");
      const saleCostMinor = o.sales.reduce((s, r) => s + effectiveMinor(r.costMinor, r.cost), 0);
      const cogsMinor = effectiveMinor(o.totalCogsMinor, o.totalCogs);
      if (o.sales.length && saleCostMinor !== cogsMinor) add("COGS_MISMATCH", o, `Sale costs ${saleCostMinor} != order COGS ${cogsMinor}`);
      if (o.totalMinor != null && totalMinor !== paidMinor && o.paymentStatus === "PAID") {
        add("PAID_MISMATCH", o, "Order marked PAID but collected amount differs from total");
      }
      const markerMatch = /\[offline:([\w:.-]+)\]/.exec(o.notes || "");
      if (markerMatch && !ops.some((op) => op.orderId === o.id && op.operationId === markerMatch[1])) {
        add("AMBIGUOUS_OFFLINE_MATCH", o, `Legacy offline marker ${markerMatch[1]} has no operation acknowledgement`);
      }
    }
    if (o.status === "REFUNDED" || o.status === "ORDER_REFUND" || o.status === "RETURNED") {
      if (o.refunds.length === 0 && effectiveMinor(o.amountPaidMinor, o.amountPaid) > 0 && !o.notes?.includes("legacy")) {
        add("MISSING_REFUND_RECORD", o, "Refunded order has no RefundRecord of returned funds");
      }
    }
    const saleMovements = movements.filter((m) => m.referenceId === o.id && m.type === "SALE");
    if (o.status === "COMPLETED" && o.items.some((i) => i.productId) && saleMovements.length !== o.items.filter((i) => i.productId).length) {
      add("STOCK_MOVEMENT_MISMATCH", o, "Stock movements do not match product lines (may be stock-tracking-off or legacy)");
    }
  }
  return flags;
}
