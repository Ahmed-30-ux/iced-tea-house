import { redirect } from "next/navigation";
import nextDynamic from "next/dynamic";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFinancialMetrics, getRange, getAccountsStatus, getLedger } from "@/lib/analytics";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { TransactionTypeBadge } from "@/components/ui/status";
import { getArchivedSections } from "@/lib/archive-settings";

const FinanceClient = nextDynamic(
  () => import("./finance-client").then((m) => ({ default: m.FinanceClient })),
  { loading: () => <div className="h-[400px] animate-pulse rounded-xl bg-[#f7ede3]" /> }
);

export const dynamic = "force-dynamic";

export const metadata = { title: "Finance - Iced Tea House" };

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "STAFF") redirect("/orders/new");
  const sp = await searchParams;
  if (!session?.businessId) return null;

  const rangeKey = sp.range ?? "month";
  const range = getRange(rangeKey);
  const [metrics, accounts, business, eventDays] = await Promise.all([
    getFinancialMetrics(session.businessId, range),
    getAccountsStatus(session.businessId),
    prisma.business.findUnique({ where: { id: session.businessId }, select: { settings: true } }),
    prisma.eventDay.findMany({
      where: { event: { businessId: session.businessId } },
      include: {
        orders: { where: { status: "COMPLETED" }, select: { total: true, grossProfit: true } },
        expenses: { select: { amount: true } },
      },
    }),
  ]);
  const archivedSections = getArchivedSections(business?.settings);
  const eventSales = eventDays.reduce((sum, day) => sum + day.orders.reduce((daySum, order) => daySum + order.total, 0), 0);
  const eventExpenses = eventDays.reduce((sum, day) => sum + day.expenses.reduce((daySum, expense) => daySum + expense.amount, 0), 0);
  const eventGrossProfit = eventDays.reduce((sum, day) => sum + day.orders.reduce((daySum, order) => daySum + order.grossProfit, 0), 0);

  const ledger = await getLedger(session.businessId);
  const relevantLedger = ledger.filter((transaction) => {
    const isEventExpense = transaction.type === "EXPENSE" && (transaction.category ?? "").startsWith("Event · ");
    if (!archivedSections.expensesEnabled && transaction.type === "EXPENSE" && !isEventExpense) return false;
    if (!archivedSections.stockAndPurchasesEnabled && transaction.type === "PURCHASE") return false;
    return true;
  });
  let visibleBalance = 0;
  const visibleLedger = relevantLedger.map((transaction) => {
    visibleBalance = Math.round((visibleBalance + transaction.moneyIn - transaction.moneyOut) * 100) / 100;
    return { ...transaction, balance: visibleBalance };
  });

  const cards = [
    { label: "Total Revenue", value: metrics.netSales, color: "text-[#a83f21]", sub: `${metrics.orderCount} orders` },
    { label: "COGS", value: metrics.cogs, color: "text-[#5a4339]", sub: `${formatCurrency(metrics.grossProfit)} gross profit` },
    { label: "Gross Profit", value: metrics.grossProfit, color: "text-[#8a4b3b]" },
    ...(archivedSections.expensesEnabled ? [{ label: "Operating Expenses", value: metrics.expenses, color: "text-[#992f27]" }] : []),
    { label: "Net Profit", value: metrics.netProfit, color: metrics.netProfit >= 0 ? "text-[#a83f21]" : "text-[#992f27]" },
  ];

  return (
    <div>
      <PageHeader title="Finance" description={`Business performance · ${range.from.toLocaleDateString()} — ${range.to.toLocaleDateString()}`}>
        <FinanceRangeSwitch active={rangeKey} />
      </PageHeader>

      <div className="stagger mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-[#e6cfc0] bg-white p-4">
            <p className="text-xs font-medium text-[#806a5f]">{c.label}</p>
            <p className={`mt-1 text-xl font-bold tabular-nums tracking-tight ${c.color}`}>{formatCurrency(c.value)}</p>
            {c.sub && <p className="mt-0.5 text-[11px] text-[#a3897b]">{c.sub}</p>}
          </div>
        ))}
      </div>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-[#5a4339]">Event performance · all events</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: "Event sales", value: eventSales, color: "text-[#a83f21]" },
            { label: "Event expenses", value: eventExpenses, color: "text-[#992f27]" },
            { label: "Event profit after expenses", value: eventGrossProfit - eventExpenses, color: eventGrossProfit >= eventExpenses ? "text-[#205d3a]" : "text-[#992f27]" },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-[#e6cfc0] bg-white p-4">
              <p className="text-xs font-medium text-[#806a5f]">{metric.label}</p>
              <p className={`mt-1 text-xl font-bold tabular-nums ${metric.color}`}>{formatCurrency(metric.value)}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#e8b49a] bg-[#fbe7d8]/60 p-4">
          <p className="text-xs font-medium text-[#772b18]">Cash In</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#5c2314]">+{formatCurrency(metrics.cashIn)}</p>
        </div>
        <div className="rounded-xl border border-[#f0c2aa] bg-[#fde8e3]/60 p-4">
          <p className="text-xs font-medium text-[#7d241e]">Cash Out</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#992f27]">-{formatCurrency(metrics.cashOut)}</p>
        </div>
        <div className="rounded-xl border border-[#e8b49a] bg-[#fbe7d8]/60 p-4">
          <p className="text-xs font-medium text-[#a83f21]">Accounts Receivable</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#772b18]">{formatCurrency(accounts.accountsReceivable)}</p>
          <p className="text-[11px] text-[#a83f21]">{accounts.countReceivable} unpaid orders</p>
        </div>
        {archivedSections.stockAndPurchasesEnabled && <div className="rounded-xl border border-[#e6cfc0] bg-[#eef5f0]/60 p-4">
          <p className="text-xs font-medium text-[#205d3a]">Accounts Payable</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#205d3a]">{formatCurrency(accounts.accountsPayable)}</p>
          <p className="text-[11px] text-[#205d3a]">{accounts.countPayable} unpaid purchases</p>
        </div>}
      </div>

      <div className="mb-6 flex items-center justify-between rounded-xl border border-[#e6cfc0] bg-white px-5 py-4">
        <div>
          <p className="text-sm font-medium text-[#806a5f]">Running Cash / Bank Balance</p>
          <p className="text-2xl font-bold tabular-nums text-[#31211a]">{formatCurrency(visibleBalance)}</p>
        </div>
        <p className="text-xs text-[#a3897b]">Latest balance across all ledger entries</p>
      </div>

      <FinanceClient
        businessId={session.businessId}
        initialBalance={visibleBalance}
        initialLedger={visibleLedger.map((t) => ({ ...t, date: t.date.toISOString() }))}
        showExpenses={archivedSections.expensesEnabled}
        showPurchases={archivedSections.stockAndPurchasesEnabled}
      />
    </div>
  );
}

function FinanceRangeSwitch({ active }: { active: string }) {
  const ranges = [
    { key: "7d", label: "7 Days" },
    { key: "month", label: "This Month" },
    { key: "3m", label: "3 Months" },
    { key: "year", label: "This Year" },
  ];
  return (
    <div className="inline-flex items-center gap-1 rounded-lg bg-[#f7ede3] p-1">
      {ranges.map((r) => (
        <a
          key={r.key}
          href={`/finance?range=${r.key}`}
          className={`rounded-md px-3 py-1 text-xs font-medium transition-all ${active === r.key ? "bg-white text-[#31211a] shadow-sm" : "text-[#806a5f] hover:text-[#5a4339]"}`}
        >
          {r.label}
        </a>
      ))}
    </div>
  );
}
