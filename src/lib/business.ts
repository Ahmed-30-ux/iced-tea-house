import { MovementType, PaymentMethod, PaymentStatus, ProductStatus, TransactionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings, isNotificationEnabled } from "@/lib/business-settings";
import { generateNumber } from "@/lib/utils";
import type { SessionUser } from "@/lib/auth";

export type OrderInputItem = {
  productId?: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  instructions?: string | null;
};

export type CreatedBy = Pick<SessionUser, "id" | "name" | "businessId">;

function requireBusiness(session: CreatedBy) {
  if (!session.businessId) throw new Error("No business selected");
  return session.businessId;
}

// ===== AUDIT + NOTIFICATIONS =====

export async function writeAudit(
  businessId: string,
  user: CreatedBy | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details?: string
) {
  await prisma.auditLog.create({
    data: {
      businessId,
      userId: user?.id ?? null,
      userName: user?.name ?? "system",
      action,
      entityType,
      entityId,
      details,
    },
  });
}

export async function notify(businessId: string, type: string, title: string, message: string) {
  const settings = await getBusinessSettings(businessId);
  if (!isNotificationEnabled(settings, type)) return;
  await prisma.notification.create({ data: { businessId, type, title, message } });
}

export async function checkLowStock(businessId: string) {
  const products = await prisma.product.findMany({
    where: { businessId, status: "ACTIVE" },
  });
  const alerts = products.filter((p) => p.reorderLevel > 0 && p.currentStock <= p.reorderLevel);
  const out = products.filter((p) => p.currentStock <= 0);
  for (const p of out) {
    await notify(businessId, "out_of_stock", "Out of stock", `${p.name} is out of stock.`);
  }
  for (const p of alerts) {
    await notify(businessId, "low_stock", "Low stock", `${p.name} is below reorder level (${p.currentStock} remaining).`);
  }
  return alerts;
}

// ===== ORDERS =====

/**
 * Compatibility wrapper for legacy callers. All posting goes through the single
 * authoritative sale command so stock, ledger, sales and audit are never split.
 */
export async function createOrder(params: {
  operationId: string;
  session: CreatedBy & { role?: "OWNER" | "STAFF" };
  customerId?: string | null;
  items: OrderInputItem[];
  discount?: number;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  amountPaid?: number;
  status?: string | null;
  notes?: string | null;
  orderType?: string | null;
  isComplimentary?: boolean;
  source?: string | null;
  eventDayId?: string | null;
  orderDate?: Date;
}) {
  if (!params.operationId?.trim()) throw new Error("Legacy order creation requires a stable operationId.");
  const { postSale } = await import("@/lib/sale");
  const result = await postSale({
    operationId: params.operationId.trim(),
    actor: {
      id: params.session.id,
      name: params.session.name,
      role: params.session.role ?? "OWNER",
      businessId: params.session.businessId,
    },
    customerId: params.customerId,
    items: params.items.map((i) => ({
      productId: i.productId,
      productName: i.productName,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      instructions: i.instructions,
    })),
    discount: params.discount,
    paymentMethod: params.paymentMethod,
    paymentStatus: params.paymentStatus,
    amountPaid: params.amountPaid,
    notes: params.notes,
    orderType: params.orderType,
    isComplimentary: params.isComplimentary,
    source: params.source,
    eventDayId: params.eventDayId,
    orderDate: params.orderDate,
  });
  return prisma.order.findUnique({ where: { id: result.orderId }, include: { items: true } });
}

export async function addPayment(params: {
  session: CreatedBy & { role?: "OWNER" | "STAFF" };
  orderId: string;
  amount: number;
  method: string;
  operationId: string;
}) {
  const businessId = requireBusiness(params.session);
  const { postSettlement } = await import("@/lib/sale-operations");
  return postSettlement({
    operationId: params.operationId,
    actor: {
      id: params.session.id,
      name: params.session.name,
      role: params.session.role ?? "OWNER",
      businessId,
    },
    orderId: params.orderId,
    amountMinor: Math.round(params.amount * 100),
    method: params.method,
  });
}

