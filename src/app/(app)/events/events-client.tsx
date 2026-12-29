"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, CalendarDays, CircleDollarSign, Receipt, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, cn } from "@/lib/utils";
import { createEventAction, createEventExpenseAction, setEventActiveAction, updateEventDayAction } from "@/actions/events";

type EventDayData = {
  id: string;
  dayNumber: number;
  name: string;
  date: string;
  orderCount: number;
  sales: number;
  expenses: number;
  grossProfit: number;
  netProfit: number;
  expensesList: { id: string; category: string; description: string; amount: number; date: string }[];
};

type EventData = { id: string; name: string; isActive: boolean; days: EventDayData[] };

export function EventsClient({ events, canConfigure }: { events: EventData[]; canConfigure: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [dayNames, setDayNames] = useState("Day 1, Day 2, Day 3");
  const [startDate, setStartDate] = useState("");
  const [creating, setCreating] = useState(false);

  const createEvent = async () => {
    const names = dayNames.split(",").map((day) => day.trim()).filter(Boolean);
    if (!name.trim() || names.length === 0) {
      toast.error("Enter an event name and at least one event day");
      return;
    }
    if (names.length > 20) {
      toast.error("Configure no more than 20 event days");
      return;
    }
    const baseDate = startDate ? new Date(`${startDate}T12:00:00`) : null;
    const days = names.map((dayName, index) => {
      const date = baseDate ? new Date(baseDate) : null;
      if (date) date.setDate(date.getDate() + index);
      return { name: dayName, date: date ? date.toISOString().slice(0, 10) : "" };
    });
    setCreating(true);
    const result = await createEventAction({ name, days });
    setCreating(false);
    if (!result.ok) {
      toast.error(result.error ?? "Could not create event");
      return;
    }
    toast.success("Event created");
    setName("");
    setStartDate("");
    setDayNames("Day 1, Day 2, Day 3");
    router.refresh();
  };

  const toggleEvent = async (event: EventData) => {
    const result = await setEventActiveAction(event.id, !event.isActive);
    if (!result.ok) toast.error(result.error ?? "Could not update event");
    else {
      toast.success(event.isActive ? "Event closed" : "Event reopened");
      router.refresh();
    }
  };

  return (
    <div className="space-y-5">
      {canConfigure && (
        <Card>
          <CardHeader>
            <CardTitle>Create an event</CardTitle>
            <CardDescription>Name the event and configure its days (for example, Setup, Day 1, Day 2, Day 3).</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-[1fr_1.5fr_180px_auto] md:items-end">
            <label className="text-xs font-medium text-[#70584c]">
              Event name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Summer Food Festival" className="mt-1 h-10 w-full rounded-lg border border-[#d8b7a3] bg-white px-3 text-sm text-[#31211a]" />
            </label>
            <label className="text-xs font-medium text-[#70584c]">
              Day names (comma-separated)
              <input value={dayNames} onChange={(e) => setDayNames(e.target.value)} placeholder="Day 1, Day 2, Day 3" className="mt-1 h-10 w-full rounded-lg border border-[#d8b7a3] bg-white px-3 text-sm text-[#31211a]" />
            </label>
            <label className="text-xs font-medium text-[#70584c]">
              First day date (optional)
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#d8b7a3] bg-white px-3 text-sm text-[#31211a]" />
            </label>
            <Button onClick={createEvent} disabled={creating}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Create event
            </Button>
          </CardContent>
        </Card>
      )}

      {events.length === 0 && (
        <Card><CardContent className="py-12 text-center text-sm text-[#806a5f]">No events yet. An owner can configure the first event above.</CardContent></Card>
      )}

      {events.map((event) => {
        const sales = event.days.reduce((sum, day) => sum + day.sales, 0);
        const expenses = event.days.reduce((sum, day) => sum + day.expenses, 0);
        const netProfit = event.days.reduce((sum, day) => sum + day.netProfit, 0);
        return (
          <Card key={event.id}>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-[#a83f21]" /> {event.name}
                </CardTitle>
                <CardDescription>{event.days.length} configured days · {event.isActive ? "Active for order assignment" : "Closed"}</CardDescription>
              </div>
              {canConfigure && (
                <Button size="sm" variant="outline" onClick={() => toggleEvent(event)}>
                  {event.isActive ? "Close event" : "Reopen event"}
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Summary label="Event sales" value={sales} icon={<CircleDollarSign className="h-4 w-4" />} />
                <Summary label="Event expenses" value={expenses} icon={<Receipt className="h-4 w-4" />} />
                <Summary label="Profit after event expenses" value={netProfit} icon={<TrendingUp className="h-4 w-4" />} />
              </div>
              <div className="grid gap-3 xl:grid-cols-2">
                {event.days.map((day) => (
                  <EventDayCard key={day.id} day={day} canConfigure={canConfigure} eventActive={event.isActive} />
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function Summary({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[#ead8cb] bg-[#fffbf7] p-3">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#fbe7d8] text-[#a83f21]">{icon}</span>
      <div><p className="text-xs text-[#806a5f]">{label}</p><p className="font-semibold tabular-nums text-[#31211a]">{formatCurrency(value)}</p></div>
    </div>
  );
}

function EventDayCard({ day, canConfigure, eventActive }: { day: EventDayData; canConfigure: boolean; eventActive: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(day.name);
  const [date, setDate] = useState(day.date);
  const [category, setCategory] = useState("Event costs");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [saving, setSaving] = useState(false);

  const saveDay = async () => {
    const result = await updateEventDayAction({ dayId: day.id, name, date });
    if (!result.ok) toast.error(result.error ?? "Could not update event day");
    else {
      toast.success("Event day updated");
      router.refresh();
    }
  };

  const addExpense = async () => {
    setSaving(true);
    const result = await createEventExpenseAction({
      eventDayId: day.id,
      category,
      description,
      amount: Number(amount),
      paymentMethod,
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error ?? "Could not record expense");
      return;
    }
    toast.success("Event expense recorded");
    setDescription("");
    setAmount("");
    router.refresh();
  };

  return (
    <section className="rounded-xl border border-[#e6cfc0] bg-white p-4">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#f0e3d9] pb-3">
        <div className="flex flex-1 flex-wrap items-end gap-2">
          <label className="min-w-32 flex-1 text-[11px] font-medium text-[#806a5f]">
            Day name
            <input disabled={!canConfigure} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-[#dcc3b2] px-2 text-sm text-[#31211a] disabled:bg-[#fbf5ee]" />
          </label>
          <label className="text-[11px] font-medium text-[#806a5f]">
            Date
            <input disabled={!canConfigure} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-9 rounded-md border border-[#dcc3b2] px-2 text-sm text-[#31211a] disabled:bg-[#fbf5ee]" />
          </label>
          {canConfigure && <Button size="sm" variant="outline" onClick={saveDay}>Save day</Button>}
        </div>
      </div>
      <div className="my-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <DayMetric label="Orders" value={String(day.orderCount)} />
        <DayMetric label="Sales" value={formatCurrency(day.sales)} />
        <DayMetric label="Expenses" value={formatCurrency(day.expenses)} />
        <DayMetric label="Profit" value={formatCurrency(day.netProfit)} />
      </div>
      {eventActive && (
        <div className="grid gap-2 rounded-lg bg-[#fbf5ee] p-3 sm:grid-cols-2">
          <input aria-label="Expense category" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category" className="h-9 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs" />
          <input aria-label="Expense description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What was this expense for?" className="h-9 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs" />
          <input aria-label="Expense amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" className="h-9 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs" />
          <div className="flex gap-2">
            <select aria-label="Expense payment method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs">
              <option value="CASH">Cash</option><option value="CARD">Card</option><option value="BANK_TRANSFER">Bank transfer</option><option value="OTHER">Other</option>
            </select>
            <Button size="sm" onClick={addExpense} disabled={saving || !description.trim() || Number(amount) <= 0}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Expense
            </Button>
          </div>
        </div>
      )}
      {day.expensesList.length > 0 && (
        <div className="mt-3 space-y-1">
          {day.expensesList.map((expense) => (
            <div key={expense.id} className="flex items-center justify-between gap-3 border-b border-[#f4ebe4] py-1.5 text-xs last:border-0">
              <span className="min-w-0 truncate text-[#70584c]">{expense.category} · {expense.description}</span>
              <span className="shrink-0 font-semibold tabular-nums text-[#31211a]">{formatCurrency(expense.amount)}</span>
            </div>
          ))}
        </div>
      )}
      {!eventActive && <p className="mt-3 text-xs text-[#806a5f]">Reopen this event to assign new orders or record expenses.</p>}
    </section>
  );
}

function DayMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-[#fbf5ee] px-2 py-1.5"><p className="text-[#806a5f]">{label}</p><p className={cn("mt-0.5 truncate font-semibold tabular-nums text-[#31211a]")}>{value}</p></div>;
}
