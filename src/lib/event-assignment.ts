import { prisma } from "@/lib/prisma";

export const PKT_DATE_KEY = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

export type AssignableEventDay = {
  id: string;
  name: string;
  date: Date | null;
  closedAt: Date | null;
  event: { name: string; startedAt: Date | null };
};

export type EventDayAssignment = {
  dayId: string | null;
  eventName: string | null;
  dayName: string | null;
  dateKey: string;
  closedDay: { eventName: string; dayName: string } | null;
};

export function previousDateKey(dateKey: string) {
  const day = new Date(`${dateKey}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/**
 * Picks the event day for an order placed at `now`:
 * - Today's open configured day, unless yesterday's day is still open (midnight orders
 *   belong to the previous day number until the owner closes it).
 * - Closed days and unconfigured dates never receive new orders.
 * - Only started events are passed in by the caller.
 */
export function pickEventDay(days: AssignableEventDay[], now = new Date()): EventDayAssignment {
  const dateKey = PKT_DATE_KEY(now);
  const matching = (key: string) => days
    .filter((day) => day.date && PKT_DATE_KEY(day.date) === key)
    .sort((a, b) => (b.event.startedAt?.getTime() ?? 0) - (a.event.startedAt?.getTime() ?? 0));
  const openDay = matching(previousDateKey(dateKey)).find((day) => !day.closedAt)
    ?? matching(dateKey).find((day) => !day.closedAt);

  if (openDay) {
    return { dayId: openDay.id, eventName: openDay.event.name, dayName: openDay.name, dateKey, closedDay: null };
  }
  const closedDay = matching(dateKey).find((day) => day.closedAt);
  return {
    dayId: null,
    eventName: null,
    dayName: null,
    dateKey,
    closedDay: closedDay ? { eventName: closedDay.event.name, dayName: closedDay.name } : null,
  };
}

/**
 * Orders are assigned automatically to the configured event day for today's PKT date,
 * but only when an owner has started the event and that day is still open.
 */
export async function resolveEventDayForToday(businessId: string): Promise<EventDayAssignment> {
  const days = await prisma.eventDay.findMany({
    where: { date: { not: null }, event: { businessId, isActive: true, startedAt: { not: null } } },
    include: { event: { select: { name: true, startedAt: true } } },
    orderBy: [{ event: { startedAt: "desc" } }, { dayNumber: "asc" }],
  });
  return pickEventDay(days);
}