export async function getLastBalance(businessId: string) {
  const last = await prisma.financialTransaction.findFirst({
    where: { businessId },
    orderBy: { date: "desc" },
  });
  return last?.balance ?? 0;
}

/** Compatibility guard: only authoritative postSale may complete a new sale. */
export async function completeOrder(params: { session: CreatedBy; orderId: string }) {
  const businessId = requireBusiness(params.session);
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: { items: true, sales: true },
  });
  if (!order || order.businessId !== businessId) throw new Error("Order not found");
  if (order.status === "CANCELLED" || order.status === "ORDER_REFUND" || order.status === "RETURNED") {
    throw new Error(`Order is already ${order.status}`);
  }
  if (order.status === "COMPLETED" || order.sales.length > 0) return;
  throw new Error("This legacy draft cannot be completed through the old path. Re-enter it as a new authoritative sale.");
}

const REVERSED_ORDER_STATUSES = ["CANCELLED", "ORDER_REFUND", "RETURNED"] as const;
type ReversedOrderStatus = (typeof REVERSED_ORDER_STATUSES)[number];

const REVERSED_LABELS: Record<ReversedOrderStatus, string> = {
  CANCELLED: "cancelled",
  ORDER_REFUND: "refunded",
  RETURNED: "returned",
};

/** Safe legacy cancellation guard; refunds use the approved full-refund command. */
async function reverseOrder(params: {
  session: CreatedBy;
  orderId: string;
  target: ReversedOrderStatus;
  reason?: string;
}) {
  const businessId = requireBusiness(params.session);
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: { items: true },
  });
  if (!order || order.businessId !== businessId) throw new Error("Order not found");
  if ((REVERSED_ORDER_STATUSES as readonly string[]).includes(order.status)) {
    throw new Error(`Order is already ${order.status}`);
  }
  if (params.target !== "CANCELLED") {
    throw new Error("Refund/return requires the approved full-refund command; stock is never restored automatically.");
  }
  if (order.amountPaid > 0) {
    throw new Error("Paid orders require a separately approved full refund; they cannot be cancelled.");
  }

  // Cancellation records no cash movement and never assumes that prepared stock is reusable.
  await prisma.order.update({
    where: { id: order.id },
    data: { status: params.target },
  });

  await writeAudit(businessId, params.session, "Order reversed", "Order", order.id, `${order.orderNumber} ${REVERSED_LABELS[params.target]}.${params.reason ? ` Reason: ${params.reason}` : ""}`);
}

/** Cancel an unpaid order without inventing a payment return or restoring stock. */
export async function cancelOrder(params: { session: CreatedBy; orderId: string; reason?: string }) {
  await reverseOrder({ ...params, target: "CANCELLED" });
}

export async function updateOrderStatus(params: {
  session: CreatedBy;
  orderId: string;
  status: string;
}) {
  const businessId = requireBusiness(params.session);
  const order = await prisma.order.findUnique({ where: { id: params.orderId } });
  if (!order || order.businessId !== businessId) throw new Error("Order not found");

  const target = params.status as string;

  if (target === "COMPLETED" && order.status !== "COMPLETED") {
    await completeOrder({ session: params.session, orderId: order.id });
    return;
  }
  if (target === "CANCELLED" && order.status !== "CANCELLED") {
    await cancelOrder({ session: params.session, orderId: order.id });
    return;
  }
  if (target === "ORDER_REFUND" && order.status !== "ORDER_REFUND") {
    await reverseOrder({ session: params.session, orderId: order.id, target: "ORDER_REFUND" });
    return;
  }
  if (target === "RETURNED" && order.status !== "RETURNED") {
    await reverseOrder({ session: params.session, orderId: order.id, target: "RETURNED" });
    return;
  }

  if (target === order.status) return;
  throw new Error(`Order status '${target}' cannot be changed through the legacy status path.`);
}

// ===== PRODUCTS =====

