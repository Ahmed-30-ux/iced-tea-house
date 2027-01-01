import {
  getPendingOrders,
  markOrderSynced,
  markOrderError,
  getPendingExpenses,
  markExpenseSynced,
  markExpenseError,
  getPendingProductStatuses,
  markProductStatusSynced,
  markProductStatusError,
  setLastSync,
} from "./store";

let inFlight = false;

function notifyUi() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("ith:synced"));
}

type PushResponse = { ok: boolean; error?: string; orderId?: string; orderNumber?: string };
async function pushRecord(body: Record<string, unknown>): Promise<PushResponse> {
  const res = await fetch("/api/sync/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({})) as PushResponse;
  if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function syncNow(): Promise<{ synced: number; failed: number }> {
  if (inFlight) return { synced: 0, failed: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { synced: 0, failed: 0 };
  inFlight = true;
  let synced = 0;
  let failed = 0;
  try {
    for (const o of await getPendingOrders()) {
      try {
        const data = await pushRecord({ type: "order", localId: o.localId, orderNumber: o.orderNumber, createdAt: o.createdAt, payload: o.payload });
        await markOrderSynced(o.localId, { orderId: data.orderId, orderNumber: data.orderNumber });
        synced++;
        notifyUi();
      } catch (e: unknown) {
        await markOrderError(o.localId, e instanceof Error ? e.message : "sync failed");
        failed++;
      }
    }
    for (const e of await getPendingExpenses()) {
      try {
        await pushRecord({ type: "expense", localId: e.localId, createdAt: e.createdAt, payload: e.payload });
        await markExpenseSynced(e.localId);
        synced++;
        notifyUi();
      } catch (err: unknown) {
        await markExpenseError(e.localId, err instanceof Error ? err.message : "sync failed");
        failed++;
      }
    }
    for (const p of await getPendingProductStatuses()) {
      try {
        await pushRecord({ type: "product_status", localId: p.localId, createdAt: p.createdAt, payload: p.payload });
        await markProductStatusSynced(p.localId);
        synced++;
        notifyUi();
      } catch (err: unknown) {
        await markProductStatusError(p.localId, err instanceof Error ? err.message : "sync failed");
        failed++;
      }
    }
    if (synced > 0 || failed === 0) await setLastSync(new Date().toISOString());
    if (synced > 0 || failed > 0) notifyUi();
  } finally {
    inFlight = false;
  }
  return { synced, failed };
}

export function startAutoSync() {
  if (typeof window === "undefined") return;
  const run = () => { syncNow().catch(() => {}); };
  window.addEventListener("online", run);
  window.addEventListener("ith:sync-request", run);
  setTimeout(run, 1500);
  setInterval(run, 15000);
}
