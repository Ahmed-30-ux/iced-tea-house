"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Wifi, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { UserMenu } from "@/components/layout/user-menu";
import type { SessionUser } from "@/lib/auth";
import type { UpcomingEventInfo } from "@/lib/event-reminders";
import { UpcomingEventBanner } from "@/components/layout/upcoming-event-banner";

export function CounterHeader({ session, hasActiveEvent, upcomingEvent }: { session: SessionUser; hasActiveEvent: boolean; upcomingEvent: UpcomingEventInfo | null }) {
  const pathname = usePathname();
  const [online, setOnline] = useState(true);
  const tabs = [
    { label: "New Order", href: "/orders/new" },
    { label: "Recent Orders", href: "/orders" },
    { label: "Menu", href: "/products" },
    ...(hasActiveEvent ? [{ label: "Event Expenses", href: "/orders/event-expenses" }] : []),
  ];

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  return (
    <div className="sticky top-0 z-20">
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#e6cfc0] bg-[#faf5ed]/95 px-4 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-3">
        <Link href="/orders/new" className="flex h-9 shrink-0 items-center gap-2" aria-label="iced. Tea House">
          <span className="text-[31px] font-bold leading-none tracking-[-0.055em] text-[#ba5535]">iced.</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#70584c]">TEA HOUSE</span>
        </Link>
        <span className="hidden h-6 w-px bg-[#e6cfc0] sm:block" />
        <nav className="flex items-center gap-1 sm:pl-3">
          {tabs.map((tab) => {
            const active = tab.href === "/orders"
              ? (pathname === "/orders" || (pathname.startsWith("/orders/") && !pathname.startsWith("/orders/new")))
              : pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "flex h-10 items-center rounded-[8px] px-3 text-sm font-medium transition-colors",
                  active ? "bg-[#f0c2aa] text-[#31211a]" : "text-[#70584c] hover:bg-[#fbe7d8] hover:text-[#31211a]"
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden items-center gap-1.5 text-sm font-semibold text-[#31211a] md:inline-flex">
          <CalendarDays className="h-[18px] w-[18px] text-[#70584c]" /> Regular sales
        </span>
        <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium", online ? "border-[#b9d8b4] bg-[#e5f3df] text-[#205d3a]" : "border-[#f0c2aa] bg-[#fde8e3] text-[#992f27]")}>
          {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{online ? "Online" : "Offline"}</span>
        </span>
        <UserMenu session={session} showLock />
      </div>
    </header>
    {upcomingEvent && <div className="border-b border-[#e6cfc0] bg-[#faf5ed]/95 px-4 py-1.5"><UpcomingEventBanner info={upcomingEvent} /></div>}
    </div>
  );
}
