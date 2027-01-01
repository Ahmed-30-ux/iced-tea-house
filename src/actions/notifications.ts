"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { getBusinessSettings } from "@/lib/business-settings";
import { ok, handleActionError, type ActionResult } from "@/lib/actions";

type NotificationItem = { id: string; type: string; title: string; message: string; read: boolean; createdAt: Date };

export async function getNotifications(): Promise<ActionResult<NotificationItem[]>> {
  try {
    const session = await requireAuth();
    const notifications = await prisma.notification.findMany({
      where: { businessId: session.businessId! },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return ok(notifications);
  } catch (e) {
    return handleActionError<NotificationItem[]>(e);
  }
}

export async function getCustomNotifications() {
  try {
    const session = await requireAuth();
    if (!session.businessId) return ok([] as string[]);
    const settings = await getBusinessSettings(session.businessId);
    return ok(settings.customNotifications);
  } catch (e) {
    return handleActionError(e);
  }
}

export async function markNotificationRead(id: string) {
  await prisma.notification.update({ where: { id }, data: { read: true } });
  return ok({ success: true });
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
