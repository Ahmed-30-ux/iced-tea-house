"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, CalendarDays, CircleDollarSign, Receipt, TrendingUp, X, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, cn } from "@/lib/utils";
import { closeEventDayAction, createEventAction, createEventExpenseAction, setEventActiveAction, updateEventDayAction } from "@/actions/events";

type EventDayData = {
  id: string;
  closedAt: string | null;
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

type EventData = { id: string; name: string; isActive: boolean; closedAt: string | null; days: EventDayData[] };
type EventSummary = { orders: number; sales: number; expenses: number; grossProfit: number; netProfit: number };

type ConfirmState =
  | { kind: "start"; event: EventData }
  | { kind: "close"; event: EventData; summary: EventSummary }
  | { kind: "day"; event: EventData; day: EventDayData }
  | null;

function summarize(event: EventData): EventSummary {
  return event.days.reduce<EventSummary>((acc, d) => ({
    orders: acc.orders + d.orderCount,
    sales: acc.sales + d.sales,
    expenses: acc.expenses + d.expenses,
    grossProfit: acc.grossProfit + d.grossProfit,
    netProfit: acc.netProfit + d.netProfit,
  }), { orders: 0, sales: 0, expenses: 0, grossProfit: 0, netProfit: 0 });
}

function dateRange(event: EventData) {
  const dates = event.days.map((d) => d.date).filter(Boolean).sort();
  if (dates.length === 0) return "Dates not set";
  return dates.length === 1 || dates[0] === dates[dates.length - 1]
    ? dates[0]
    : `${dates[0]} – ${dates[dates.length - 1]}`;
}

export function EventsClient({
  events,
  canConfigure,
  categories,
  paymentMethods,
}: {
  events: EventData[];
  canConfigure: boolean;
  categories: string[];
  paymentMethods: string[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [dayNames, setDayNames] = useState("Day 1, Day 2, Day 3");
  const [startDate, setStartDate] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [confirming, setConfirming] = useState(false);
  const [overview, setOverview] = useState<EventData | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const calendarEntries = useMemo(() => events.flatMap((event) => event.days
    .filter((day) => day.date)
    .map((day) => ({
      date: day.date,
      eventName: event.name,
      dayName: day.name,
      active: event.isActive,
      closed: Boolean(day.closedAt),
    }))), [events]);

  const currentEvents = events.filter((event) => !event.closedAt);
  const completedEvents = events.filter((event) => Boolean(event.closedAt));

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
    toast.success("Event created. Start it when you are ready to take orders.");
    setName("");
    setStartDate("");
    setDayNames("Day 1, Day 2, Day 3");
    router.refresh();
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirming(true);
    const result = confirm.kind === "day"
      ? await closeEventDayAction(confirm.day.id, !confirm.day.closedAt)
      : await setEventActiveAction(confirm.event.id, confirm.kind === "start");
    setConfirming(false);
    if (!result.ok) return toast.error(result.error ?? "Could not update event");
    if (confirm.kind === "close") {
      setConfirm(null);
      setOverview(confirm.event);
      toast.success("Event closed");
    } else if (confirm.kind === "start") {
      setConfirm(null);
      toast.success("Event started");
    } else {
      setConfirm(null);
      toast.success(confirm.day.closedAt ? "Event day reopened" : "Event day closed");
    }
    router.refresh();
  };

  const renderEventCard = (event: EventData) => {
    const summary = summarize(event);
    return (
      <Card key={event.id}>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-[#a83f21]" /> {event.name}
            </CardTitle>
            <CardDescription>
              {event.days.length} configured days · {dateRange(event)} · {event.closedAt ? "Completed" : event.isActive ? "Active for order assignment" : "Scheduled — not started"}
            </CardDescription>
          </div>
          {canConfigure && !event.closedAt && (
            event.isActive
              ? <Button size="sm" variant="outline" onClick={() => setConfirm({ kind: "close", event, summary })}>Close event</Button>
              : <Button size="sm" variant="outline" onClick={() => setConfirm({ kind: "start", event })}>Start event</Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Summary label="Event sales" value={summary.sales} icon={<CircleDollarSign className="h-4 w-4" />} />
            <Summary label="Event expenses" value={summary.expenses} icon={<Receipt className="h-4 w-4" />} />
            <Summary label="Profit after event expenses" value={summary.netProfit} icon={<TrendingUp className="h-4 w-4" />} />
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            {event.days.map((day) => (
              <EventDayCard
                key={day.id}
                day={day}
                canConfigure={canConfigure && !event.closedAt}
                eventActive={event.isActive}
                eventCompleted={Boolean(event.closedAt)}
                categories={categories}
                paymentMethods={paymentMethods}
                onToggle={(d) => setConfirm({ kind: "day", event, day: d })}
              />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {canConfigure && (
        <Card>
          <CardHeader>
            <CardTitle>Create an event</CardTitle>
            <CardDescription>Name the event and configure its days (for example, Setup, Day 1, Day 2, Day 3). Start it explicitly when operating.</CardDescription>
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

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-[#a83f21]" /> Event calendar</CardTitle>
            <CardDescription>Configured event days stay synced with this calendar.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}>Previous</Button>
            <span className="min-w-32 text-center text-sm font-semibold text-[#31211a]">{calendarMonth.toLocaleDateString("en-PK", { timeZone: "Asia/Karachi", month: "long", year: "numeric" })}</span>
            <Button size="sm" variant="outline" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}>Next</Button>
          </div>
        </CardHeader>
        <CardContent>
          <EventCalendar month={calendarMonth} entries={calendarEntries} />
        </CardContent>
      </Card>

      {events.length === 0 && (
        <Card><CardContent className="py-12 text-center text-sm text-[#806a5f]">No events yet. An admin can configure the first event above.</CardContent></Card>
      )}

      {currentEvents.map(renderEventCard)}

      {completedEvents.length > 0 && (
        <div className="space-y-4 pt-2">
          <div className="border-t border-[#e6cfc0] pt-4">
            <h2 className="text-lg font-semibold text-[#31211a]">Completed events</h2>
            <p className="text-xs text-[#806a5f]">Previous events are listed last and cannot be restarted.</p>
          </div>
          {completedEvents.map(renderEventCard)}
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#31211a]/40 p-4" onClick={() => !confirming && setConfirm(null)}>
          <div className="w-full max-w-md rounded-xl border border-[#e6cfc0] bg-[#fffbf7] p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                {confirm.kind === "start"
                  ? <CheckCircle2 className="h-5 w-5 text-[#205d3a]" />
                  : <AlertTriangle className="h-5 w-5 text-[#a83f21]" />}
                <h3 className="text-base font-semibold text-[#31211a]">
                  {confirm.kind === "start"
                    ? `Start ${confirm.event.name}?`
                    : confirm.kind === "close"
                      ? `Close ${confirm.event.name}?`
                      : (confirm.day.closedAt ? `Reopen ${confirm.day.name}?` : `Close ${confirm.day.name}?`)}
                </h3>
              </div>
              <button type="button" onClick={() => setConfirm(null)} aria-label="Close" className="rounded-md p-1 text-[#806a5f] hover:bg-[#fbe7d8]"><X className="h-4 w-4" /></button>
            </div>
            {confirm.kind === "start" && (
              <div className="mt-3 space-y-2 rounded-lg border border-[#ead8cb] bg-white p-3 text-sm text-[#70584c]">
                <p>{confirm.event.days.length} configured days · {dateRange(confirm.event)}</p>
                <p className="pt-1 text-xs text-[#a3897b]">Starting this event allows automatic order assignment on its configured days and event expense recording. Only an admin can close it later.</p>
              </div>
            )}
            {confirm.kind === "close" && (
              <div className="mt-3 space-y-2 rounded-lg border border-[#ead8cb] bg-white p-3 text-sm text-[#70584c]">
                <p className="font-semibold text-[#31211a]">Close summary</p>
                <div className="flex justify-between"><span>Orders</span><span className="tabular-nums">{confirm.summary.orders}</span></div>
                <div className="flex justify-between"><span>Sales</span><span className="tabular-nums">{formatCurrency(confirm.summary.sales)}</span></div>
                <div className="flex justify-between"><span>Event expenses</span><span className="tabular-nums">{formatCurrency(confirm.summary.expenses)}</span></div>
                <div className="flex justify-between font-semibold text-[#31211a]"><span>Profit after expenses</span><span className="tabular-nums">{formatCurrency(confirm.summary.netProfit)}</span></div>
                <p className="pt-1 text-xs text-[#a3897b]">Closing is final: new event orders and expenses stop, and the event moves to Completed events. It cannot be started again.</p>
              </div>
            )}
            {confirm.kind === "day" && (
              <div className="mt-3 space-y-2 rounded-lg border border-[#ead8cb] bg-white p-3 text-sm text-[#70584c]">
                <p className="font-semibold text-[#31211a]">{confirm.day.closedAt ? "Reopen this day" : "Day close summary"}</p>
                <div className="flex justify-between"><span>Orders</span><span className="tabular-nums">{confirm.day.orderCount}</span></div>
                <div className="flex justify-between"><span>Sales</span><span className="tabular-nums">{formatCurrency(confirm.day.sales)}</span></div>
                <div className="flex justify-between"><span>Expenses</span><span className="tabular-nums">{formatCurrency(confirm.day.expenses)}</span></div>
                <div className="flex justify-between font-semibold text-[#31211a]"><span>Profit</span><span className="tabular-nums">{formatCurrency(confirm.day.netProfit)}</span></div>
                <p className="pt-1 text-xs text-[#a3897b]">{confirm.day.closedAt ? "Orders and expenses can be recorded again." : "Orders and expenses for this day will be locked, independent of midnight."}</p>
              </div>
            )}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setConfirm(null)} disabled={confirming} className="h-10 flex-1 rounded-[8px] border border-[#b28c79] bg-white text-sm font-medium text-[#31211a] hover:bg-[#fbe7d8]">Cancel</button>
              <button type="button" onClick={runConfirm} disabled={confirming} className="h-10 flex-1 rounded-[8px] bg-[#a83f21] text-sm font-semibold text-white hover:bg-[#90361d] disabled:opacity-50">
                {confirming ? "Working..." : confirm.kind === "start" ? "Start event" : confirm.kind === "close" ? "Close event" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}

      {overview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#31211a]/40 p-4" onClick={() => setOverview(null)}>
          <div className="w-full max-w-lg rounded-xl border border-[#e6cfc0] bg-[#fffbf7] p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#205d3a]" />
                <div>
                  <h3 className="text-base font-semibold text-[#31211a]">Event closed</h3>
                  <p className="text-xs text-[#806a5f]">{overview.name} · {dateRange(overview)}</p>
                </div>
              </div>
              <button type="button" onClick={() => setOverview(null)} aria-label="Close" className="rounded-md p-1 text-[#806a5f] hover:bg-[#fbe7d8]"><X className="h-4 w-4" /></button>
            </div>
            {(() => {
              const summary = summarize(overview);
              return (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <OverviewStat label="Orders" value={String(summary.orders)} />
                    <OverviewStat label="Sales" value={formatCurrency(summary.sales)} />
                    <OverviewStat label="Expenses" value={formatCurrency(summary.expenses)} />
                    <OverviewStat label="Net profit" value={formatCurrency(summary.netProfit)} />
                  </div>
                  <div className="rounded-lg border border-[#ead8cb] bg-white p-3">
                    <p className="mb-2 text-xs font-semibold text-[#31211a]">Day-by-day overview</p>
                    <div className="space-y-1.5">
                      {overview.days.map((day) => (
                        <div key={day.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f4ebe4] pb-1.5 text-xs last:border-0 last:pb-0">
                          <span className="font-medium text-[#31211a]">{day.name}{day.date ? ` · ${day.date}` : ""}</span>
                          <span className="text-[#70584c]">{day.orderCount} orders · {formatCurrency(day.sales)} sales · {formatCurrency(day.expenses)} expenses · <span className="font-semibold text-[#31211a]">{formatCurrency(day.netProfit)} profit</span></span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
            <div className="mt-4 flex justify-end">
              <Button onClick={() => setOverview(null)}>Done</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OverviewStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#ead8cb] bg-white p-3">
      <p className="text-[11px] text-[#806a5f]">{label}</p>
      <p className="mt-1 text-sm font-semibold tabular-nums text-[#31211a]">{value}</p>
    </div>
  );
}

function EventCalendar({ month, entries }: {
  month: Date;
  entries: { date: string; eventName: string; dayName: string; active: boolean; closed: boolean }[];
}) {
  const key = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
  const year = month.getFullYear();
  const mon = month.getMonth();
  const first = new Date(year, mon, 1);
  const daysInMonth = new Date(year, mon + 1, 0).getDate();
  const leading = first.getDay();
  const cells = [...Array(leading).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, mon, i + 1))];
  const todayKey = key(new Date());
  return (
    <div>
      <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#a3897b]">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell, idx) => {
          const cellKey = cell ? key(cell) : "";
          const matches = cell ? entries.filter((e) => e.date.slice(0, 10) === cellKey) : [];
          return (
            <div key={idx} className={cn("min-h-[54px] rounded-lg border p-1 text-xs", cell ? "border-[#ead8cb] bg-white" : "border-transparent", cellKey === todayKey && "ring-1 ring-[#a83f21]")}>
              {cell && <>
                <div className="font-medium text-[#70584c]">{cell.getDate()}</div>
                {matches.map((entry, i) => (
                  <div key={i} title={`${entry.eventName} · ${entry.dayName}`} className={cn("mt-0.5 truncate rounded px-1 py-0.5 text-[10px] font-medium", entry.active ? "bg-[#f0c2aa] text-[#7a2f1e]" : "bg-[#e5f3df] text-[#205d3a]")}>
                    {entry.closed ? "✓ " : ""}{entry.eventName}
                  </div>
                ))}
              </>}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-[#806a5f]">
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#f0c2aa]" /> Active event day</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#e5f3df]" /> Scheduled / closed event day</span>
      </div>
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

function EventDayCard({ day, canConfigure, eventActive, eventCompleted, categories, paymentMethods, onToggle }: {
  day: EventDayData;
  canConfigure: boolean;
  eventActive: boolean;
  eventCompleted: boolean;
  categories: string[];
  paymentMethods: string[];
  onToggle: (day: EventDayData) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(day.name);
  const [date, setDate] = useState(day.date);
  const [category, setCategory] = useState(categories[0] ?? "Event costs");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState(paymentMethods[0] ?? "CASH");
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
          {canConfigure && <Button size="sm" variant="outline" onClick={() => onToggle(day)}>{day.closedAt ? "Reopen day" : "Close day"}</Button>}
          {canConfigure && <Button size="sm" variant="outline" onClick={saveDay}>Save day</Button>}
        </div>
      </div>
      <div className="my-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <DayMetric label="Orders" value={String(day.orderCount)} />
        <DayMetric label="Sales" value={formatCurrency(day.sales)} />
        <DayMetric label="Expenses" value={formatCurrency(day.expenses)} />
        <DayMetric label="Profit" value={formatCurrency(day.netProfit)} />
      </div>
      {eventActive && !day.closedAt && (
        <div className="grid gap-2 rounded-lg bg-[#fbf5ee] p-3 sm:grid-cols-2">
          <select aria-label="Expense category" value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs">
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <input aria-label="Expense description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What was this expense for?" className="h-9 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs" />
          <input aria-label="Expense amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" className="h-9 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs" />
          <div className="flex gap-2">
            <select aria-label="Expense payment method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-[#dcc3b2] bg-white px-2 text-xs">
              {paymentMethods.map((method) => <option key={method} value={method}>{method.replace("_", " ")}</option>)}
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
      {day.closedAt && <p className="mt-3 text-xs text-[#806a5f]">Day closed. Orders and expenses are locked; reopen it to continue.</p>}
      {!eventActive && !eventCompleted && <p className="mt-3 text-xs text-[#806a5f]">Start this event to assign new orders or record expenses.</p>}
    </section>
  );
}

function DayMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-[#fbf5ee] px-2 py-1.5"><p className="text-[#806a5f]">{label}</p><p className={cn("mt-0.5 truncate font-semibold tabular-nums text-[#31211a]")}>{value}</p></div>;
}
