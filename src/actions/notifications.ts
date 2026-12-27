"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { notify } from "@/lib/business";
import { ok, fail, handleActionError } from "@/lib/actions";

export async function getNotifications() {
  try {
    const session = await requireAuth();
    const notifications = await prisma.notification.findMany({
      where: { businessId: session.businessId! },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return ok(notifications);
  } catch (e) {
    return handleActionError(e);
  }
}

export async function markNotificationRead(id: string) {
  await prisma.notification.update({ where: { id }, data: { read: true } });
  return ok({ success: true });
}

export async function requestDiscountApprovalAction(input: {
  percent: number;
  reason: string;
  customerName?: string;
  itemsSummary?: string;
}) {
  try {
    const session = await requireAuth();
    const pct = Number(input.percent);
    if (!Number.isFinite(pct) || pct <= 20 || pct >= 100) return fail("Invalid discount percentage");
    const reason = (input.reason || "").trim().slice(0, 500);
    if (!reason) return fail("A reason is required");
    const details = [
      input.customerName ? `Customer: ${input.customerName}` : "",
      input.itemsSummary ? `Items: ${input.itemsSummary}` : "",
      `Reason: ${reason}`,
    ].filter(Boolean).join(" · ");
    await notify(
      session.businessId!,
      "discount_approval",
      `Discount approval needed (${pct}%)`,
      `Requested by ${session.name}: ${details}`
    );
    return ok({ success: true });
  } catch (e) {
    return handleActionError(e);
  }
}

export async function markAllNotificationsRead() {
  try {
    const session = await requireAuth();
    await prisma.notification.updateMany({
      where: { businessId: session.businessId!, read: false },
      data: { read: true },
    });
    return ok({ success: true });
  } catch (e) {
    return handleActionError(e);
  }
}