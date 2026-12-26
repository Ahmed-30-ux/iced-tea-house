import { getPendingOrders, markOrderSynced, markOrderError, setLastSync } from "./store";

let inFlight = false;

export async function syncNow(): Promise<{ synced: number; failed: number }> {
  if (inFlight) return { synced: 0, failed: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { synced: 0, failed: 0 };
  inFlight = true;
  let synced = 0;
  let failed = 0;
  try {
    const pending = await getPendingOrders();
    for (const o of pending) {
      try {
        const res = await fetch("/api/sync/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "order", localId: o.localId, orderNumber: o.orderNumber, createdAt: o.createdAt, payload: o.payload }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        await markOrderSynced(o.localId);
        synced++;
      } catch (e: any) {
        await markOrderError(o.localId, e?.message || "sync failed");
        failed++;
      }
    }
    if (synced > 0 || failed === 0) await setLastSync(new Date().toISOString());
  } finally {
    inFlight = false;
  }
  return { synced, failed };
}

export function startAutoSync() {
  if (typeof window === "undefined") return;
  const run = () => { syncNow().catch(() => {}); };
  window.addEventListener("online", run);
  setTimeout(run, 1500);
  setInterval(run, 20000);
}
