"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { CounterHeader } from "@/components/layout/counter-header";
import { OfflineBanner } from "@/components/offline/offline-banner";
import { SwRegister } from "@/components/offline/sw-register";
import { SyncBoot } from "@/components/offline/sync-boot";
import { OfflineLinks } from "@/components/offline/offline-links";
import type { SessionUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import type { UpcomingEventInfo } from "@/lib/event-reminders";
import type { ArchivedSections } from "@/lib/archive-settings";

export function AppShell({ children, session, hasActiveEvent, upcomingEvent, archivedSections }: { children: React.ReactNode; session: SessionUser; businessName: string; hasActiveEvent: boolean; upcomingEvent: UpcomingEventInfo | null; archivedSections: ArchivedSections }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const isStaff = session.role === "STAFF";

  useEffect(() => {
    const toggle = () => setSidebarOpen((o) => !o);
    document.addEventListener("ith:toggle-sidebar", toggle);
    return () => document.removeEventListener("ith:toggle-sidebar", toggle);
  }, []);

  const isPos = pathname === "/orders/new";

  return (
    <div className="min-h-screen bg-[#faf5ed]">
      {isStaff ? (
        <div className="flex min-h-screen flex-col">
          <CounterHeader session={session} hasActiveEvent={hasActiveEvent} upcomingEvent={upcomingEvent} />
          <main className={cn("flex-1", isPos ? "pb-6" : "pb-10")}>
            <div className="mx-auto max-w-[1680px] px-4 py-4">
              <SwRegister />
              <SyncBoot />
              <OfflineLinks />
              <OfflineBanner />
              {children}
            </div>
          </main>
        </div>
      ) : (
        <>
          <Sidebar
            session={session}
            archivedSections={archivedSections}
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />
          <div className="flex min-h-screen flex-col lg:pl-[196px]">
            <Topbar session={session} />
            <main className={cn("flex-1", isPos ? "pb-6" : "pb-10")}>
              <div className={cn("px-4 py-4 lg:px-5", isPos ? "max-w-[1600px]" : "max-w-[1440px]")}>
                <SwRegister />
                <SyncBoot />
                <OfflineBanner />
                {children}
              </div>
            </main>
          </div>
        </>
      )}
    </div>
  );
}
