"use client";
import { useEffect } from "react";

const STAFF_PAGES = ["/orders/new", "/orders", "/products", "/orders/event-expenses"];

export function SyncBoot() {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const m = await import("@/lib/offline/sync");
        m.startAutoSync();
      } catch {}

      if (!navigator.onLine) return;
      try {
        const res = await fetch("/api/sync/pull", { cache: "no-store" });
        const j = await res.json();
        if (j?.ok && j.data) {
          const store = await import("@/lib/offline/store");
          await store.cacheStaffSnapshot(j.data);
        }
      } catch {}

      // Warm the service-worker page cache so all staff tabs open offline.
      for (const path of STAFF_PAGES) {
        if (cancelled) break;
        try { await fetch(path, { cache: "no-store" }); } catch { break; }
      }
    })();
    return () => { cancelled = true; };
  }, []);
  return null;
}
