import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { extractCupName, normalizeCupName } from "@/lib/cup-names";
import { getBusinessSettings } from "@/lib/business-settings";
import { NewOrderClient } from "./new-order-client";

export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  const session = await getSession();
  if (!session?.businessId) redirect("/login");

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const ninetyDaysAgo = new Date(startOfToday.getTime() - 90 * 24 * 60 * 60 * 1000);

  const [products, categories, drinksSoldToday, recentCupOrders, eventDays, settings] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: session.businessId, status: { not: "DISCONTINUED" } },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({ where: { businessId: session.businessId }, orderBy: { name: "asc" } }),
    prisma.orderItem.count({
      where: { order: { businessId: session.businessId, status: "COMPLETED", orderDate: { gte: startOfToday } } },
    }),
    prisma.order.findMany({
      where: {
        businessId: session.businessId,
        status: { not: "CANCELLED" },
        notes: { contains: "Cup:" },
        orderDate: { gte: ninetyDaysAgo },
      },
      select: { id: true, orderNumber: true, orderDate: true, notes: true },
      orderBy: { orderDate: "desc" },
    }),
    prisma.eventDay.findMany({
      where: { closedAt: null, event: { businessId: session.businessId, isActive: true } },
      include: { event: { select: { name: true } } },
      orderBy: [{ event: { createdAt: "desc" } }, { dayNumber: "asc" }],
    }),
    getBusinessSettings(session.businessId),
  ]);

  const cupHistory: Record<string, { count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string }> = {};
  for (const o of recentCupOrders) {
    const cup = extractCupName(o.notes);
    if (!cup) continue;
    const key = normalizeCupName(cup);
    if (!key) continue;
    if (!cupHistory[key]) {
      cupHistory[key] = {
        count: 0,
        lastDate: o.orderDate.toISOString(),
        lastOrderNumber: o.orderNumber,
        lastOrderId: o.id,
      };
    }
    cupHistory[key].count += 1;
  }

  const categoryById = new Map(categories.map((c) => [c.id, c.name]));
  const hasSizes = (p: { name: string; categoryId: string | null }) => {
    const cat = (p.categoryId ? categoryById.get(p.categoryId) : "") ?? "";
    return !/add-?ons|snacks|toppings/i.test(cat);
  };

  const phones = await prisma.customer.findMany({ where: { businessId: session.businessId, phone: { not: null } }, select: { phone: true, name: true } });
  const phoneHistory: Record<string, { name: string; count: number; lastDate: string; lastOrderNumber: string; lastOrderId: string }> = {};
  const phoneOrders = await prisma.order.findMany({ where: { businessId: session.businessId, status: { not: "CANCELLED" }, customerId: { not: null }, orderDate: { gte: ninetyDaysAgo } }, select: { id: true, orderNumber: true, orderDate: true, customer: { select: { name: true, phone: true } } }, orderBy: { orderDate: "desc" } });
  for (const o of phoneOrders) {
    const phone = (o.customer?.phone || "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
    if (!phone) continue;
    if (!phoneHistory[phone]) phoneHistory[phone] = { name: o.customer?.name || "", count: 0, lastDate: o.orderDate.toISOString(), lastOrderNumber: o.orderNumber, lastOrderId: o.id };
    phoneHistory[phone].count += 1;
  }
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
  const defaultEventDayId = eventDays.find((day) => day.date?.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }) === todayKey)?.id ?? "";

  return (
    <NewOrderClient
      cupHistory={cupHistory}
      phoneHistory={phoneHistory}
      products={products.map((p) => ({
        id: p.id,
        name: p.name,
        sellingPrice: p.sellingPrice,
        largePrice: hasSizes(p) ? (p.largePrice ?? Math.round((p.sellingPrice * 1.35) / 10) * 10) : null,
        costPrice: session.role === "STAFF" ? 0 : p.costPrice,
        currentStock: p.currentStock,
        categoryId: p.categoryId,
        imageUrl: p.imageUrl,
        soldOut: p.status !== "ACTIVE",
      }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      canAuthorize={session.role !== "STAFF"}
      drinksSoldToday={drinksSoldToday}
      staffName={session.name}
      eventDays={eventDays.map((day) => ({
        id: day.id,
        name: day.name,
        eventName: day.event.name,
        date: day.date?.toISOString() ?? null,
      }))}
      defaultEventDayId={defaultEventDayId}
      discountOptions={settings.discountOptions}
      paymentMethods={settings.paymentMethods}
    />
  );
}
