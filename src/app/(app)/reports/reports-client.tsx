"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download, Loader2, FileDown } from "lucide-react";
import { formatCurrency, formatNumber, formatDateTime, cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { exportReportToPdf } from "@/lib/pdf-export";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { ReportsData } from "@/lib/reports";

const ranges = [
  { key: "today", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "lastMonth", label: "Last Month" },
  { key: "custom", label: "Custom" },
];

const statusBadgeVariant: Record<string, "success" | "warning" | "secondary" | "neutral"> = {
  PENDING: "warning",
  CONFIRMED: "secondary",
  PREPARING: "secondary",
  READY: "success",
  COMPLETED: "success",
  CANCELLED: "neutral",
};

export function ReportsClient({ data, activeRange }: { data: ReportsData; activeRange: string }) {
  const [tab, setTab] = useState("daily");
  const [exporting, setExporting] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const getCsv = (rows: Record<string, any>[], filename: string) => {
    if (!rows.length) {
      toast.error("Nothing to export for this report");
      return;
    }
    const header = Object.keys(rows[0]).join(",");
    const body = rows.map((r) =>
      Object.values(r)
        .map((v) => (typeof v === "string" && v.includes(",") ? `"${v.replaceAll('"', '""')}"` : String(v)))
        .join(",")
    );
    const blob = new Blob([[header, ...body].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${filename} exported`);
  };

  const rangeLabel = ranges.find((r) => r.key === activeRange)?.label ?? "Report";

  const downloadPdf = () => {
    setExporting(true);
    try {
      exportReportToPdf(data, tab, rangeLabel);
    } finally {
      setExporting(false);
    }
  };

  const { summary, salesReport, dailyReport, profitReport, productPerformance, inventoryReport, expenseReport, purchaseReport, customerReport, financialReport } = data;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#f7ede3] p-1">
          {ranges.map((r) => (
            <a
              key={r.key}
              href={r.key === "custom" ? `/reports?range=custom` : `/reports?range=${r.key}`}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium transition-all",
                activeRange === r.key ? "bg-white text-[#31211a] shadow-sm" : "text-[#806a5f] hover:text-[#5a4339]"
              )}
            >
              {r.label}
            </a>
          ))}
        </div>
        {activeRange === "custom" && (
          <div className="flex items-center gap-2">
            <Input type="datetime-local" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40 text-xs" />
            <Input type="datetime-local" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40 text-xs" />
            <Button size="sm" onClick={() => window.location.href = `/reports?range=custom&from=${fromDate}&to=${toDate}`}>Apply</Button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={downloadPdf} disabled={exporting}>
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            PDF
          </Button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard label="Orders" value={formatNumber(summary.orderCount)} />
        <SummaryCard label="Units Sold" value={formatNumber(summary.unitCount)} />
        <SummaryCard label="Customers" value={formatNumber(summary.customerCount)} />
        <SummaryCard label="Avg Order Value" value={formatCurrency(summary.avgOrderValue)} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList variant="underline" className="mb-4 flex-wrap">
          <TabsTrigger value="daily" variant="underline">Daily</TabsTrigger>
          <TabsTrigger value="sales" variant="underline">Sales</TabsTrigger>
          <TabsTrigger value="profit" variant="underline">Profit</TabsTrigger>
          <TabsTrigger value="products" variant="underline">Products</TabsTrigger>
          <TabsTrigger value="inventory" variant="underline">Inventory</TabsTrigger>
          <TabsTrigger value="expenses" variant="underline">Expenses</TabsTrigger>
          <TabsTrigger value="purchases" variant="underline">Purchases</TabsTrigger>
          <TabsTrigger value="customers" variant="underline">Customers</TabsTrigger>
          <TabsTrigger value="financial" variant="underline">Financial</TabsTrigger>
        </TabsList>

        <TabsContent value="daily">
          <ReportCard
            title="Daily Sales Report"
            description={`${formatNumber(dailyReport.totalOrders)} orders in this period, all statuses`}
            action={<CSVButton onClick={() => getCsv(dailyReport.orders.map((o) => ({ order: o.orderNumber, date: formatDateTime(o.date), customer: o.customer, type: o.type, items: o.itemCount, total: o.total, payment: o.paymentStatus, status: o.status })), "daily-report")} />}
          >
            <div className="mb-6 grid grid-cols-3 gap-3 sm:grid-cols-6">
              {dailyReport.statusSummary.map((s) => (
                <div key={s.status} className="rounded-xl border border-[#e6cfc0] bg-white p-3 text-center">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#a3897b]">{s.status.toLowerCase()}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-[#31211a]">{s.count}</p>
                  <p className="text-[11px] tabular-nums text-[#806a5f]">{formatCurrency(s.total)}</p>
                </div>
              ))}
            </div>

            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#a3897b]">Orders by day &amp; status</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Day</TableHead>
                  <TableHead className="text-center">Pending</TableHead>
                  <TableHead className="text-center">Confirmed</TableHead>
                  <TableHead className="text-center">Preparing</TableHead>
                  <TableHead className="text-center">Ready</TableHead>
                  <TableHead className="text-center">Completed</TableHead>
                  <TableHead className="text-center">Cancelled</TableHead>
                  <TableHead className="text-center">Total</TableHead>
                  <TableHead className="text-right">Sales</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dailyReport.rows.map((d) => (
                  <TableRow key={d.date}>
                    <TableCell className="font-medium text-[#5a4339]">{d.label}</TableCell>
                    <TableCell className="text-center tabular-nums">{d.pending}</TableCell>
                    <TableCell className="text-center tabular-nums">{d.confirmed}</TableCell>
                    <TableCell className="text-center tabular-nums">{d.preparing}</TableCell>
                    <TableCell className="text-center tabular-nums">{d.ready}</TableCell>
                    <TableCell className="text-center tabular-nums">{d.completed}</TableCell>
                    <TableCell className="text-center tabular-nums">{d.cancelled}</TableCell>
                    <TableCell className="text-center font-semibold tabular-nums text-[#3d2b23]">{d.totalOrders}</TableCell>
                    <TableCell className="text-right tabular-nums text-[#a83f21]">{formatCurrency(d.sales)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <p className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-[#a3897b]">Order list</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-center">Items</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dailyReport.orders.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="py-10 text-center text-[#a3897b]">No orders in this period</TableCell></TableRow>
                )}
                {dailyReport.orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-medium text-[#3d2b23]">{o.orderNumber}</TableCell>
                    <TableCell className="text-xs text-[#806a5f]">{formatDateTime(o.date)}</TableCell>
                    <TableCell className="text-[#70584c]">{o.customer}</TableCell>
                    <TableCell className="text-xs text-[#806a5f]">{o.type.replace(/_/g, " ").toLowerCase()}</TableCell>
                    <TableCell className="text-center tabular-nums">{o.itemCount}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(o.total)}</TableCell>
                    <TableCell>
                      <Badge variant={o.paymentStatus === "PAID" ? "success" : o.paymentStatus === "PARTIALLY_PAID" ? "warning" : "neutral"}>{o.paymentStatus.toLowerCase()}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadgeVariant[o.status] ?? "secondary"}>{o.status.toLowerCase()}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ReportCard>
        </TabsContent>

        <TabsContent value="sales">
          <ReportCard
            title="Sales Report"
            description={`${formatCurrency(salesReport.revenue)} gross · ${formatCurrency(salesReport.netSales)} net after ${formatCurrency(salesReport.refunds)} refunds`}
            action={<CSVButton onClick={() => getCsv(salesReport.productPerformance.map((p) => ({ product: p.name, units: p.units, revenue: p.revenue, profit: p.profit })), "sales-report")} />}
          >
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="mb-2 space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#a3897b]">Daily performance</p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Day</TableHead>
                      <TableHead className="text-center">Orders</TableHead>
                      <TableHead className="text-right">Sales</TableHead>
                      <TableHead className="text-right">Profit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {salesReport.salesByDay.map((d) => (
                      <TableRow key={d.label}>
                        <TableCell className="font-medium text-[#5a4339]">{d.label}</TableCell>
                        <TableCell className="text-center">{d.orders}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrency(d.sales)}</TableCell>
                        <TableCell className="text-right tabular-nums text-[#a83f21]">{formatCurrency(d.profit)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#a3897b]">Revenue by product</p>
                <div className="space-y-1.5 rounded-lg border border-[#f7ede3] p-3">
                  {salesReport.productPerformance.slice(0, 10).map((p, i) => {
                    const pct = salesReport.netSales > 0 ? (p.revenue / salesReport.netSales) * 100 : 0;
                    return (
                      <div key={p.name}>
                        <div className="flex items-center justify-between text-sm">
                          <span className="truncate text-[#5a4339]">{p.name}</span>
                          <span className="font-medium tabular-nums text-[#3d2b23]">{formatCurrency(p.revenue)} <span className="text-xs text-[#a3897b]">({pct.toFixed(0)}%)</span></span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[#f7ede3]">
                          <div className="h-full bg-[#a83f21]" style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </ReportCard>
        </TabsContent>

        <TabsContent value="profit">
          <ReportCard
            title="Profit Report"
            description={`Net margin ${profitReport.margin}%`}
            action={<CSVButton onClick={() => getCsv([{ revenue: profitReport.revenue, cogs: profitReport.cogs, grossProfit: profitReport.grossProfit, expenses: profitReport.expenses, netProfit: profitReport.netProfit }], "profit-report")} />}
          >
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <MetricBox label="Revenue" value={formatCurrency(profitReport.revenue)} color="text-[#a83f21]" />
              <MetricBox label="COGS" value={formatCurrency(profitReport.cogs)} color="text-[#5a4339]" />
              <MetricBox label="Gross Profit" value={formatCurrency(profitReport.grossProfit)} color="text-[#8a4b3b]" />
              <MetricBox label="Operating Expenses" value={formatCurrency(profitReport.expenses)} color="text-[#992f27]" />
              <MetricBox label="Net Profit" value={formatCurrency(profitReport.netProfit)} color={profitReport.netProfit >= 0 ? "text-[#a83f21]" : "text-[#992f27]"} />
            </div>
            <div className="mt-4 rounded-xl bg-[#fbf5ee] p-4 text-sm text-[#70584c]">
              <p className="font-semibold text-[#3d2b23]">How it's calculated</p>
              <p className="mt-1">Revenue {formatCurrency(profitReport.revenue)} - COGS {formatCurrency(profitReport.cogs)} = Gross Profit {formatCurrency(profitReport.grossProfit)}</p>
              <p>Gross Profit - Expenses {formatCurrency(profitReport.expenses)} = <b>Net Profit {formatCurrency(profitReport.netProfit)}</b></p>
            </div>
          </ReportCard>
        </TabsContent>

        <TabsContent value="products">
          <ReportCard
            title="Product Performance"
            description="Which products drive your business"
            action={<CSVButton onClick={() => getCsv(productPerformance.map((p) => ({ product: p.name, units: p.units, revenue: p.revenue, profit: p.profit, margin: p.margin })), "product-performance")} />}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-center">Units Sold</TableHead>
                  <TableHead className="text-right">Avg Price</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Profit</TableHead>
                  <TableHead className="text-right">Margin</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {productPerformance.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-10 text-center text-[#a3897b]">No sales in this period</TableCell></TableRow>
                )}
                {productPerformance.map((p) => (
                  <TableRow key={p.name}>
                    <TableCell className="font-medium text-[#3d2b23]">{p.name}</TableCell>
                    <TableCell className="text-center">{formatNumber(p.units)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(p.avgPrice)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(p.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums text-[#a83f21]">{formatCurrency(p.profit)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant={p.margin >= 50 ? "success" : p.margin >= 30 ? "secondary" : "warning"}>{p.margin}%</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ReportCard>
        </TabsContent>

        <TabsContent value="inventory">
          <ReportCard
            title="Inventory Report"
            description={`${inventoryReport.lowStock.length} low · ${inventoryReport.outOfStock.length} out of stock`}
            action={<CSVButton onClick={() => getCsv(inventoryReport.rows.map((r) => ({ product: r.name, incoming: r.in, outgoing: r.out })), "inventory-report")} />}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Incoming</TableHead>
                  <TableHead className="text-right">Outgoing</TableHead>
                  <TableHead className="text-right">Net Movement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventoryReport.rows.map((r) => (
                  <TableRow key={r.name}>
                    <TableCell className="font-medium text-[#3d2b23]">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums text-[#a83f21]">+{formatNumber(r.in)}</TableCell>
                    <TableCell className="text-right tabular-nums text-[#992f27]">-{formatNumber(r.out)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatNumber(r.in - r.out)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ReportCard>
        </TabsContent>

        <TabsContent value="expenses">
          <ReportCard
            title="Expense Report"
            description={`${expenseReport.count} expenses · ${formatCurrency(expenseReport.total)} total`}
            action={<CSVButton onClick={() => getCsv(expenseReport.rows.map((r) => ({ category: r.category, amount: r.amount })), "expense-report")} />}
          >
            {expenseReport.rows.length === 0 ? (
              <p className="py-10 text-center text-[#a3897b]">No expenses in this period</p>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#a3897b]">By category</p>
                  <div className="space-y-2">
                    {expenseReport.rows.map((r) => {
                      const pct = expenseReport.total > 0 ? (r.amount / expenseReport.total) * 100 : 0;
                      return (
                        <div key={r.category}>
                          <div className="flex justify-between text-sm">
                            <span className="text-[#5a4339]">{r.category}</span>
                            <span className="font-medium tabular-nums">{formatCurrency(r.amount)} ({pct.toFixed(0)}%)</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-[#f7ede3]">
                            <div className="h-full rounded-full bg-[#992f27]" style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="rounded-xl bg-[#fbf5ee] p-5">
                  <p className="text-sm font-semibold text-[#3d2b23]">Biggest expense</p>
                  {expenseReport.rows[0] ? (
                    <>
                      <p className="mt-1 text-2xl font-bold text-[#31211a]">{expenseReport.rows[0].category}</p>
                      <p className="text-[#806a5f]">{formatCurrency(expenseReport.rows[0].amount)}</p>
                    </>
                  ) : (
                    <p className="mt-1 text-[#806a5f]">No data</p>
                  )}
                </div>
              </div>
            )}
          </ReportCard>
        </TabsContent>

        <TabsContent value="purchases">
          <ReportCard
            title="Purchase Report"
            description={`${purchaseReport.count} purchases · ${formatCurrency(purchaseReport.total)} total`}
            action={<CSVButton onClick={() => getCsv(purchaseReport.rows.map((r) => ({ purchase: r.purchaseNumber, supplier: r.supplier, units: r.itemCount, total: r.totalCost, status: r.status })), "purchase-report")} />}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Purchase</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="text-center">Units</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchaseReport.rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium text-[#3d2b23]">{p.purchaseNumber}</TableCell>
                    <TableCell className="text-[#70584c]">{p.supplier}</TableCell>
                    <TableCell className="text-center">{formatNumber(p.itemCount)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(p.totalCost)}</TableCell>
                    <TableCell>
                      <Badge variant={p.status === "RECEIVED" ? "success" : p.status === "PENDING" ? "warning" : "neutral"}>{p.status.toLowerCase()}</Badge>
                    </TableCell>
                    <TableCell className="text-right text-xs text-[#806a5f]">{formatDateTime(p.date)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ReportCard>
        </TabsContent>

        <TabsContent value="customers">
          <ReportCard
            title="Customer Report"
            description="Your most valuable customers"
            action={<CSVButton onClick={() => getCsv(customerReport.map((r) => ({ customer: r.name, orders: r.orders, spent: r.spent })), "customer-report")} />}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-center">Orders</TableHead>
                  <TableHead className="text-right">Total Spent</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customerReport.length === 0 && (
                  <TableRow><TableCell colSpan={3} className="py-10 text-center text-[#a3897b]">No customer activity in this period</TableCell></TableRow>
                )}
                {customerReport.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium text-[#3d2b23]">{c.name}</TableCell>
                    <TableCell className="text-center">{c.orders}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatCurrency(c.spent)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ReportCard>
        </TabsContent>

        <TabsContent value="financial">
          <ReportCard
            title="Financial Report"
            description="Complete financial picture for this period"
            action={<CSVButton onClick={() => getCsv([financialReport], "financial-report")} />}
          >
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              <MetricBox label="Revenue" value={formatCurrency(financialReport.revenue)} color="text-[#a83f21]" />
              <MetricBox label="Refunds" value={formatCurrency(financialReport.refunds)} color="text-[#992f27]" />
              <MetricBox label="Net Sales" value={formatCurrency(financialReport.netSales)} color="text-[#3d2b23]" />
              <MetricBox label="COGS" value={formatCurrency(financialReport.cogs)} color="text-[#70584c]" />
              <MetricBox label="Gross Profit" value={formatCurrency(financialReport.grossProfit)} color="text-[#8a4b3b]" />
              <MetricBox label="Expenses" value={formatCurrency(financialReport.expensesTotal)} color="text-[#992f27]" />
              <MetricBox label="Purchases" value={formatCurrency(financialReport.purchasesTotal)} color="text-[#205d3a]" />
              <MetricBox label="Net Profit" value={formatCurrency(financialReport.netProfit)} color={financialReport.netProfit >= 0 ? "text-[#a83f21]" : "text-[#992f27]"} />
            </div>
          </ReportCard>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ReportCard({ title, description, action, children }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function CSVButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <Download className="h-3.5 w-3.5" /> CSV
    </Button>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#e6cfc0] bg-white p-4">
      <p className="text-xs font-medium text-[#806a5f]">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-[#31211a]">{value}</p>
    </div>
  );
}

function MetricBox({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-xl border border-[#e6cfc0] bg-white p-4">
      <p className="text-xs font-medium text-[#806a5f]">{label}</p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}