export async function createProduct(params: {
  session: CreatedBy;
  name: string;
  sku?: string | null;
  categoryId?: string | null;
  sellingPrice: number;
  largePrice?: number | null;
  costPrice: number;
  imageUrl?: string | null;
  openingStock?: number;
}) {
  const businessId = requireBusiness(params.session);
  const product = await prisma.product.create({
    data: {
      businessId,
      name: params.name,
      sku: params.sku?.trim() || null,
      categoryId: params.categoryId || null,
      sellingPrice: params.sellingPrice,
      largePrice: params.largePrice ?? null,
      costPrice: params.costPrice,
      imageUrl: params.imageUrl || null,
      currentStock: params.openingStock ?? 0,
    },
  });

  if ((params.openingStock ?? 0) > 0) {
    await prisma.inventoryMovement.create({
      data: {
        businessId,
        productId: product.id,
        productName: product.name,
        type: "ADJUSTMENT",
        quantity: params.openingStock!,
        balanceAfter: params.openingStock!,
        referenceType: "OPENING_STOCK",
        notes: "Opening stock",
        userId: params.session.id,
      },
    });
  }

  await writeAudit(businessId, params.session, "Product created", "Product", product.id, `${product.name} created.`);
  return product;
}

export async function updateProduct(params: {
  session: CreatedBy;
  id: string;
  name: string;
  sku?: string | null;
  categoryId?: string | null;
  sellingPrice: number;
  largePrice?: number | null;
  costPrice: number;
  imageUrl?: string | null;
  status?: string;
}) {
  const businessId = requireBusiness(params.session);
  const existing = await prisma.product.findUnique({ where: { id: params.id } });
  if (!existing || existing.businessId !== businessId) throw new Error("Product not found");

  const product = await prisma.product.update({
    where: { id: params.id },
    data: {
      name: params.name,
      sku: params.sku?.trim() || null,
      categoryId: params.categoryId || null,
      sellingPrice: params.sellingPrice,
      largePrice: params.largePrice ?? null,
      costPrice: params.costPrice,
      imageUrl: params.imageUrl || existing.imageUrl,
      status: (params.status as ProductStatus) ?? existing.status,
    },
  });

  await writeAudit(businessId, params.session, "Product edited", "Product", product.id, `${product.name} updated.`);
  return product;
}

export async function adjustInventory(params: {
  session: CreatedBy;
  productId: string;
  quantity: number; // signed
  type: string;
  notes?: string;
}) {
  const businessId = requireBusiness(params.session);
  const product = await prisma.product.findUnique({ where: { id: params.productId } });
  if (!product || product.businessId !== businessId) throw new Error("Product not found");

  const newStock = Math.max(0, product.currentStock + params.quantity);
  await prisma.product.update({ where: { id: product.id }, data: { currentStock: newStock } });
  const movement = await prisma.inventoryMovement.create({
    data: {
      businessId,
      productId: product.id,
      productName: product.name,
      type: (params.type as MovementType) ?? "ADJUSTMENT",
      quantity: params.quantity,
      balanceAfter: newStock,
      referenceType: "MANUAL",
      notes: params.notes || "Manual adjustment",
      userId: params.session.id,
    },
  });

  await writeAudit(businessId, params.session, "Inventory adjusted", "Product", product.id, `${product.name} adjusted by ${params.quantity}.`);
  return movement;
}

// ===== PURCHASES =====

