"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Package, ShoppingCart, Wallet, AlertTriangle, CalendarClock, Trophy, Megaphone } from "lucide-react";
import { getCustomNotifications, getNotifications, markAllNotificationsRead, markNotificationRead } from "@/actions/notifications";
import { relativeTime } from "@/lib/utils";
import { cn } from "@/lib/utils";

type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
};

const icons: Record<string, React.ReactNode> = {
  low_stock: <Package className="h-3.5 w-3.5 text-[#a83f21]" />,
  out_of_stock: <AlertTriangle className="h-3.5 w-3.5 text-[#992f27]" />,
  unpaid_order: <ShoppingCart className="h-3.5 w-3.5 text-[#992f27]" />,
  large_expense: <Wallet className="h-3.5 w-3.5 text-[#a83f21]" />,
  event_reminder: <CalendarClock className="h-3.5 w-3.5 text-[#a83f21]" />,
  event_alert: <CalendarClock className="h-3.5 w-3.5 text-[#a83f21]" />,
  achievement: <Trophy className="h-3.5 w-3.5 text-[#205d3a]" />,
};

export function NotificationsButton() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [custom, setCustom] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [res, notices] = await Promise.all([getNotifications(), getCustomNotifications()]);
    if (res.ok) setItems(res.data.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })));
    if (notices.ok) setCustom(notices.data as string[]);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const unread = items.filter((n) => !n.read).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#e6cfc0] bg-white text-[#806a5f] transition-colors hover:bg-[#fbf5ee] hover:text-[#5a4339]",
          open && "bg-[#fbf5ee]"
        )}
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#992f27] px-1 text-[9px] font-bold text-white">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-[#e6cfc0] bg-white shadow-xl animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-[#f7ede3] px-4 py-3">
              <p className="text-sm font-semibold text-[#31211a]">Notifications</p>
              {unread > 0 && (
                <button
                  onClick={async () => {
                    await markAllNotificationsRead();
                    load();
                  }}
                  className="flex items-center gap-1 text-xs text-[#806a5f] hover:text-[#5a4339]"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {custom.map((notice) => (
                <div key={notice} className="flex gap-3 border-b border-[#fbf5ee] bg-[#e5f3df]/40 px-4 py-3">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#e5f3df]"><Megaphone className="h-3.5 w-3.5 text-[#205d3a]" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#3d2b23]">Notice</p>
                    <p className="mt-0.5 text-xs text-[#806a5f]">{notice}</p>
                  </div>
                </div>
              ))}
              {items.length === 0 && custom.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-[#a3897b]">No notifications yet</p>
              )}
              {items.map((n) => (
                <button
                  key={n.id}
                  onClick={async () => {
                    await markNotificationRead(n.id);
                    load();
                  }}
                  className={cn(
                    "flex w-full gap-3 border-b border-[#fbf5ee] px-4 py-3 text-left transition-colors hover:bg-[#fbf5ee]",
                    !n.read && "bg-[#fbe7d8]/40"
                  )}
                >
                  <div
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                      n.read ? "bg-[#f7ede3]" : "bg-[#f0c2aa]"
                    )}
                  >
                    {icons[n.type] ?? <span className="h-3.5 w-3.5 rounded-full bg-[#dcc3b2]" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#3d2b23]">{n.title}</p>
                    <p className="mt-0.5 text-xs text-[#806a5f]">{n.message}</p>
                    <p className="mt-1 text-[10px] text-[#a3897b]">{relativeTime(n.createdAt)}</p>
                  </div>
                  {!n.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#a83f21]" />}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
