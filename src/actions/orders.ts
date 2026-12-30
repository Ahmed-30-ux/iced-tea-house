"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth, roleAtLeast } from "@/lib/auth";
import { createOrder, completeOrder, cancelOrder, updateOrderStatus, addPayment } from "@/lib/business";
import { createOrderSchema, parseForm } from "@/lib/validations";
import { ok, fail, handleActionError, type ActionResult } from "@/lib/actions";

function num(v: any) {
  return parseFloat(v ?? "0");
}

function normalizePhone(v: string) {
  return v.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
}

async function resolveCustomerId(businessId: string, input: { customerId?: string | null; customerName?: string | null; customerPhone?: string | null }) {
  const explicit = String(input.customerId || "").trim();
  if (explicit) {
    const existing = await prisma.customer.findFirst({ where: { id: explicit, businessId }, select: { id: true } });
    return existing?.id ?? null;
  }
  const phone = normalizePhone(String(input.customerPhone || ""));
  const name = String(input.customerName || "").trim();
  if (!phone) return null;
  const customers = await prisma.customer.findMany({ where: { businessId, phone: { not: null } }, select: { id: true, name: true, phone: true } });
  const found = customers.find((c) => normalizePhone(c.phone || "") === phone);
  if (found) {
    if (name && (!found.name || found.name.toLowerCase() === "walk-in")) {
      await prisma.customer.update({ where: { id: found.id }, data: { name } }).catch(() => null);
    }
    return found.id;
  }
  const created = await prisma.customer.create({
    data: { businessId, name: name || `Customer ${phone}`, phone },
    select: { id: true },
  });
  return created.id;
}

export async function createOrderAction(prevState: any, formData: FormData): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    if (!session.businessId) return fail("No business");
    const itemsRaw = formData.getAll("itemName");
    const qtyRaw = formData.getAll("itemQty");
    const priceRaw = formData.getAll("itemPrice");
    const pidRaw = formData.getAll("itemProductId");
    const instrRaw = formData.getAll("itemInstructions");

    const items = itemsRaw.map((name, i) => ({
      productId: String(pidRaw[i] ?? "") || null,
      productName: String(name),
      quantity: num(qtyRaw[i]),
      unitPrice: num(priceRaw[i]),
      costPrice: num(formData.getAll("itemCost")[i] ?? 0),
      instructions: String(instrRaw[i] ?? "") || null,
    }));

    const input = {
      customerId: String(formData.get("customerId") ?? "") || null,
      customerName: String(formData.get("customerName") ?? "") || null,
      customerPhone: String(formData.get("customerPhone") ?? "") || null,
      items,
      discount: num(formData.get("discount")),
      paymentMethod: String(formData.get("paymentMethod") ?? "") || null,
      paymentStatus: String(formData.get("paymentStatus") ?? "") || null,
      amountPaid: num(formData.get("amountPaid")),
      status: String(formData.get("status") ?? "") || null,
      notes: String(formData.get("notes") ?? "") || null,
      orderType: String(formData.get("orderType") ?? "") || null,
      isComplimentary: formData.get("isComplimentary") === "true",
      source: String(formData.get("source") ?? "") || null,
      eventDayId: String(formData.get("eventDayId") ?? "") || null,
    };

    const parsed = createOrderSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid order");
    const discountPercent = num(formData.get("discountPercent"));
    const discountReason = String(formData.get("discountReason") ?? "").trim();
    if (discountPercent < 0 || discountPercent >= 100) return fail("Discount percentage must be between 0 and 99");
    const subtotal = parsed.data.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const actualPercent = subtotal > 0 ? (num(parsed.data.discount) / subtotal) * 100 : 0;
    if ((discountPercent > 20 || actualPercent > 20.01) && !discountReason) {
      return fail("A reason is required for discounts above 20%");
    }

    const customerId = await resolveCustomerId(session.businessId, parsed.data);
    const eventDayId = String(formData.get("eventDayId") ?? "") || null;
    if (eventDayId) {
      const eventDay = await prisma.eventDay.findFirst({
        where: { id: eventDayId, closedAt: null, event: { businessId: session.businessId, isActive: true } },
        select: { id: true },
      });
      if (!eventDay) return fail("Selected event day is no longer available");
    }
    const order = await createOrder({ session, ...parsed.data, customerId, eventDayId, status: "COMPLETED" });
    return ok(order);
  } catch (e) {
    return handleActionError(e);
  }
}

export async function completeOrderAction(orderId: string): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    await completeOrder({ session, orderId });
    return ok({ orderId });
  } catch (e) {
    return handleActionError(e);
  }
}

export async function cancelOrderAction(orderId: string): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    await cancelOrder({ session, orderId });
    return ok({ orderId });
  } catch (e) {
    return handleActionError(e);
  }
}

export async function setOrderStatusAction(orderId: string, status: string): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    await updateOrderStatus({ session, orderId, status });
    return ok({ orderId, status });
  } catch (e) {
    return handleActionError(e);
  }
}

export async function addPaymentAction(
  orderId: string,
  amount: number,
  method: string
): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    await addPayment({ session, orderId, amount, method });
    return ok({ orderId });
  } catch (e) {
    return handleActionError(e);
  }
}

export async function deleteOrderAction(orderId: string): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    const businessId = session.businessId;
    if (!businessId) return fail("No business");
    if (!roleAtLeast(session.role, "OWNER")) return fail("Only owners can delete orders");
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.businessId !== businessId) return fail("Order not found");
    if (order.status === "COMPLETED") return fail("Cannot delete a completed order. Cancel it instead.");
    await prisma.order.delete({ where: { id: orderId } });
    return ok({ orderId });
  } catch (e) {
    return handleActionError(e);
  }
}
