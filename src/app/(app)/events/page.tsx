import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/business-settings";
import { PageHeader } from "@/components/page-header";
import { EventsClient } from "./events-client";
import { getSharedReport } from "@/lib/reporting-core";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events - Iced Tea House" };

export default async function EventsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "STAFF") redirect("/orders/new");
  if (!session.businessId) return null;

  const [events, settings] = await Promise.all([
    prisma.event.findMany({
    where: { businessId: session.businessId },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: {
      days: {
        orderBy: [{ date: "asc" }, { dayNumber: "asc" }],
        include: {
          orders: { select: { id: true, status: true, paymentStatus: true, isComplimentary: true } },
          expenses: { orderBy: { date: "desc" }, select: { id: true, category: true, description: true, amount: true, date: true } },
        },
      },
    },
    }),
    getBusinessSettings(session.businessId),
  ]);

  const orderedEvents = [...events].sort((a, b) => {
    const rank = (e: typeof a) => (e.closedAt ? 2 : e.isActive && e.startedAt ? 0 : 1);
    return rank(a) - rank(b) || b.createdAt.getTime() - a.createdAt.getTime();
  });
  const eventDays = orderedEvents.flatMap((event) => event.days).filter((day) => day.date);
  const shared = eventDays.length
    ? await getSharedReport(
      session.businessId,
      {
        from: new Date(Math.min(...eventDays.map((day) => day.date!.getTime()))),
        to: new Date(Math.max(...eventDays.map((day) => day.date!.getTime())) + 24 * 60 * 60 * 1000 - 1),
      },
    )
    : null;

  return (
    <div>
      <PageHeader title="Events" description="Event days, sales, expenses, and profit" />
      <EventsClient
        canConfigure={session.role === "OWNER"}
        categories={settings.expenseCategories}
        paymentMethods={settings.paymentMethods}
        events={orderedEvents.map((event) => ({
          id: event.id,
          name: event.name,
          isActive: Boolean(event.isActive && event.startedAt),
          closedAt: event.closedAt?.toISOString() ?? null,
          days: event.days.map((day) => {
            const paidOrders = day.orders.filter((order) => order.status === "COMPLETED" && order.paymentStatus !== "UNPAID" && !order.isComplimentary);
            const dayOrderIds = new Set(paidOrders.map((order) => order.id));
            const authoritativeOrders = shared?.orders.filter((order) => dayOrderIds.has(order.id)) ?? [];
            const sales = authoritativeOrders.reduce((sum, order) => sum + order.total, 0);
            const grossProfit = authoritativeOrders.reduce((sum, order) => sum + order.grossProfit, 0);
            const expenses = day.expenses.reduce((sum, expense) => sum + expense.amount, 0);
            return {
              id: day.id,
              closedAt: day.closedAt?.toISOString() ?? null,
              dayNumber: day.dayNumber,
              name: day.name,
              date: day.date?.toISOString().slice(0, 10) ?? "",
              orderCount: authoritativeOrders.length,
              sales,
              expenses,
              grossProfit,
              netProfit: grossProfit - expenses,
              expensesList: day.expenses.map((expense) => ({
                id: expense.id,
                category: expense.category.replace(/^Event · /, ""),
                description: expense.description,
                amount: expense.amount,
                date: expense.date.toISOString(),
              })),
            };
          }),
        }))}
      />
    </div>
  );
}
