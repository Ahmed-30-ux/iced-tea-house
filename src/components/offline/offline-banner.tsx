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
      const s = await mod.getSyncSnapshot();
      setSnap(s);
    } catch {}
  }

  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => { setOnline(true); refresh(); };
    const down = () => { setOnline(false); refresh(); };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    refresh();
    const t = setInterval(refresh, 5000);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); clearInterval(t); };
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
        <span>{online ? `Online - ${snap.pending} change(s) pending sync` : `Offline mode - open Offline POS to keep taking orders${snap.pending ? ` (${snap.pending} pending)` : ""}`}</span>
      </div>
      <div className="flex items-center gap-2">
        <a href="/offline.html" className="inline-flex items-center rounded-md border border-[#b28c79] bg-white px-2.5 py-1 text-xs font-medium text-[#7a2f1e]">Offline POS</a>
        {online && snap.pending > 0 && (
          <button onClick={syncNow} disabled={syncing} className="inline-flex items-center gap-1 rounded-md bg-[#a83f21] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60">
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing" : "Sync now"}
          </button>
        )}
      </div>
    </div>
  );
}
