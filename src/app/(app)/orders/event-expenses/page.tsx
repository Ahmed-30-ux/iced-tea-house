import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/business-settings";
import { PageHeader } from "@/components/page-header";
import { EventExpenseClient } from "./event-expenses-client";

export const dynamic = "force-dynamic";

export default async function EventExpensesPage() {
  const session = await getSession();
  if (!session?.businessId) redirect("/login");
  if (session.role !== "STAFF") redirect("/events");
  const [days, settings] = await Promise.all([
    prisma.eventDay.findMany({
      where: { closedAt: null, event: { businessId: session.businessId, isActive: true, startedAt: { not: null } } },
      include: { event: { select: { name: true } } },
      orderBy: [{ date: "asc" }, { dayNumber: "asc" }],
    }),
    getBusinessSettings(session.businessId),
  ]);
  if (!days.length) redirect("/orders/new");
  return (
    <div>
      <PageHeader title="Event expenses" description="Record an expense against an active event day." />
      <EventExpenseClient
        days={days.map((day) => ({
          id: day.id,
          eventName: day.event.name,
          name: day.name,
          date: day.date?.toISOString().slice(0, 10) ?? "",
        }))}
        categories={settings.expenseCategories}
        paymentMethods={settings.paymentMethods}
      />
    </div>
  );
}
