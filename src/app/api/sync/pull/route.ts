import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/business-settings";
import { extractCupName, normalizeCupName } from "@/lib/cup-names";
import { resolveEventDayForToday } from "@/lib/event-assignment";

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.businessId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const businessId = session.businessId;
    const isStaff = session.role === "STAFF";
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const ninetyDaysAgo = new Date(startOfToday.getTime() - 90 * 24 * 60 * 60 * 1000);

    const [products, categories, customers, staff, settings, eventAssignment, eventDays, drinksSoldToday, recentCupOrders, phoneOrders, recentOrders, lastOrder] = await Promise.all([
      prisma.product.findMany({
        where: { businessId, status: { not: "DISCONTINUED" } },
        orderBy: { name: "asc" },
      }),
      prisma.category.findMany({ where: { businessId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.customer.findMany({ where: { businessId }, select: { id: true, name: true, phone: true }, orderBy: { name: "asc" } }),
      prisma.user.findMany({ where: { businessId, active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
      getBusinessSettings(businessId),
      resolveEventDayForToday(businessId),
      prisma.eventDay.findMany({
        where: { closedAt: null, event: { businessId, isActive: true, startedAt: { not: null } } },
        include: { event: { select: { name: true } } },
        orderBy: [{ date: "asc" }, { dayNumber: "asc" }],
      }),
      prisma.orderItem.count({
        where: { order: { businessId, status: "COMPLETED", orderDate: { gte: startOfToday } } },
      }),
      prisma.order.findMany({
        where: { businessId, status: { not: "CANCELLED" }, notes: { contains: "Cup:" }, orderDate: { gte: ninetyDaysAgo } },
        select: { id: true, orderNumber: true, orderDate: true, notes: true },
        orderBy: { orderDate: "desc" },
      }),
      prisma.order.findMany({
        where: { businessId, status: { not: "CANCELLED" }, customerId: { not: null }, orderDate: { gte: ninetyDaysAgo } },
        select: { id: true, orderNumber: true, orderDate: true, customer: { select: { name: true, phone: true } } },
        orderBy: { orderDate: "desc" },
      }),
      prisma.order.findMany({
        where: { businessId },
        orderBy: { orderDate: "desc" },
        take: 200,
        select: {
          id: true,
          orderNumber: true,
          customer: { select: { name: true } },
          items: { select: { quantity: true, productName: true } },
          total: true,
          paymentStatus: true,
          status: true,
          orderDate: true,
          paymentMethod: true,
          orderType: true,
          isComplimentary: true,
          notes: true,
          customerId: true,
        },
      }),
      prisma.order.findFirst({ where: { businessId }, orderBy: { createdAt: "desc" }, select: { orderNumber: true } }),
    ]);

    const cupHistory: Record<string, { count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string }> = {};
    for (const o of recentCupOrders) {
      const cup = extractCupName(o.notes);
      if (!cup) continue;
      const key = normalizeCupName(cup);
      if (!key) continue;
      if (!cupHistory[key]) cupHistory[key] = { count: 0, lastDate: o.orderDate.toISOString(), lastOrderNumber: o.orderNumber, lastOrderId: o.id };
      cupHistory[key].count += 1;
    }

    const normalizePhone = (v: string) => String(v || "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
    const phoneHistory: Record<string, { name: string; count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string }> = {};
    for (const o of phoneOrders) {
      const phone = normalizePhone(o.customer?.phone || "");
      if (!phone) continue;
      if (!phoneHistory[phone]) phoneHistory[phone] = { name: o.customer?.name || "", count: 0, lastDate: o.orderDate.toISOString(), lastOrderNumber: o.orderNumber, lastOrderId: o.id };
      phoneHistory[phone].count += 1;
    }

    const repeatCupNames: Record<string, number> = {};
    const repeatCustomerIds: Record<string, number> = {};
    if (isStaff) {
      for (const o of recentOrders) {
        if (o.customerId) repeatCustomerIds[o.customerId] = (repeatCustomerIds[o.customerId] ?? 0) + 1;
        const cup = extractCupName(o.notes);
        const key = cup ? normalizeCupName(cup) : "";
        if (key) repeatCupNames[key] = (repeatCupNames[key] ?? 0) + 1;
      }
    }

    const categoryById = new Map(categories.map((c) => [c.id, c.name]));
    const hasSizes = (p: { name: string; categoryId: string | null }) => {
      const cat = (p.categoryId ? categoryById.get(p.categoryId) : "") ?? "";
      return !/add-?ons|snacks|toppings/i.test(cat);
    };

    const snapshot = {
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        sellingPrice: p.sellingPrice,
        largePrice: hasSizes(p) ? (p.largePrice ?? Math.round((p.sellingPrice * 1.35) / 10) * 10) : null,
        costPrice: isStaff ? 0 : p.costPrice,
        currentStock: p.currentStock,
        categoryId: p.categoryId,
        imageUrl: p.imageUrl,
        status: p.status,
      })),
      categories,
      customers,
      staff,
      settings: {
        discountOptions: settings.discountOptions,
        paymentMethods: settings.paymentMethods,
        expenseCategories: settings.expenseCategories,
        cardFeePercent: settings.cardFeePercent,
      },
      cupHistory,
      phoneHistory,
      recentOrders: recentOrders.map((o) => {
        const cup = isStaff ? extractCupName(o.notes) : null;
        const repeat = isStaff
          ? (o.customerId ? (repeatCustomerIds[o.customerId] ?? 0) > 1 : cup ? (repeatCupNames[normalizeCupName(cup)] ?? 0) > 1 : false)
          : false;
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          customer: o.customer?.name ?? "Walk-in",
          repeat,
          itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
          items: o.items.map((i) => `${i.quantity} × ${i.productName}`).join(", "),
          total: o.total,
          paymentStatus: o.paymentStatus,
          status: o.status,
          orderDate: o.orderDate.toISOString(),
          paymentMethod: o.paymentMethod,
          orderType: o.orderType,
          isComplimentary: o.isComplimentary,
        };
      }),
      drinksSoldToday,
      lastOrderNumber: lastOrder?.orderNumber ?? "",
      eventDays: eventDays.map((day) => ({
        id: day.id,
        eventName: day.event.name,
        name: day.name,
        date: day.date?.toISOString().slice(0, 10) ?? "",
      })),
      eventAssignment: {
        activeLabel: eventAssignment.dayId ? `${eventAssignment.eventName} · ${eventAssignment.dayName}` : null,
        closedLabel: eventAssignment.closedDay ? `${eventAssignment.closedDay.eventName} · ${eventAssignment.closedDay.dayName}` : null,
        dayId: eventAssignment.dayId,
      },
      pulledAt: new Date().toISOString(),
    };

    return NextResponse.json({ ok: true, data: snapshot });
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
