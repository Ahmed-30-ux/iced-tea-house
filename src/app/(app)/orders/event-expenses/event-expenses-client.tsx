"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Receipt } from "lucide-react";
import { createEventExpenseAction } from "@/actions/events";
import { formatCurrency } from "@/lib/utils";
import type { OutboxExpense } from "@/lib/offline/store";

type Day = { id: string; eventName: string; name: string; date: string };

export function EventExpenseClient({ days, categories, paymentMethods }: { days: Day[]; categories: string[]; paymentMethods: string[] }) {
  const router = useRouter();
  const [dayId, setDayId] = useState(days[0]?.id ?? "");
  const [category, setCategory] = useState(categories[0] ?? "Event costs");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<OutboxExpense[]>([]);

  const loadPending = useCallback(async () => {
    try {
      const store = await import("@/lib/offline/store");
      setPending(await store.getPendingExpenses());
    } catch {}
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadPending);
    window.addEventListener("ith:synced", loadPending);
    window.addEventListener("online", loadPending);
    return () => {
      window.removeEventListener("ith:synced", loadPending);
      window.removeEventListener("online", loadPending);
    };
  }, [loadPending]);

  const saveOffline = async () => {
    const store = await import("@/lib/offline/store");
    await store.queueExpense({ eventDayId: dayId, category, description: description.trim(), amount: Number(amount), paymentMethod });
    toast.success("Event expense saved offline — will sync automatically when internet returns");
    setDescription("");
    setAmount("");
    await loadPending();
    window.dispatchEvent(new Event("ith:sync-request"));
  };

  const submit = async () => {
    setSaving(true);
    if (!navigator.onLine) {
      await saveOffline();
      setSaving(false);
      return;
    }
    try {
      const result = await createEventExpenseAction({ eventDayId: dayId, category, description, amount: Number(amount), paymentMethod });
      if (!result.ok) {
        toast.error(result.error ?? "Could not record expense");
      } else {
        toast.success("Event expense recorded");
        setDescription("");
        setAmount("");
        router.refresh();
      }
    } catch {
      await saveOffline();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <section className="space-y-4 rounded-xl border border-[#e6cfc0] bg-white p-5">
        <label className="block text-sm font-medium text-[#70584c]">Event day
          <select value={dayId} onChange={(e) => setDayId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dcc3b2] bg-white px-3 text-sm text-[#31211a]">
            {days.map((day) => <option key={day.id} value={day.id}>{day.eventName} · {day.name}{day.date ? ` · ${day.date}` : ""}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-[#70584c]">Expense category
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dcc3b2] bg-white px-3 text-sm text-[#31211a]">
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-[#70584c]">Description
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dcc3b2] px-3 text-sm text-[#31211a]" placeholder="What was this expense for?" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-[#70584c]">Amount
            <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dcc3b2] px-3 text-sm text-[#31211a]" />
          </label>
          <label className="block text-sm font-medium text-[#70584c]">Payment method
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dcc3b2] bg-white px-3 text-sm text-[#31211a]">
              {paymentMethods.map((method) => <option key={method} value={method}>{method.replace("_", " ")}</option>)}
            </select>
          </label>
        </div>
        <button type="button" onClick={submit} disabled={saving || !category.trim() || !description.trim() || Number(amount) <= 0} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#a83f21] px-4 text-sm font-semibold text-white disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />} Record expense
        </button>
      </section>
      {pending.length > 0 && (
        <section className="rounded-xl border border-[#ffe2ad] bg-[#fff7e8] p-4 text-sm text-[#704000]">
          <div className="font-semibold">Waiting to sync ({pending.length})</div>
          <ul className="mt-2 space-y-1">
            {pending.map((e) => (
              <li key={e.localId} className="flex justify-between gap-3">
                <span>{e.payload.category} · {e.payload.description}</span>
                <span className="font-semibold tabular-nums">{formatCurrency(e.payload.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
