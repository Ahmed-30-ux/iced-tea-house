"use client";

import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import type { UpcomingEventInfo } from "@/lib/event-reminders";

function countdown(target: Date) {
  const diff = Math.max(0, target.getTime() - Date.now());
  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const seconds = Math.floor((diff % 60000) / 1000);
  return days > 0 ? `${days}d ${hours}h ${minutes}m` : `${hours}h ${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

export function UpcomingEventBanner({ info }: { info: UpcomingEventInfo }) {
  const [remaining, setRemaining] = useState("");
  useEffect(() => {
    const target = info.daysAway === 0
      ? new Date(`${info.date}T23:59:59+05:00`)
      : new Date(`${info.date}T09:00:00+05:00`);
    const tick = () => setRemaining(countdown(target));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [info.date, info.daysAway]);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#e6cfc0] bg-[#fff3e8] px-3 py-1.5 text-xs text-[#7a2f1e]">
      <CalendarClock className="h-3.5 w-3.5 shrink-0" />
      <span className="font-semibold">{info.daysAway === 0 ? "Event today" : `Upcoming in ${info.daysAway} day${info.daysAway === 1 ? "" : "s"}`}: {info.eventName} · {info.dayName}</span>
      <span className="ml-auto tabular-nums font-medium">{info.daysAway === 0 ? "Ends in" : "Starts in"} {remaining || "—"}</span>
    </div>
  );
}
