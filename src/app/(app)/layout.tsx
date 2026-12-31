import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/layout/app-shell";
import { getArchivedSections } from "@/lib/archive-settings";
import { getUpcomingEventInfo } from "@/lib/event-reminders";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");

  let businessName = "Iced Tea House";
  let settings: string | null = null;
  let hasActiveEvent = false;
  let upcomingEvent = null;
  if (session.businessId) {
    const business = await prisma.business.findUnique({ where: { id: session.businessId } });
    if (business) {
      businessName = business.name;
      settings = business.settings;
      if (session.role === "STAFF") {
        const [activeCount, nextEvent] = await Promise.all([
          prisma.event.count({
            where: { businessId: session.businessId, isActive: true, startedAt: { not: null }, days: { some: { closedAt: null } } },
          }),
          getUpcomingEventInfo(session.businessId),
        ]);
        hasActiveEvent = activeCount > 0;
        upcomingEvent = nextEvent;
      }
    }
  }

  return <AppShell session={session} businessName={businessName} hasActiveEvent={hasActiveEvent} upcomingEvent={upcomingEvent} archivedSections={getArchivedSections(settings)}>{children}</AppShell>;
}
