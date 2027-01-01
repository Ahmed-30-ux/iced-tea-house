import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings, isNotificationEnabled } from "@/lib/business-settings";
import { allocateDiscountMinor, effectiveMinor, fromMinor, percentageFeeMinor, toMinor } from "@/lib/money";
import { PKT_DATE_KEY, previousDateKey } from "@/lib/event-assignment";
import { requireApprovedRequest } from "@/lib/approvals";
import { recomputeLedgerBalances } from "@/lib/ledger";

export class SaleError extends Error {
  code: string;
  constructor(message: string, code = "SALE_ERROR") {
    super(message);
    this.name = "SaleError";
    this.code = code;
  }
}

export class SaleOperationConflictError extends SaleError {
  constructor(message = "Operation ID was already used with different content") {
    super(message, "OPERATION_CONFLICT");
    this.name = "SaleOperationConflictError";
  }
}

export type SaleActor = { id: string; name: string; role: "OWNER" | "STAFF"; businessId: string | null };

export type SaleLineInput = {
  productId?: string | null;
  productName?: string | null;
  size?: "REGULAR" | "LARGE" | string | null;
  quantity: number;
  unitPriceMinor?: number | null;
  unitPrice?: number | null; // legacy major-unit compatibility
  instructions?: string | null;
  isComplimentary?: boolean;
};

export type SaleInput = {
  operationId: string;
  actor: SaleActor;
  items: SaleLineInput[];
  discountMinor?: number | null;
  discount?: number | null; // legacy major-unit compatibility
  discountPercent?: number | null;
  discountReason?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  amountPaidMinor?: number | null;
  amountPaid?: number | null;
  receiptConfirmed?: boolean;
  cupName?: string | null;
  customerId?: string | null;
  notes?: string | null;
  legacyMarker?: string | null;
  orderType?: string | null;
  isComplimentary?: boolean;
  source?: string | null;
  eventDayId?: string | null;
  orderDate?: Date;
  syncTime?: Date;
  approvalId?: string | null;
};

export type SaleResult = {
  orderId: string;
  orderNumber: string;
  totalMinor: number;
  amountPaidMinor: number;
  duplicate: boolean;
  eventDayId: string | null;
};

const TENDERS = ["CASH", "CARD", "BANK_TRANSFER", "OTHER"] as const;
const ORDER_TYPES = ["DINE_IN", "TAKEAWAY", "DELIVERY"] as const;
const SOURCES = ["WALK_IN", "PHONE", "FOODPANDA", "UBER_EATS", "WEBSITE", "OTHER"] as const;

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(record[k])}`).join(",")}}`;
}

function contentHashOf(input: SaleInput) {
  const canonical = {
    businessId: input.actor.businessId,
    items: (input.items || []).map((i) => ({
      productId: i.productId || null,
      productName: i.productName || null,
      size: (i.size || "REGULAR").toUpperCase(),
      quantity: Number(i.quantity),
      unitPriceMinor: i.unitPriceMinor != null ? Math.round(i.unitPriceMinor) : toMinor(i.unitPrice),
      instructions: i.instructions || null,
      isComplimentary: !!i.isComplimentary,
    })),
    discountMinor: input.discountMinor != null ? Math.round(input.discountMinor) : toMinor(input.discount),
    paymentMethod: input.paymentMethod ? String(input.paymentMethod).toUpperCase() : null,
    paymentStatus: input.paymentStatus
      ? String(input.paymentStatus).toUpperCase()
      : (input.amountPaidMinor ?? toMinor(input.amountPaid)) > 0 ? "PAID" : "UNPAID",
    amountPaidMinor: input.amountPaidMinor != null ? Math.round(input.amountPaidMinor) : toMinor(input.amountPaid),
    receiptConfirmed: !!input.receiptConfirmed,
    discountReason: input.discountReason?.trim() || null,
    approvalId: input.approvalId || null,
    cupName: input.cupName || null,
    customerId: input.customerId || null,
    eventDayId: input.eventDayId || null,
    isComplimentary: !!input.isComplimentary,
    orderType: (input.orderType || "DINE_IN").toUpperCase(),
    source: (input.source || "WALK_IN").toUpperCase(),
    orderDate: input.orderDate ? Math.floor(new Date(input.orderDate).getTime() / 1000) : null,
    notes: input.notes || null,
  };
  return createHash("sha256").update(stableStringify(canonical)).digest("hex");
}

