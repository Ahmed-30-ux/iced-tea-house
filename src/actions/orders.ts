"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth, roleAtLeast } from "@/lib/auth";
import { completeOrder, cancelOrder, updateOrderStatus, addPayment } from "@/lib/business";
import { postSale } from "@/lib/sale";
import { createOrderSchema } from "@/lib/validations";
import { resolveEventDayForToday } from "@/lib/event-assignment";
import { ok, fail, handleActionError, type ActionResult } from "@/lib/actions";
import { randomUUID } from "node:crypto";

function num(v: unknown) {
  return parseFloat(String(v ?? "0"));
}

export async function createOrderAction(_prevState: unknown, formData: FormData): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    if (!session.businessId) return fail("No business");
    const itemsRaw = formData.getAll("itemName");
    const qtyRaw = formData.getAll("itemQty");
    const priceRaw = formData.getAll("itemPrice");
    const pidRaw = formData.getAll("itemProductId");
    const instrRaw = formData.getAll("itemInstructions");
    const sizeRaw = formData.getAll("itemSize");
    const compRaw = formData.getAll("itemComplimentary");

    const items = itemsRaw.map((name, i) => ({
      productId: String(pidRaw[i] ?? "") || null,
      productName: String(name),
      size: String(sizeRaw[i] ?? "REGULAR") || "REGULAR",
      quantity: num(qtyRaw[i]),
      unitPrice: num(priceRaw[i]),
      instructions: String(instrRaw[i] ?? "") || null,
      isComplimentary: String(compRaw[i] ?? "") === "true",
    }));

    const input = {
      items,
      discount: num(formData.get("discount")),
      paymentMethod: String(formData.get("paymentMethod") ?? "") || null,
      paymentStatus: String(formData.get("paymentStatus") ?? "") || null,
      amountPaid: num(formData.get("amountPaid")),
      notes: String(formData.get("notes") ?? "") || null,
      orderType: String(formData.get("orderType") ?? "") || null,
      isComplimentary: formData.get("isComplimentary") === "true",
      source: String(formData.get("source") ?? "") || null,
    };

    const parsed = createOrderSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid order");
    const discountPercent = num(formData.get("discountPercent"));
    const discountReason = String(formData.get("discountReason") ?? "").trim();
    if (discountPercent < 0 || discountPercent >= 100) return fail("Discount percentage must be between 0 and 99");

    const assignment = await resolveEventDayForToday(session.businessId);
    const cupName = String(formData.get("customerName") ?? "").trim() || null;
    const result = await postSale({
      operationId: String(formData.get("operationId") ?? "").trim() || randomUUID(),
      actor: session,
      items: parsed.data.items,
      discount: num(parsed.data.discount),
      discountPercent,
      discountReason,
      paymentMethod: parsed.data.paymentMethod,
      paymentStatus: parsed.data.paymentStatus,
      amountPaid: num(parsed.data.amountPaid),
      receiptConfirmed: formData.get("receiptConfirmed") === "true",
      cupName,
      notes: parsed.data.notes,
      orderType: parsed.data.orderType,
      isComplimentary: parsed.data.isComplimentary,
      source: parsed.data.source,
      eventDayId: assignment.dayId,
      approvalId: String(formData.get("approvalId") ?? "").trim() || null,
    });
    return ok({ ...result, id: result.orderId });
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
  method: string,
  operationId: string
): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    await addPayment({ session, orderId, amount, method, operationId });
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
