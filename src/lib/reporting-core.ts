import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { effectiveMinor } from "@/lib/money";

export type ReportRange = { from: Date; to: Date };
type ReportOrder = Prisma.OrderGetPayload<{
  include: {
    items: true;
    payments: true;
    refunds: true;
    sales: { include: { product: true } };
    eventDay: { include: { event: true } };
  };
}>;
type ReportSale = ReportOrder["sales"][number];

export const REVERSED_ORDER_STATUSES = ["CANCELLED", "VOID", "REFUNDED", "ORDER_REFUND", "RETURNED"] as const;

export function isReversedOrder(o: { status: string; refundedMinor?: number }) {
  return (REVERSED_ORDER_STATUSES as readonly string[]).includes(o.status) || (o.refundedMinor ?? 0) > 0;
}

export function inRange(date: Date, range: ReportRange) {
  return date >= range.from && date <= range.to;
}

export type SharedReport = {
  revenue: number;          // non-reversed paid sales by original order date; fees included once
  complimentaryValue: number; // normal selling value given as PR (no payment invented)
  refunds: number;          // actual funds returned, by refund date
  netCollected: number;     // confirmed receipts minus confirmed returns, by original sale attribution
  cogs: number;             // cost of non-reversed sales (including PR)
  grossProfit: number;      // revenue - cogs (excludes PR cost from revenue line; prCost tracked separately)
  prCost: number;
  expenses: number;
  paidDrinkUnits: number;
  paidOrderCount: number;
  paymentBreakdown: Record<string, number>;
  cashMovement: { moneyIn: number; moneyOut: number; net: number };
  orders: ReportOrder[];
  sales: ReportSale[];
  refundsByOrder: Map<string, number>;
};

/**
 * Single source of truth for sales, units, refunds and cash movement.
 * Attribution is by original order date; cash movement is by transaction date.
 * A refunded order is excluded from the revenue base once, and its actual return
 * is tracked separately — never removed from base AND subtracted again.
 */
export async function getSharedReport(businessId: string, range: ReportRange): Promise<SharedReport> {
  const [orders, txs, expenses] = await Promise.all([
    prisma.order.findMany({
      where: { businessId, orderDate: { gte: range.from, lte: range.to } },
      include: { items: true, payments: true, refunds: true, sales: { include: { product: true } }, eventDay: { include: { event: true } } },
      orderBy: { orderDate: "asc" },
    }),
    prisma.financialTransaction.findMany({ where: { businessId, date: { gte: range.from, lte: range.to } } }),
    prisma.expense.findMany({ where: { businessId, date: { gte: range.from, lte: range.to } } }),
  ]);

  const refundsByOrder = new Map<string, number>();
  orders.forEach((o) => {
    const amount = o.refunds.reduce((r, f) => r + effectiveMinor(f.amountMinor, undefined) / 100, 0)
      || (o.refundedMinor ? o.refundedMinor / 100 : 0);
    if (amount > 0) refundsByOrder.set(o.id, amount);
  });
  const refundTxsInRange = txs.filter((t) => t.type === "REFUND").reduce((s, t) => s + effectiveMinor(t.moneyOutMinor, t.moneyOut) / 100, 0);

  let revenue = 0;
  let complimentaryValue = 0;
  let cogs = 0;
  let prCost = 0;
  let paidDrinkUnits = 0;
  let paidOrderCount = 0;
  const paymentBreakdown: Record<string, number> = {};
  const validSales: ReportSale[] = [];

  for (const o of orders) {
    if (isReversedOrder(o)) continue;
    const total = effectiveMinor(o.totalMinor, o.total) / 100;
    const paid = effectiveMinor(o.amountPaidMinor, o.amountPaid) / 100;
    const cost = effectiveMinor(o.totalCogsMinor, o.totalCogs) / 100;
    if (o.isComplimentary) {
      complimentaryValue += o.subtotal;
      prCost += cost;
      cogs += cost;
      continue;
    }
    if (o.paymentStatus === "UNPAID" || paid <= 0) continue;
    revenue += total;
    cogs += cost;
    paidOrderCount++;
    const method = o.paymentMethod || "CASH";
    if (o.payments.length > 0) {
      for (const payment of o.payments) {
        const paymentMethod = payment.method || method;
        paymentBreakdown[paymentMethod] = (paymentBreakdown[paymentMethod] ?? 0)
          + effectiveMinor(payment.amountMinor, payment.amount) / 100;
      }
    } else {
      // Legacy rows may have an amountPaid value but no Payment rows.
      paymentBreakdown[method] = (paymentBreakdown[method] ?? 0) + paid;
    }
    for (const s of o.sales) {
      if (s.isComplimentary) continue;
      validSales.push(s);
      if (s.product && s.product.isDrink === false) continue; // snacks/toppings are not paid drinks
      paidDrinkUnits += s.quantity;
    }
  }

  const allReceipts = orders.reduce((sum, o) => {
    const orderReceipts = o.payments.length > 0
      ? o.payments.reduce((orderSum, p) => orderSum + effectiveMinor(p.amountMinor, p.amount) / 100, 0)
      : effectiveMinor(o.amountPaidMinor, o.amountPaid) / 100;
    return sum + orderReceipts;
  }, 0);
  const netCollected = allReceipts - Array.from(refundsByOrder.values()).reduce((s, v) => s + v, 0);
  const moneyIn = txs.reduce((s, t) => s + effectiveMinor(t.moneyInMinor, t.moneyIn) / 100, 0);
  const moneyOut = txs.reduce((s, t) => s + effectiveMinor(t.moneyOutMinor, t.moneyOut) / 100, 0);

  return {
    revenue: Math.round(revenue * 100) / 100,
    complimentaryValue: Math.round(complimentaryValue * 100) / 100,
    refunds: Math.round(refundTxsInRange * 100) / 100, // cash movement by refund date
    netCollected: Math.round(netCollected * 100) / 100,
    cogs: Math.round(cogs * 100) / 100,
    grossProfit: Math.round((revenue - cogs) * 100) / 100,
    prCost: Math.round(prCost * 100) / 100,
    expenses: Math.round(expenses.reduce((s, e) => s + e.amount, 0) * 100) / 100,
    paidDrinkUnits,
    paidOrderCount,
    paymentBreakdown,
    cashMovement: { moneyIn: Math.round(moneyIn * 100) / 100, moneyOut: Math.round(moneyOut * 100) / 100, net: Math.round((moneyIn - moneyOut) * 100) / 100 },
    orders,
    sales: validSales,
    refundsByOrder,
  };
}