function enumOr<T extends string>(value: string | null | undefined, allowed: readonly T[], fallback: T): T {
  const upper = String(value || "").toUpperCase();
  return (allowed as readonly string[]).includes(upper) ? (upper as T) : fallback;
}

/**
 * Single authoritative sale command for both the normal web action and the sync push.
 * All effects (order, lines, payment, sales, stock, ledger, audit, operation record)
 * commit atomically; notifications are queued as a separate retryable side effect.
 */
export async function postSale(input: SaleInput): Promise<SaleResult> {
  const operationId = String(input.operationId || "").trim();
  if (!operationId || operationId.length > 128 || !/^[\w:.-]+$/.test(operationId)) {
    throw new SaleError("A valid immutable operationId is required", "INVALID_OPERATION_ID");
  }
  const businessId = input.actor.businessId;
  if (!businessId) throw new SaleError("No business selected", "NO_BUSINESS");
  const contentHash = contentHashOf(input);

  const sideEffects: { businessId: string; type: string; title: string; message: string }[] = [];

  const committed = await prisma.$transaction(async (tx) => {
    const existing = await tx.saleOperation.findUnique({
      where: { businessId_operationId: { businessId, operationId } },
    });
    if (existing) {
      if (existing.contentHash !== contentHash) throw new SaleOperationConflictError();
      if (existing.status === "POSTED" && existing.resultJson) {
        return { ...(JSON.parse(existing.resultJson) as SaleResult), duplicate: true };
      }
      throw new SaleError(existing.error || "Operation previously rejected", existing.status);
    }

    const [business, actor, settings] = await Promise.all([
      tx.business.findUnique({ where: { id: businessId }, select: { id: true } }),
      tx.user.findFirst({ where: { id: input.actor.id, businessId, active: true }, select: { id: true, name: true, role: true } }),
      getBusinessSettings(businessId),
    ]);
    if (!business) throw new SaleError("Business not found", "NO_BUSINESS");
    if (!actor) throw new SaleError("Active actor not found in this business", "UNAUTHORIZED");

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new SaleError("Order must have at least one item", "EMPTY_ORDER");
    }

    const enabledMethods = (settings.paymentMethods || ["CASH"]).map((m) => String(m).toUpperCase());
    const isFullPR = !!input.isComplimentary;
    const methodRaw = isFullPR ? null : String(input.paymentMethod || "").toUpperCase() || null;
    if (!isFullPR && (!methodRaw || !(TENDERS as readonly string[]).includes(methodRaw))) {
      throw new SaleError("Select a supported payment method", "UNSUPPORTED_TENDER");
    }
    if (methodRaw && !enabledMethods.includes(methodRaw)) {
      throw new SaleError("This payment method is not enabled", "TENDER_DISABLED");
    }

    // Resolve prices & costs privately from trusted product records.
    const productIds = Array.from(new Set(input.items.map((i) => String(i.productId || "").trim()).filter(Boolean)));
    const products = productIds.length
      ? await tx.product.findMany({ where: { businessId, id: { in: productIds } } })
      : [];
    const productById = new Map(products.map((p) => [p.id, p]));

    const lines: {
      productId: string | null;
      productName: string;
      size: string;
      quantity: number;
      unitPriceMinor: number;
      costPriceMinor: number;
      grossMinor: number;
      instructions: string | null;
      isComplimentary: boolean;
    }[] = [];

    for (const line of input.items) {
      const quantity = Number(line.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isInteger(quantity)) {
        throw new SaleError("Item quantity must be a positive whole number", "INVALID_QUANTITY");
      }
      const size = String(line.size || "REGULAR").toUpperCase() === "LARGE" ? "LARGE" : "REGULAR";
      const pid = String(line.productId || "").trim() || null;
      const product = pid ? productById.get(pid) : undefined;
      if (pid && !product) throw new SaleError("Product does not belong to this business", "INVALID_PRODUCT");
      if (product && (product.status === "INACTIVE" || product.status === "DISCONTINUED")) {
        throw new SaleError(`${product.name} is sold out`, "PRODUCT_SOLD_OUT");
      }
      const trustedMajor = size === "LARGE" ? (product?.largePrice ?? null) : (product?.sellingPrice ?? null);
      if (trustedMajor == null) {
        if (size === "LARGE") throw new SaleError(`${product?.name || line.productName} has no configured large price`, "PRICE_NOT_CONFIGURED");
        throw new SaleError("Product price must be configured by the owner", "PRICE_NOT_CONFIGURED");
      }
      const trustedPriceMinor = toMinor(trustedMajor);
      const submittedPriceMinor = line.unitPriceMinor != null ? Math.round(line.unitPriceMinor) : toMinor(line.unitPrice ?? trustedMajor);
      if (submittedPriceMinor !== trustedPriceMinor) {
        throw new SaleError(`Price changed for ${product?.name || line.productName}. Review the cart and retry.`, "PRICE_REVISION");
      }
      const costPriceMinor = product ? toMinor(product.costPrice) : 0;
      const lineComplimentary = isFullPR || !!line.isComplimentary;
      lines.push({
        productId: product?.id ?? null,
        productName: product?.name ?? String(line.productName || "").trim(),
        size,
        quantity,
        unitPriceMinor: trustedPriceMinor,
        costPriceMinor,
        grossMinor: quantity * trustedPriceMinor,
        instructions: line.instructions ? String(line.instructions).trim() : null,
        isComplimentary: lineComplimentary,
      });
    }
    if (lines.some((l) => !l.productName)) throw new SaleError("Product name required", "INVALID_PRODUCT");

    const subtotalMinor = lines.reduce((s, l) => s + l.grossMinor, 0);
    const paidSubtotalMinor = lines.filter((l) => !l.isComplimentary).reduce((s, l) => s + l.grossMinor, 0);
    const compValueMinor = subtotalMinor - paidSubtotalMinor;
    const requestedDiscountMinor = input.discountMinor != null
      ? Math.round(input.discountMinor)
      : input.discount != null
        ? toMinor(input.discount)
        : input.discountPercent != null
          ? percentageFeeMinor(paidSubtotalMinor, input.discountPercent)
          : 0;
    const paidDiscountMinor = isFullPR ? paidSubtotalMinor : Math.max(0, Math.min(paidSubtotalMinor, requestedDiscountMinor));
    const discountMinor = compValueMinor + paidDiscountMinor;
    const discountPercent = paidSubtotalMinor > 0 ? (paidDiscountMinor / paidSubtotalMinor) * 100 : 0;
    if (discountPercent > 20 && actor.role === "STAFF") {
      if (!input.approvalId) {
        throw new SaleError("Owner authorization is required for discounts above 20%", "DISCOUNT_APPROVAL_REQUIRED");
      }
      await requireApprovedRequest({
        businessId,
        approvalId: input.approvalId,
        kind: "DISCOUNT_OVER_LIMIT",
        targetId: operationId,
        amountMinor: paidDiscountMinor,
      });
    }
    if (!isFullPR && lines.some((l) => l.isComplimentary) && actor.role === "STAFF") {
      if (!input.approvalId) throw new SaleError("Owner authorization is required for complimentary items", "PR_APPROVAL_REQUIRED");
      await requireApprovedRequest({
        businessId,
        approvalId: input.approvalId,
        kind: "PR",
        targetId: operationId,
        amountMinor: compValueMinor,
      });
    }
    if (isFullPR && actor.role === "STAFF") {
      if (!input.approvalId) throw new SaleError("Owner authorization is required for a complimentary order", "PR_APPROVAL_REQUIRED");
      await requireApprovedRequest({
        businessId,
        approvalId: input.approvalId,
        kind: "PR",
        targetId: operationId,
        amountMinor: subtotalMinor,
      });
    }
    const paidAllocations = allocateDiscountMinor(paidDiscountMinor, lines.map((l) => ({ weightMinor: l.grossMinor, eligible: !l.isComplimentary })));
    const allocations = lines.map((l, i) => l.isComplimentary ? l.grossMinor : paidAllocations[i]);

    const cardFeePercent = Number(settings.cardFeePercent ?? 2.5);
    const cardFeeMinor = methodRaw === "CARD" && !isFullPR ? percentageFeeMinor(paidSubtotalMinor, cardFeePercent) : 0;
    const totalMinor = isFullPR ? 0 : Math.max(0, subtotalMinor - discountMinor + cardFeeMinor);

    const amountPaidMinor = isFullPR
      ? 0
      : input.amountPaidMinor != null
        ? Math.round(input.amountPaidMinor)
        : toMinor(input.amountPaid);

    const requestedStatus = String(input.paymentStatus || "").toUpperCase();
    let paymentStatus: "PAID" | "UNPAID" | "PARTIALLY_PAID";
    let recordedPaymentMinor = 0;
    if (isFullPR || totalMinor === 0) {
      paymentStatus = "PAID";
    } else if (requestedStatus === "UNPAID" || (settings.allowUnpaid && amountPaidMinor === 0 && requestedStatus !== "PAID")) {
      if (!settings.allowUnpaid) throw new SaleError("Unpaid sales are not enabled. Keep the cart as a draft.", "UNPAID_DISABLED");
      if (amountPaidMinor !== 0) throw new SaleError("Unpaid order cannot include a payment", "INVALID_PAYMENT");
      paymentStatus = "UNPAID";
    } else if (methodRaw !== "CASH") {
      // Non-cash is never charged here; the cashier must deliberately confirm
      // that the external receipt was obtained. No invented transaction ID.
      if (!input.receiptConfirmed) {
        throw new SaleError("Confirm external receipt for non-cash payment", "RECEIPT_CONFIRMATION_REQUIRED");
      }
      paymentStatus = "PAID";
      recordedPaymentMinor = totalMinor;
    } else {
      if (amountPaidMinor <= 0) throw new SaleError("Enter cash received to complete this sale", "INSUFFICIENT_TENDER");
      if (amountPaidMinor < totalMinor) {
        if (settings.allowUnpaid && requestedStatus === "PARTIALLY_PAID") {
          paymentStatus = "PARTIALLY_PAID";
          recordedPaymentMinor = amountPaidMinor;
        } else {
          throw new SaleError("Cash received is less than the total", "INSUFFICIENT_TENDER");
        }
      } else {
        paymentStatus = "PAID";
        // Cash change is returned to the customer, never recorded as income.
        recordedPaymentMinor = totalMinor;
      }
    }

    // Event attribution: verify the day is open on a started active event.
    let eventDayId: string | null = null;
    let eventDayName: string | null = null;
    if (input.eventDayId) {
      const day = await tx.eventDay.findFirst({
        where: { id: input.eventDayId, closedAt: null, event: { businessId, isActive: true, startedAt: { not: null } } },
        include: { event: { select: { name: true } } },
      });
      if (!day) throw new SaleError("Requested event day is not open", "INVALID_EVENT_DAY");
      eventDayId = day.id;
      eventDayName = `${day.event.name} · ${day.name}`;
    } else {
      // Legacy day-carryover behavior: yesterday's still-open day owns midnight orders.
      const saleInstant = input.orderDate ?? new Date();
      const dateKey = PKT_DATE_KEY(saleInstant);
      const openDays = await tx.eventDay.findMany({
        where: { closedAt: null, event: { businessId, isActive: true, startedAt: { not: null } } },
        include: { event: { select: { name: true } } },
        orderBy: [{ date: "asc" }, { dayNumber: "asc" }],
      });
      const yesterday = previousDateKey(dateKey);
      const carry = openDays.find((d) => d.date && PKT_DATE_KEY(d.date) === yesterday);
      const today = openDays.find((d) => d.date && PKT_DATE_KEY(d.date) === dateKey);
      const chosen = carry || today;
      if (chosen) {
        eventDayId = chosen.id;
        eventDayName = `${chosen.event.name} · ${chosen.name}`;
      }
    }

    // Safe sequential slip allocation under concurrency.
    let orderNumber = "";
    for (let attempt = 0; attempt < 12 && !orderNumber; attempt++) {
      let seq = await tx.slipSequence.findUnique({ where: { businessId } });
      if (!seq) {
        const existingNumbers = await tx.order.findMany({ where: { businessId }, select: { orderNumber: true } });
        const max = existingNumbers.reduce((m, o) => {
          const match = /^#(\d+)$/.exec(o.orderNumber);
          return match ? Math.max(m, Number(match[1])) : m;
        }, 0);
        try {
          seq = await tx.slipSequence.create({ data: { businessId, lastNumber: max } });
        } catch {
          continue; // another transaction created it first
        }
      }
      const next = seq.lastNumber + 1;
      const updated = await tx.slipSequence.updateMany({
        where: { businessId, lastNumber: seq.lastNumber },
        data: { lastNumber: next },
      });
      if (updated.count === 1) orderNumber = `#${next}`;
    }
    if (!orderNumber) throw new SaleError("Could not allocate a slip number; retry", "SLIP_ALLOCATION_FAILED");

    const orderDate = input.orderDate ?? new Date();
    const notes = [input.legacyMarker, input.notes && String(input.notes).trim() ? String(input.notes).trim() : null]
      .filter(Boolean)
      .join(" | ") || null;
    const cupName = input.cupName ? String(input.cupName).trim() : null;

    const totalCogsMinor = lines.reduce((s, l) => s + l.quantity * l.costPriceMinor, 0);
    const grossProfitMinor = totalMinor - (isFullPR ? totalCogsMinor : totalCogsMinor);
    // Revenue for a complimentary sale is zero; its cost is still a real cost of the promotion.
    const effectiveGrossProfitMinor = isFullPR ? -totalCogsMinor : grossProfitMinor;

    const order = await tx.order.create({
      data: {
        businessId,
        orderNumber,
        customerId: input.customerId || null,
        orderDate,
        status: "COMPLETED",
        paymentStatus,
        paymentMethod: (methodRaw as "CASH" | "CARD" | "BANK_TRANSFER" | "OTHER" | null) ?? null,
        orderType: enumOr(input.orderType, ORDER_TYPES, "DINE_IN"),
        isComplimentary: isFullPR,
        cardFee: fromMinor(cardFeeMinor),
        source: enumOr(input.source, SOURCES, "WALK_IN"),
        eventDayId,
        subtotal: fromMinor(subtotalMinor),
        discount: fromMinor(discountMinor),
        total: fromMinor(totalMinor),
        amountPaid: fromMinor(recordedPaymentMinor),
        totalCogs: fromMinor(totalCogsMinor),
        grossProfit: fromMinor(effectiveGrossProfitMinor),
        subtotalMinor,
        discountMinor,
        cardFeeMinor,
        totalMinor,
        amountPaidMinor: recordedPaymentMinor,
        totalCogsMinor,
        grossProfitMinor: effectiveGrossProfitMinor,
        notes,
        userId: actor.id,
        items: {
          create: lines.map((l, idx) => ({
            productId: l.productId,
            productName: l.productName,
            quantity: l.quantity,
            unitPrice: fromMinor(l.unitPriceMinor),
            costPrice: fromMinor(l.costPriceMinor),
            discount: fromMinor(allocations[idx]),
            lineTotal: fromMinor(l.grossMinor - allocations[idx]),
            instructions: l.instructions,
            size: l.size,
            isComplimentary: l.isComplimentary,
            unitPriceMinor: l.unitPriceMinor,
            costPriceMinor: l.costPriceMinor,
            discountMinor: allocations[idx],
            lineTotalMinor: l.grossMinor - allocations[idx],
          })),
        },
      },
      include: { items: true },
    });

    if (recordedPaymentMinor > 0) {
      await tx.payment.create({
        data: {
          businessId,
          orderId: order.id,
          customerId: input.customerId || null,
          amount: fromMinor(recordedPaymentMinor),
          amountMinor: recordedPaymentMinor,
          method: methodRaw as "CASH" | "CARD" | "BANK_TRANSFER" | "OTHER",
          date: orderDate,
          reference: order.orderNumber,
          operationId,
        },
      });
    }

    // Inventory deduction only when stock tracking is enabled; each line once.
    if (settings.trackStock !== false) {
      for (const l of lines) {
        if (!l.productId) continue;
        const product = await tx.product.findUnique({ where: { id: l.productId } });
        if (!product) throw new SaleError(`Product ${l.productName} not found`, "INVALID_PRODUCT");
        const newStock = Math.max(0, product.currentStock - l.quantity);
        await tx.product.update({ where: { id: product.id }, data: { currentStock: newStock } });
        await tx.inventoryMovement.create({
          data: {
            businessId,
            productId: product.id,
            productName: product.name,
            type: "SALE",
            quantity: -l.quantity,
            balanceAfter: newStock,
            referenceType: "ORDER",
            referenceId: order.id,
            notes: `Sold on ${order.orderNumber}`,
            userId: actor.id,
          },
        });
      }
    }

    // Item-level sales history uses net allocated revenue and trusted cost.
    for (let idx = 0; idx < lines.length; idx++) {
      const l = lines[idx];
      const revenueMinor = l.grossMinor - allocations[idx];
      const profitMinor = revenueMinor - l.quantity * l.costPriceMinor;
      await tx.sale.create({
        data: {
          businessId,
          orderId: order.id,
          productId: l.productId,
          productName: l.productName,
          quantity: l.quantity,
          revenue: fromMinor(revenueMinor),
          cost: fromMinor(l.quantity * l.costPriceMinor),
          profit: fromMinor(profitMinor),
          revenueMinor,
          costMinor: l.quantity * l.costPriceMinor,
          profitMinor,
          isComplimentary: l.isComplimentary,
          date: orderDate,
        },
      });
    }

    // Ledger: money in is actual collected amount (change excluded), fee included once.
    if (recordedPaymentMinor > 0) {
      const lastTx = await tx.financialTransaction.findFirst({
        where: { businessId },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      });
      const lastBalanceMinor = effectiveMinor(lastTx?.balanceMinor, lastTx?.balance);
      const newBalanceMinor = lastBalanceMinor + recordedPaymentMinor;
      await tx.financialTransaction.create({
        data: {
          businessId,
          date: orderDate,
          type: "SALE",
          category: "Sales",
          description: `Sale — ${order.orderNumber}`,
          referenceType: "ORDER",
          referenceId: order.id,
          moneyIn: fromMinor(recordedPaymentMinor),
          moneyOut: 0,
          moneyInMinor: recordedPaymentMinor,
          moneyOutMinor: 0,
          balance: fromMinor(newBalanceMinor),
          balanceMinor: newBalanceMinor,
          paymentMethod: (methodRaw as "CASH" | "CARD" | "BANK_TRANSFER" | "OTHER" | null) ?? null,
          userId: actor.id,
          operationId,
        },
      });
      await recomputeLedgerBalances(tx, businessId);
    }

    await tx.auditLog.create({
      data: {
        businessId,
        userId: actor.id,
        userName: actor.name,
        action: "Sale posted",
        entityType: "Order",
        entityId: order.id,
        details: `${order.orderNumber} ${fromMinor(totalMinor)} ${methodRaw || "PR"} (op ${operationId})${cupName ? ` cup ${cupName}` : ""}${eventDayName ? ` · ${eventDayName}` : ""}.`,
      },
    });

    const result: SaleResult = {
      orderId: order.id,
      orderNumber: order.orderNumber,
      totalMinor,
      amountPaidMinor: recordedPaymentMinor,
      duplicate: false,
      eventDayId,
    };
    await tx.saleOperation.create({
      data: {
        businessId,
        operationId,
        kind: "SALE",
        contentHash,
        status: "POSTED",
        orderId: order.id,
        resultJson: JSON.stringify(result),
      },
    });

    // Queue retryable notifications; never block or roll back the sale.
    const paidUnits = lines.reduce((s, l) => s + l.quantity, 0);
    sideEffects.push({
      businessId,
      type: "achievement",
      title: "Drink milestone reached!",
      message: `${paidUnits} drinks in this sale; check daily total for the 100-drink milestone.`,
    });
    if (paymentStatus !== "PAID") {
      sideEffects.push({ businessId, type: "unpaid_order", title: "Unpaid order", message: `Order ${order.orderNumber} is ${paymentStatus}.` });
    }
    if (settings.trackStock !== false) {
      for (const l of lines) {
        if (!l.productId) continue;
        const p = await tx.product.findUnique({ where: { id: l.productId } });
        if (p && p.reorderLevel > 0 && p.currentStock <= p.reorderLevel) {
          sideEffects.push({ businessId, type: "low_stock", title: "Low stock", message: `${p.name} is below reorder level (${p.currentStock} remaining).` });
        }
        if (p && p.currentStock <= 0) {
          sideEffects.push({ businessId, type: "out_of_stock", title: "Out of stock", message: `${p.name} is out of stock.` });
        }
      }
    }
    return result;
  });

  for (const effect of sideEffects) {
    try {
      const settings = await getBusinessSettings(effect.businessId);
      if (!isNotificationEnabled(settings, effect.type)) continue;
      await prisma.pendingNotification.create({ data: effect });
      await flushPendingNotifications(effect.businessId);
    } catch {
      // Notification delivery is retryable and must never fail a committed sale.
    }
  }
  return committed;
}

/** Retry queued notification delivery; leaves queued rows on failure. */
export async function flushPendingNotifications(businessId: string) {
  const queued = await prisma.pendingNotification.findMany({
    where: { businessId, deliveredAt: null, nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: 25,
  });
  for (const n of queued) {
    try {
      await prisma.notification.create({ data: { businessId, type: n.type, title: n.title, message: n.message } });
      await prisma.pendingNotification.update({ where: { id: n.id }, data: { deliveredAt: new Date(), error: null } });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "delivery failed";
      const attempts = n.attempts + 1;
      await prisma.pendingNotification.update({
        where: { id: n.id },
        data: { attempts, error: message, nextAttemptAt: new Date(Date.now() + Math.min(60000, 1000 * 2 ** attempts)) },
      });
    }
  }
}

/** Resolves an operation ID without posting anything new (for uncertain results). */
export async function lookupSaleOperation(businessId: string, operationId: string) {
  const op = await prisma.saleOperation.findUnique({ where: { businessId_operationId: { businessId, operationId } } });
  return op ? { status: op.status, result: op.resultJson ? (JSON.parse(op.resultJson) as SaleResult) : null } : null;
}
