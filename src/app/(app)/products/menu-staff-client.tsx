"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { toggleProductSoldOutAction } from "@/actions/products";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type MenuItem = {
  id: string;
  name: string;
  category: string;
  sellingPrice: number;
  largePrice: number | null;
  imageUrl: string | null;
  status: string;
};

export function MenuStaffClient({ initialItems, categories }: { initialItems: MenuItem[]; categories: string[] }) {
  const [items, setItems] = useState(initialItems);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ item: MenuItem; soldOut: boolean } | null>(null);

  useEffect(() => {
    if (navigator.onLine) return;
    let active = true;
    (async () => {
      try {
        const store = await import("@/lib/offline/store");
        const snap = await store.getCachedStaffSnapshot();
        if (!active || !snap) return;
        const catById = new Map(snap.categories.map((c) => [c.id, c.name]));
        setItems(snap.products
          .filter((p) => p.status !== "DISCONTINUED")
          .map((p) => ({
            id: p.id,
            name: p.name,
            category: (p.categoryId ? catById.get(p.categoryId) : "") || "Drinks",
            sellingPrice: p.sellingPrice,
            largePrice: p.largePrice,
            imageUrl: p.imageUrl,
            status: p.status,
          })));
      } catch {}
    })();
    return () => { active = false; };
  }, []);

  const filtered = items.filter(
    (i) => (cat === "All" || i.category === cat) && i.name.toLowerCase().includes(query.toLowerCase())
  );

  const toggle = (item: MenuItem) => {
    setConfirmation({ item, soldOut: item.status !== "INACTIVE" });
  };

  const confirmToggle = async () => {
    if (!confirmation) return;
    const { item, soldOut } = confirmation;
    setBusy(item.id);
    const nextStatus = soldOut ? "INACTIVE" : "ACTIVE";
    if (!navigator.onLine) {
      try {
        const store = await import("@/lib/offline/store");
        await store.queueProductStatus({ productId: item.id, status: nextStatus as "ACTIVE" | "INACTIVE" });
        setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: nextStatus } : x)));
        toast.success(`${item.name} saved offline — will sync when internet returns`);
        setConfirmation(null);
        window.dispatchEvent(new Event("ith:sync-request"));
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : "Could not save this change offline");
      } finally {
        setBusy(null);
      }
      return;
    }
    let res: Awaited<ReturnType<typeof toggleProductSoldOutAction>>;
    try {
      res = await toggleProductSoldOutAction(item.id, soldOut);
    } catch {
      const store = await import("@/lib/offline/store");
      await store.queueProductStatus({ productId: item.id, status: nextStatus as "ACTIVE" | "INACTIVE" });
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: nextStatus } : x)));
      toast.success(`${item.name} saved offline — will sync when internet returns`);
      setConfirmation(null);
      setBusy(null);
      return;
    }
    setBusy(null);
    if (res.ok) {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: nextStatus } : x)));
      toast.success(soldOut ? item.name + " marked sold out" : item.name + " restored");
      setConfirmation(null);
    } else {
      toast.error(res.error);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex min-h-[48px] flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.034em] text-[#31211a]">Menu</h1>

      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-[8px] border border-[#ad8874] bg-white px-3 focus-within:border-[#a83f21]">
          <Search className="h-4 w-4 text-[#70584c]" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search drinks..." className="h-full min-w-0 flex-1 bg-transparent text-sm text-[#31211a] placeholder:text-[#806a5f] focus:outline-none" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {["All", ...categories].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`h-9 rounded-[8px] border px-3 text-xs font-medium transition-colors ${cat === c ? "border-[#a83f21] bg-[#f0c2aa] font-semibold text-[#31211a]" : "border-[#b28c79] bg-[#fffbf7] text-[#70584c] hover:bg-[#fbe7d8]"}`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {filtered.map((item) => {
          const soldOut = item.status === "INACTIVE";
          return (
            <div key={item.id} className={`flex flex-col overflow-hidden rounded-[12px] border border-[#e6cfc0] bg-[#fffbf7] ${soldOut ? "sold" : ""}`}>
              <div className="relative h-[148px] w-full overflow-hidden bg-[#fbe7d8]">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.name} className={`h-full w-full object-cover ${soldOut ? "opacity-50" : ""}`} />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#fbe7d8]">
                    <span className="text-3xl font-bold tracking-[-0.055em] text-[#a83f21]">iced.</span>
                    <span className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#8a6a5a]">TEA HOUSE</span>
                  </div>
                )}
                {soldOut && <span className="absolute left-2 top-2 rounded-[8px] bg-[#31211a] px-2.5 py-1 text-[13px] font-medium text-white">Sold out</span>}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-[10px]">
                <h3 className="line-clamp-2 text-[16px] font-semibold leading-[21px] tracking-[-0.018em] text-[#31211a]">{item.name}</h3>
                <div className="flex justify-between text-[13px] text-[#70584c]">
                  <span>Regular · {formatCurrency(item.sellingPrice)}</span>
                  {item.largePrice != null && <span>Large · {formatCurrency(item.largePrice)}</span>}
                </div>
                <button
                  type="button"
                  disabled={busy === item.id}
                  onClick={() => toggle(item)}
                  className={`mt-auto min-h-[40px] w-full rounded-[8px] border text-sm font-semibold transition-colors disabled:opacity-60 ${
                    soldOut
                      ? "border-[#e6cfc0] bg-[#f3ebe3] text-[#806a5f]"
                      : "border-[#e6cfc0] bg-[#fbe7d8] text-[#31211a] hover:border-[#a83f21]"
                  }`}
                >
                  {busy === item.id ? "Saving..." : soldOut ? "Restore" : "Mark sold out"}
                </button>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && <p className="col-span-full py-12 text-center text-sm text-[#70584c]">No matching drinks</p>}
      </div>
      <Dialog open={confirmation !== null} onOpenChange={(open) => !open && setConfirmation(null)}>
        {confirmation && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{confirmation.soldOut ? "Mark drink as sold out?" : "Restore drink to the menu?"}</DialogTitle>
              <DialogDescription>
                {confirmation.soldOut
                  ? `${confirmation.item.name} will be marked sold out and staff can’t add it to an order.`
                  : `${confirmation.item.name} will be available to add to orders again.`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button type="button" onClick={() => setConfirmation(null)} disabled={busy !== null} className="h-9 rounded-lg border border-[#dcc3b2] px-4 text-sm font-medium text-[#5a4339] hover:bg-[#fbf5ee] disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmToggle}
                disabled={busy !== null}
                className="h-9 rounded-lg bg-[#a83f21] px-4 text-sm font-semibold text-white hover:bg-[#90361d] disabled:opacity-60"
              >
                {busy ? "Saving..." : confirmation.soldOut ? "Mark sold out" : "Restore drink"}
              </button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