export async function createPurchase(params: {
  session: CreatedBy;
  supplierId?: string | null;
  items: { productId?: string | null; productName: string; quantity: number; unitCost: number }[];
  paymentStatus?: string;
  paymentMethod?: string | null;
  amountPaid?: number;
  notes?: string | null;
  purchaseDate?: Date;
}) {
  const businessId = requireBusiness(params.session);
  if (!params.items.length) throw new Error("Purchase must have at least one item");

  const totalCost = params.items.reduce((s, i) => s + i.quantity * i.unitCost, 0);
  const amountPaid = Math.max(0, Number(params.amountPaid ?? 0));
  const paymentStatus = params.paymentStatus ?? (totalCost <= amountPaid ? "PAID" : amountPaid > 0 ? "PARTIALLY_PAID" : "UNPAID");

  const purchase = await prisma.purchase.create({
    data: {
      businessId,
      purchaseNumber: generateNumber("PUR"),
      supplierId: params.supplierId || null,
      purchaseDate: params.purchaseDate ?? new Date(),
      status: "PENDING",
      paymentStatus: (paymentStatus as PaymentStatus) ?? "UNPAID",
      paymentMethod: (params.paymentMethod as PaymentMethod) || null,
      totalCost,
      amountPaid,
      notes: params.notes,
      userId: params.session.id,
      items: {
        create: params.items.map((i) => ({
          productId: i.productId || null,
          productName: i.productName,
          quantity: i.quantity,
          unitCost: i.unitCost,
          lineTotal: i.quantity * i.unitCost,
        })),
      },
    },
  });

  await writeAudit(businessId, params.session, "Purchase created", "Purchase", purchase.id, `Purchase ${purchase.purchaseNumber} created (${totalCost}).`);
  return purchase;
}

export async function receivePurchase(params: { session: CreatedBy; purchaseId: string }) {
  const businessId = requireBusiness(params.session);
  const purchase = await prisma.purchase.findUnique({
    where: { id: params.purchaseId },
    include: { items: true },
  });
  if (!purchase || purchase.businessId !== businessId) throw new Error("Purchase not found");
  if (purchase.status === "RECEIVED") throw new Error("Purchase already received");
  if (purchase.status === "CANCELLED") throw new Error("Purchase is cancelled");

  // 1. Increase inventory
  for (const item of purchase.items) {
    if (item.productId) {
      const product = await prisma.product.findUnique({ where: { id: item.productId } });
      if (product) {
        const newStock = product.currentStock + item.quantity;
        await prisma.product.update({ where: { id: product.id }, data: { currentStock: newStock } });
        await prisma.inventoryMovement.create({
          data: {
            businessId,
            productId: product.id,
            productName: product.name,
            type: "PURCHASE",
            quantity: item.quantity,
            balanceAfter: newStock,
            referenceType: "PURCHASE",
            referenceId: purchase.id,
            notes: `Received ${purchase.purchaseNumber}`,
            userId: params.session.id,
          },
        });
      }
    }
  }

  // 2. Record money out if paid
  if (purchase.amountPaid > 0) {
    const last = await getLastBalance(businessId);
    await prisma.financialTransaction.create({
      data: {
        businessId,
        date: new Date(),
        type: "PURCHASE",
        category: "Purchases",
        description: `Purchase — ${purchase.purchaseNumber}`,
        referenceType: "PURCHASE",
        referenceId: purchase.id,
        moneyIn: 0,
        moneyOut: purchase.amountPaid,
        balance: Math.round((last - purchase.amountPaid) * 100) / 100,
        paymentMethod: purchase.paymentMethod,
        userId: params.session.id,
      },
    });
  }

  await prisma.purchase.update({ where: { id: purchase.id }, data: { status: "RECEIVED" } });
  await writeAudit(businessId, params.session, "Purchase received", "Purchase", purchase.id, `${purchase.purchaseNumber} received into inventory.`);
  await checkLowStock(businessId);
}

export async function cancelPurchase(params: { session: CreatedBy; purchaseId: string }) {
  const businessId = requireBusiness(params.session);
  const purchase = await prisma.purchase.findUnique({ where: { id: params.purchaseId } });
  if (!purchase || purchase.businessId !== businessId) throw new Error("Purchase not found");
  if (purchase.status === "RECEIVED") throw new Error("Cannot cancel a received purchase");

  await prisma.purchase.update({ where: { id: purchase.id }, data: { status: "CANCELLED" } });
  await writeAudit(businessId, params.session, "Purchase cancelled", "Purchase", purchase.id, `${purchase.purchaseNumber} cancelled.`);
}

// ===== EXPENSES =====

