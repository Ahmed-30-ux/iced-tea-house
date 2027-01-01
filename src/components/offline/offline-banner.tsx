"use client";
import { useEffect, useState } from "react";
import { CloudOff, RefreshCw, CheckCircle2 } from "lucide-react";

type Snap = { pending: number; lastSync: string | null };

export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  const [snap, setSnap] = useState<Snap>({ pending: 0, lastSync: null });
  const [syncing, setSyncing] = useState(false);

  async function refresh() {
    try {
      const mod = await import("@/lib/offline/store");
      setSnap(await mod.getSyncSnapshot());
    } catch {}
  }

  useEffect(() => {
    queueMicrotask(() => setOnline(navigator.onLine));
    const up = () => { setOnline(true); refresh(); };
    const down = () => { setOnline(false); refresh(); };
    const synced = () => { refresh(); };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener("ith:synced", synced);
    queueMicrotask(() => { void refresh(); });
    const t = setInterval(refresh, 5000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener("ith:synced", synced);
      clearInterval(t);
    };
  }, []);

  const syncNow = async () => {
    setSyncing(true);
    try {
      const mod = await import("@/lib/offline/sync");
      await mod.syncNow();
      await refresh();
    } finally { setSyncing(false); }
  };

  if (online && snap.pending === 0) return null;
  return (
    <div className={`mb-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${online ? "border-[#ffe2ad] bg-[#fff7e8] text-[#704000]" : "border-[#f0c2aa] bg-[#fde8e3] text-[#992f27]"}`}>
      <div className="flex items-center gap-2">
        {online ? <CheckCircle2 className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
        <span>
          {online
            ? `${snap.pending} saved change(s) waiting to sync`
            : `Offline mode — everything works normally. Orders, expenses and menu changes save on this device and sync automatically.`}
          {!online && snap.pending > 0 ? ` (${snap.pending} waiting)` : ""}
        </span>
      </div>
      {online && snap.pending > 0 && (
        <button onClick={syncNow} disabled={syncing} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#a83f21] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60">
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing" : "Sync now"}
        </button>
      )}
    </div>
  );
}
