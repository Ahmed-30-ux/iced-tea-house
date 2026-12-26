"use client";
import { useEffect } from "react";
export function SyncBoot() {
  useEffect(() => {
    (async () => {
      try { const m = await import("@/lib/offline/sync"); m.startAutoSync(); } catch {}
      // Pre-cache catalog for offline POS fallback
      try {
        if (navigator.onLine) {
          const res = await fetch("/api/sync/pull", { cache: "no-store" });
          const j = await res.json();
          if (j?.ok && j.data) {
            const store = await import("@/lib/offline/store");
            await store.cacheCatalog("pos-catalog", j.data);
          }
        }
      } catch {}
    })();
  }, []);
  return null;
}
