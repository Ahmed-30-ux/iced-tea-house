import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleDollarSign, CupSoda, RotateCcw, Undo2 } from "lucide-react";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getDashboardData } from "@/lib/analytics";
import { formatCurrency, startOfDay, endOfDay } from "@/lib/utils";
import { NotificationsButton } from "@/components/layout/notifications";
import { syncEventReminders } from "@/lib/event-reminders";

export const dynamic = "force-dynamic";

export const metadata = { title: "Dashboard - Iced Tea House" };

const PKT = (d: Date) => d.toLocaleTimeString("en-PK", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" });
const PKT_DATE = (d: Date) => d.toLocaleDateString("en-PK", { timeZone: "Asia/Karachi", day: "numeric", month: "long", year: "numeric" });

export default async function DashboardPage() {
  const session = await getSession();
  if (!session?.businessId) redirect("/login");
  if (session.role === "STAFF") redirect("/orders/new");

  await syncEventReminders(session.businessId);
  const from = startOfDay();
  const to = endOfDay();
  const [data, todayOrders, refunds, returned] = await Promise.all([
    getDashboardData(session.businessId),
    prisma.order.findMany({
      where: { businessId: session.businessId, orderDate: { gte: from, lte: to }, status: { not: "CANCELLED" } },
      include: { items: true },
      orderBy: { orderDate: "desc" },
    }),
    prisma.order.count({ where: { businessId: session.businessId, status: "ORDER_REFUND" } }),
    prisma.order.count({ where: { businessId: session.businessId, status: "RETURNED" } }),
  ]);

  const drinksSold = todayOrders.reduce((s, o) => s + o.items.reduce((a, i) => a + i.quantity, 0), 0);
  const productCounts: Record<string, number> = {};
  todayOrders.forEach(o => o.items.forEach(i => productCounts[i.productName] = (productCounts[i.productName] || 0) + i.quantity));
  const topProducts = Object.entries(productCounts).sort(([, a], [, b]) => b - a).slice(0, 3);
  
  const netSales = data.kpis.todaySales;
  const hours = Array.from({ length: 11 }, (_, i) => i + 11);
  const hourly = hours.map((h) => ({
    hour: h,
    count: todayOrders.reduce((s, o) => {
      const pk = Number(new Date(o.orderDate).toLocaleTimeString("en-PK", { timeZone: "Asia/Karachi", hour: "numeric", hour12: false }));
      return pk === h ? s + o.items.reduce((a, i) => a + i.quantity, 0) : s;
    }, 0),
  }));
  const maxHour = Math.max(1, ...hourly.map((h) => h.count));
  const methods = ["CARD", "CASH", "BANK_TRANSFER", "OTHER"] as const;
  const methodLabels: Record<string, string> = { CARD: "Card", CASH: "Cash", BANK_TRANSFER: "Transfer", OTHER: "Wallet" };
  const paymentRows = methods.map((m) => ({
    key: m,
    label: methodLabels[m],
    amount: todayOrders.filter((o) => o.paymentMethod === m && o.status === "COMPLETED").reduce((s, o) => s + o.total, 0),
  }));
  const paymentTotal = Math.max(1, paymentRows.reduce((s, r) => s + r.amount, 0));
  const lastSync = data.recentOrders[0]?.orderDate ? PKT(new Date(data.recentOrders[0].orderDate)) : "—";

  const metrics = [
    { label: "Drinks sold today", value: String(drinksSold), icon: CupSoda, href: "/reports" },
    { label: "Net sales today", value: formatCurrency(netSales), icon: CircleDollarSign, href: "/reports" },
    { label: "Order Refund", value: String(refunds), icon: RotateCcw, href: "/orders?status=ORDER_REFUND" },
    { label: "Returned", value: String(returned), icon: Undo2, href: "/orders?status=RETURNED" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex min-h-[48px] flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.034em] text-[#31211a]">Today</h1>
          <p className="text-xs text-[#70584c]">{PKT_DATE(new Date())} · Pakistan time</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full bg-[#e5f3df] px-2.5 py-1 text-xs font-medium text-[#205d3a]">Last synced {lastSync} PKT</span>
          <span className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#b28c79] bg-[#fffbf7] px-3 text-sm font-medium text-[#31211a]">Regular sales</span>
          <NotificationsButton />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {metrics.map(({ label, value, icon: Icon, href }) => (
          <Link
            key={label}
            href={href}
            className="flex min-h-[96px] items-center gap-3 rounded-[12px] border border-[#e6cfc0] bg-[#fffbf7] p-[14px] transition-colors hover:border-[#c45a3a]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-[#fbe7d8] text-[#a83f21]">
              <Icon className="h-[22px] w-[22px]" />
            </span>
            <span>
              <span className="block text-sm font-medium text-[#70584c]">{label}</span>
              <span className="mt-0.5 block text-[28px] font-semibold leading-[34px] tracking-[-0.035em] tabular-nums text-[#31211a]">{value}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[3fr_2fr]">
        <section className="rounded-[12px] border border-[#e6cfc0] bg-[#fffbf7] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.025em] text-[#31211a]">Drinks sold by hour</h2>
            <small className="text-xs text-[#70584c]">Today · PKT</small>
          </div>
          <div className="mt-3 flex h-[162px] items-end gap-2 border-b border-[#ebdacf] bg-[repeating-linear-gradient(to_bottom,transparent_0_39px,#ebdacf_39px_40px)] px-2">
            {hourly.map(({ hour, count }) => (
              <div key={hour} className="relative flex h-full flex-1 flex-col items-center justify-end">
                <b className="mb-0.5 text-xs font-semibold tabular-nums text-[#31211a]">{count || ""}</b>
                <div className="w-[68%] rounded-t-[4px] bg-[#bb5833]" style={{ height: `${(count / maxHour) * 100}%` }} />
                <small className="absolute -bottom-[21px] text-[11px] text-[#70584c]">{hour === 11 ? "11am" : hour === 12 ? "12pm" : `${hour - 12}pm`}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[12px] border border-[#e6cfc0] bg-[#fffbf7] p-4">
          <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.025em] text-[#31211a]">Top 3 products</h2>
          <div className="mt-3 space-y-3">
            {topProducts.length === 0 && <p className="py-4 text-center text-sm text-[#a3897b]">No sales yet</p>}
            {topProducts.map(([name, count], i) => (
              <div key={name} className="flex justify-between text-sm">
                <span className="text-[#70584c]">{i + 1}. {name}</span>
                <span className="font-semibold text-[#31211a]">{count} sold</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="rounded-[12px] border border-[#e6cfc0] bg-[#fffbf7] p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.025em] text-[#31211a]">Recent orders</h2>
          <Link href="/orders" className="inline-flex items-center gap-1 text-sm font-medium text-[#a83f21] hover:underline">All orders <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#fbe7d8] text-left text-[13px] font-medium text-[#31211a]">
                {["Slip", "Cup name", "Items", "Recorded", "Method", "Amount"].map((h, i) => (
                  <th key={h} className={`h-9 px-2.5 ${i === 5 ? "text-right" : ""}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.recentOrders.slice(0, 6).map((o) => {
                const cup = /Cup:\s*([^|]+)/.exec(o.notes ?? "")?.[1]?.trim() || o.customer?.name || "Walk-in";
                return (
                  <tr key={o.id} className="border-b border-[#e6cfc0] last:border-0">
                    <td className="h-11 px-2.5"><Link href={`/orders/${o.id}`} className="font-semibold text-[#a83f21] hover:underline">#{o.orderNumber}</Link></td>
                    <td className="h-11 px-2.5 text-[#31211a]">{cup}</td>
                    <td className="h-11 px-2.5 text-[#70584c]">{o.items.reduce((s, i) => s + i.quantity, 0)} drinks</td>
                    <td className="h-11 px-2.5 text-[#70584c]">{PKT(new Date(o.orderDate))} PKT</td>
                    <td className="h-11 px-2.5 text-[#70584c]">{o.paymentMethod ? o.paymentMethod.split("_")[0].toLowerCase() : "—"}</td>
                    <td className="h-11 px-2.5 text-right font-semibold tabular-nums text-[#31211a]">{formatCurrency(o.total)}</td>
                  </tr>
                );
              })}
              {data.recentOrders.length === 0 && (
                <tr><td colSpan={6} className="py-10 text-center text-[#70584c]">No orders yet. Take the first order at the counter.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
