"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { ReportsData } from "@/lib/reports";

const HEADER_COLOR: [number, number, number] = [184, 134, 11]; // #b8860b
const ACCENT_COLOR: [number, number, number] = [212, 162, 76]; // #d4a24c
const LIGHT_BG: [number, number, number] = [255, 251, 235]; // warm cream

function money(n: number) {
  return Number(n || 0).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function addBranding(doc: jsPDF, title: string, rangeLabel: string) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...HEADER_COLOR);
  doc.text("ICED TEA HOUSE", 14, 18);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(title, 14, 25);

  doc.setFontSize(9);
  doc.setTextColor(130, 130, 130);
  doc.text(rangeLabel, 14, 30);

  doc.setDrawColor(...ACCENT_COLOR);
  doc.setLineWidth(0.5);
  doc.line(14, 33, 196, 33);

  return 37; // Y position after header
}

function addCurrencyRow(doc: jsPDF, y: number, label: string, value: string) {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(60, 60, 60);
  doc.text(label, 14, y);
  doc.setFont("helvetica", "bold");
  doc.text(value, 120, y);
  return y + 6;
}

function lastTableY(doc: jsPDF) {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 0;
}

export function exportReportToPdf(data: ReportsData, tab: string, rangeLabel: string) {
  const doc = new jsPDF();
  const { salesReport, dailyReport, profitReport, productPerformance, inventoryReport, expenseReport, purchaseReport, customerReport, financialReport } = data;

  switch (tab) {
    case "daily": {
      const y = addBranding(doc, "Daily Sales Report", rangeLabel);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Orders by Status", 14, y);
      autoTable(doc, {
        startY: y + 4,
        head: [["Status", "Orders", "Value"]],
        body: dailyReport.statusSummary.map((s) => [s.status, String(s.count), money(s.total)]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });

      let nextY = lastTableY(doc) + 8;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Orders by Day & Status", 14, nextY);
      autoTable(doc, {
        startY: nextY + 4,
        head: [["Day", "Pend", "Conf", "Prep", "Ready", "Done", "Canc", "Total", "Sales"]],
        body: dailyReport.rows.map((d) => [d.label, String(d.pending), String(d.confirmed), String(d.preparing), String(d.ready), String(d.completed), String(d.cancelled), String(d.totalOrders), money(d.sales)]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });

      nextY = lastTableY(doc) + 8;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Order List", 14, nextY);
      autoTable(doc, {
        startY: nextY + 4,
        head: [["Order", "Date", "Customer", "Items", "Total", "Payment", "Status"]],
        body: dailyReport.orders.map((o) => [o.orderNumber, new Date(o.date).toLocaleString(), o.customer, String(o.itemCount), money(o.total), o.paymentStatus, o.status]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 8 },
      });
      break;
    }

    case "sales": {
      const y = addBranding(doc, "Sales Report", rangeLabel);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Summary", 14, y);
      y += 7;
      y = addCurrencyRow(doc, y, "Gross Revenue", money(salesReport.revenue));
      y = addCurrencyRow(doc, y, "Net Sales", money(salesReport.netSales));
      y = addCurrencyRow(doc, y, "Refunds", money(salesReport.refunds));
      y += 6;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Daily Performance", 14, y);
      y += 4;

      autoTable(doc, {
        startY: y,
        head: [["Day", "Orders", "Sales", "Profit"]],
        body: salesReport.salesByDay.map((d) => [d.label, String(d.orders), money(d.sales), money(d.profit)]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });

      y = lastTableY(doc) + 8;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Revenue by Product", 14, y);
      y += 4;

      autoTable(doc, {
        startY: y,
        head: [["Product", "Units", "Revenue", "Profit"]],
        body: salesReport.productPerformance.map((p) => [p.name, String(p.units), money(p.revenue), money(p.profit)]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });
      break;
    }

    case "profit": {
      const y = addBranding(doc, "Profit Report", rangeLabel);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Profit Breakdown", 14, y);
      y += 7;
      y = addCurrencyRow(doc, y, "Revenue", money(profitReport.revenue));
      y = addCurrencyRow(doc, y, "Cost of Goods Sold", money(profitReport.cogs));
      y = addCurrencyRow(doc, y, "Gross Profit", money(profitReport.grossProfit));
      y = addCurrencyRow(doc, y, "Operating Expenses", money(profitReport.expenses));
      y += 2;

      doc.setDrawColor(...ACCENT_COLOR);
      doc.setLineWidth(0.3);
      doc.line(14, y, 120, y);
      y += 5;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(...HEADER_COLOR);
      doc.text(`Net Profit: ${money(profitReport.netProfit)}`, 14, y);
      y += 8;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text(`Net Margin: ${profitReport.margin}%`, 14, y);
      break;
    }

    case "products": {
      const y = addBranding(doc, "Product Performance", rangeLabel);

      autoTable(doc, {
        startY: y,
        head: [["Product", "Units", "Avg Price", "Revenue", "Profit", "Margin"]],
        body: productPerformance.map((p) => [
          p.name,
          String(p.units),
          money(p.avgPrice),
          money(p.revenue),
          money(p.profit),
          `${p.margin}%`,
        ]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });
      break;
    }

    case "inventory": {
      const y = addBranding(doc, "Inventory Report", rangeLabel);

      autoTable(doc, {
        startY: y,
        head: [["Product", "Incoming", "Outgoing", "Net Movement"]],
        body: inventoryReport.rows.map((r) => [r.name, `+${r.in}`, `-${r.out}`, String(r.in - r.out)]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });
      break;
    }

    case "expenses": {
      const y = addBranding(doc, "Expense Report", rangeLabel);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(60, 60, 60);
      doc.text(`${expenseReport.count} expenses - Total: ${money(expenseReport.total)}`, 14, y);
      y += 6;

      autoTable(doc, {
        startY: y,
        head: [["Category", "Amount", "% of Total"]],
        body: expenseReport.rows.map((r) => {
          const pct = expenseReport.total > 0 ? ((r.amount / expenseReport.total) * 100).toFixed(1) : "0";
          return [r.category, money(r.amount), `${pct}%`];
        }),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });
      break;
    }

    case "purchases": {
      const y = addBranding(doc, "Purchase Report", rangeLabel);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(60, 60, 60);
      doc.text(`${purchaseReport.count} purchases - Total: ${money(purchaseReport.total)}`, 14, y);
      y += 6;

      autoTable(doc, {
        startY: y,
        head: [["Purchase #", "Supplier", "Units", "Total", "Status"]],
        body: purchaseReport.rows.map((p) => [p.purchaseNumber, p.supplier, String(p.itemCount), money(p.totalCost), p.status]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });
      break;
    }

    case "customers": {
      const y = addBranding(doc, "Customer Report", rangeLabel);

      autoTable(doc, {
        startY: y,
        head: [["Customer", "Orders", "Total Spent"]],
        body: customerReport.map((c) => [c.name, String(c.orders), money(c.spent)]),
        headStyles: { fillColor: HEADER_COLOR, textColor: [255, 255, 255], fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        styles: { fontSize: 9 },
      });
      break;
    }

    case "financial": {
      const y = addBranding(doc, "Financial Report", rangeLabel);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...HEADER_COLOR);
      doc.text("Financial Summary", 14, y);
      y += 7;
      y = addCurrencyRow(doc, y, "Revenue", money(financialReport.revenue));
      y = addCurrencyRow(doc, y, "Refunds", money(financialReport.refunds));
      y = addCurrencyRow(doc, y, "Net Sales", money(financialReport.netSales));
      y = addCurrencyRow(doc, y, "Cost of Goods Sold", money(financialReport.cogs));
      y = addCurrencyRow(doc, y, "Gross Profit", money(financialReport.grossProfit));
      y = addCurrencyRow(doc, y, "Operating Expenses", money(financialReport.expensesTotal));
      y = addCurrencyRow(doc, y, "Purchases", money(financialReport.purchasesTotal));
      y += 2;

      doc.setDrawColor(...ACCENT_COLOR);
      doc.setLineWidth(0.3);
      doc.line(14, y, 120, y);
      y += 5;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(...HEADER_COLOR);
      doc.text(`Net Profit: ${money(financialReport.netProfit)}`, 14, y);
      break;
    }

    default: {
      const y = addBranding(doc, "Report", rangeLabel);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text("Select a report tab to view data.", 14, y);
    }
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(160, 160, 160);
    doc.text(`Iced Tea House · Page ${i} of ${pageCount}`, 14, 287);
    doc.text(`Generated ${new Date().toLocaleDateString()}`, 196, 287, { align: "right" });
  }

  doc.save(`iced-tea-house-${tab}-report.pdf`);
}
