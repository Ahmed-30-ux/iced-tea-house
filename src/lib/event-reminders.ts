import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/business";

const PKT_DATE_KEY = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
const DAY_MS = 24 * 60 * 60 * 1000;

export type UpcomingEventInfo = {
  eventName: string;
  dayName: string;
  date: string;
  daysAway: number;
  active: boolean;
};

export async function getUpcomingEventInfo(businessId: string): Promise<UpcomingEventInfo | null> {
  const days = await prisma.eventDay.findMany({
    where: { date: { not: null }, event: { businessId } },
    include: { event: { select: { name: true, isActive: true, startedAt: true } } },
    orderBy: { date: "asc" },
  });
  const today = new Date(PKT_DATE_KEY(new Date()) + "T12:00:00+05:00");
  const candidates = days
    .map((day) => {
      const dateKey = PKT_DATE_KEY(day.date!);
      const diff = Math.round((new Date(dateKey + "T12:00:00+05:00").getTime() - today.getTime()) / DAY_MS);
      return {
        eventName: day.event.name,
        dayName: day.name,
        date: dateKey,
        daysAway: diff,
        active: day.event.isActive && Boolean(day.event.startedAt) && !day.closedAt,
      };
    })
    .filter((d) => d.daysAway >= 0 && d.daysAway <= 3)
    .sort((a, b) => Number(b.active) - Number(a.active) || a.daysAway - b.daysAway);
  return candidates[0] ?? null;
}

export async function syncEventReminders(businessId: string) {
  const days = await prisma.eventDay.findMany({
    where: { date: { not: null }, closedAt: null, event: { businessId } },
    include: { event: { select: { name: true } } },
    orderBy: { date: "asc" },
  });
  const today = new Date(PKT_DATE_KEY(new Date()) + "T12:00:00+05:00");
  const todayKey = PKT_DATE_KEY(today);
  for (const day of days) {
    const dateKey = PKT_DATE_KEY(day.date!);
    const diff = Math.round((new Date(dateKey + "T12:00:00+05:00").getTime() - today.getTime()) / DAY_MS);
    if (diff < 0 || diff > 3) continue;
    const title = diff === 0 ? "Event today" : `Event in ${diff} day${diff === 1 ? "" : "s"}`;
    const message = `${day.event.name} · ${day.name} ${diff === 0 ? "is today" : `starts on ${dateKey}`}.`;
    const existing = await prisma.notification.count({
      where: { businessId, title, message, createdAt: { gte: new Date(todayKey + "T00:00:00+05:00") } },
    });
    if (existing) continue;
    await notify(businessId, "event_reminder", title, message);
  }
}