export async function createExpense(params: {
  session: CreatedBy;
  category: string;
  description: string;
  amount: number;
  paymentMethod?: string;
  date?: Date;
  notes?: string | null;
  receiptUrl?: string | null;
  eventDayId?: string | null;
}) {
  const businessId = requireBusiness(params.session);
  const expense = await prisma.expense.create({
    data: {
      businessId,
      expenseNumber: generateNumber("EXP"),
      category: params.category,
      description: params.description,
      amount: params.amount,
      paymentMethod: (params.paymentMethod as PaymentMethod) ?? "CASH",
      date: params.date ?? new Date(),
      notes: params.notes,
      receiptUrl: params.receiptUrl,
      eventDayId: params.eventDayId || null,
      userId: params.session.id,
    },
  });

  const last = await getLastBalance(businessId);
  await prisma.financialTransaction.create({
    data: {
      businessId,
      date: expense.date,
      type: "EXPENSE",
      category: params.category,
      description: params.description,
      referenceType: "EXPENSE",
      referenceId: expense.id,
      moneyIn: 0,
      moneyOut: params.amount,
      balance: Math.round((last - params.amount) * 100) / 100,
      paymentMethod: (params.paymentMethod as PaymentMethod) ?? "CASH",
      userId: params.session.id,
    },
  });

  await writeAudit(businessId, params.session, "Expense created", "Expense", expense.id, `${params.category}: ${params.amount} — ${params.description}`);

  if (params.amount >= 50000) {
    await notify(businessId, "large_expense", "Large expense", `Expense of ${params.amount} recorded (${params.category}).`);
  }
  return expense;
}

// ===== CUSTOMERS =====

export async function createCustomer(params: {
  session: CreatedBy;
  name: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}) {
  const businessId = requireBusiness(params.session);
  const customer = await prisma.customer.create({
    data: {
      businessId,
      name: params.name,
      phone: params.phone || null,
      email: params.email || null,
      notes: params.notes || null,
    },
  });
  await writeAudit(businessId, params.session, "Customer created", "Customer", customer.id, `${customer.name} added.`);
  return customer;
}

export async function updateCustomer(params: {
  session: CreatedBy;
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}) {
  const businessId = requireBusiness(params.session);
  const customer = await prisma.customer.update({
    where: { id: params.id },
    data: {
      name: params.name,
      phone: params.phone || null,
      email: params.email || null,
      notes: params.notes || null,
    },
  });
  await writeAudit(businessId, params.session, "Customer edited", "Customer", customer.id, `${customer.name} updated.`);
  return customer;
}

// ===== SUPPLIERS =====

export async function createSupplier(params: {
  session: CreatedBy;
  name: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
}) {
  const businessId = requireBusiness(params.session);
  const supplier = await prisma.supplier.create({
    data: {
      businessId,
      name: params.name,
      phone: params.phone || null,
      email: params.email || null,
      notes: params.notes || null,
    },
  });
  await writeAudit(businessId, params.session, "Supplier created", "Supplier", supplier.id, `${supplier.name} added.`);
  return supplier;
}

// ===== FINANCE: record manual adjustment =====

export async function recordFinancialAdjustment(params: {
  session: CreatedBy;
  type: string;
  description: string;
  moneyIn: number;
  moneyOut: number;
  paymentMethod?: string;
  category?: string;
}) {
  const businessId = requireBusiness(params.session);
  const last = await getLastBalance(businessId);
  const tx = await prisma.financialTransaction.create({
    data: {
      businessId,
      type: params.type as TransactionType,
      category: params.category ?? "Adjustment",
      description: params.description,
      referenceType: "MANUAL",
      moneyIn: params.moneyIn,
      moneyOut: params.moneyOut,
      balance: Math.round((last + params.moneyIn - params.moneyOut) * 100) / 100,
      paymentMethod: (params.paymentMethod as PaymentMethod) ?? null,
      date: new Date(),
      userId: params.session.id,
    },
  });
  await writeAudit(businessId, params.session, "Financial adjustment", "Transaction", tx.id, params.description);
  return tx;
}
