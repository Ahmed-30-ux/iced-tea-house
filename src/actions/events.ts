"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createExpense } from "@/lib/business";

export async function createEventAction(input: {
  name: string;
  days: { name: string; date: string }[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (session.role !== "OWNER") return { ok: false, error: "Only an admin can configure events" };
    if (!session.businessId) return { ok: false, error: "No business" };
    const name = input.name.trim();
    if (!name || name.length > 120) return { ok: false, error: "Enter an event name (up to 120 characters)" };
    if (!input.days.length || input.days.length > 20) return { ok: false, error: "An event needs between 1 and 20 days" };
    if (input.days.some((day) => !day.name.trim() || day.name.trim().length > 80)) {
      return { ok: false, error: "Each event day needs a name (up to 80 characters)" };
    }

    await prisma.event.create({
      data: {
        businessId: session.businessId,
        name,
        isActive: false,
        days: {
          create: input.days.map((day, index) => ({
            dayNumber: index + 1,
            name: day.name.trim(),
            date: day.date ? new Date(`${day.date}T12:00:00`) : null,
          })),
        },
      },
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not create event" };
  }
}

export async function updateEventDayAction(input: {
  dayId: string;
  name: string;
  date: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (session.role !== "OWNER") return { ok: false, error: "Only an admin can configure event days" };
    if (!session.businessId) return { ok: false, error: "No business" };
    const day = await prisma.eventDay.findFirst({
      where: { id: input.dayId, event: { businessId: session.businessId } },
      select: { id: true },
    });
    if (!day) return { ok: false, error: "Event day not found" };
    const name = input.name.trim();
    if (!name || name.length > 80) return { ok: false, error: "Enter a valid day name" };
    await prisma.eventDay.update({
      where: { id: input.dayId },
      data: { name, date: input.date ? new Date(`${input.date}T12:00:00`) : null },
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not update event day" };
  }
}

export async function setEventActiveAction(eventId: string, isActive: boolean): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (session.role !== "OWNER") return { ok: false, error: "Only an admin can start or close events" };
    if (!session.businessId) return { ok: false, error: "No business" };
    const event = await prisma.event.findFirst({
      where: { id: eventId, businessId: session.businessId },
      select: { id: true, isActive: true, startedAt: true, closedAt: true },
    });
    if (!event) return { ok: false, error: "Event not found" };
    if (isActive) {
      if (event.closedAt) return { ok: false, error: "Completed events cannot be started again" };
      if (event.isActive && event.startedAt) return { ok: false, error: "Event is already active" };
      await prisma.event.update({ where: { id: event.id }, data: { isActive: true, startedAt: new Date(), closedAt: null } });
    } else {
      if (!event.isActive) return { ok: false, error: "Event is not active" };
      await prisma.event.update({ where: { id: event.id }, data: { isActive: false, closedAt: new Date() } });
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not update event" };
  }
}

export async function closeEventDayAction(dayId: string, closed: boolean): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (session.role !== "OWNER") return { ok: false, error: "Only an admin can close an event day" };
    if (!session.businessId) return { ok: false, error: "No business" };
    const day = await prisma.eventDay.findFirst({
      where: { id: dayId, event: { businessId: session.businessId } },
      select: { id: true },
    });
    if (!day) return { ok: false, error: "Event day not found" };
    await prisma.eventDay.update({ where: { id: dayId }, data: { closedAt: closed ? new Date() : null } });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not update event day" };
  }
}

export async function createEventExpenseAction(input: {
  eventDayId: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (!session.businessId) return { ok: false, error: "No business" };
    const day = await prisma.eventDay.findFirst({
      where: { id: input.eventDayId, closedAt: null, event: { businessId: session.businessId, isActive: true, startedAt: { not: null } } },
      select: { id: true },
    });
    if (!day) return { ok: false, error: "Active event day not found" };
    const category = input.category.trim();
    const description = input.description.trim();
    const amount = Number(input.amount);
    if (!category || !description || !Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "Enter a category, description, and expense amount greater than zero" };
    }
    await createExpense({
      session,
      category: `Event · ${category}`,
      description,
      amount,
      paymentMethod: input.paymentMethod,
      eventDayId: day.id,
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not record event expense" };
  }
}
