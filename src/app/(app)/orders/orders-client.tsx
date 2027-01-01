"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { printReceiptWindow, escapeHtml } from "@/lib/print";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/ui/status";
import { SearchInput } from "@/components/ui/shared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import type { OutboxOrder } from "@/lib/offline/store";

type Row = {
  id: string;
  orderNumber: string;
  customer: string;
  repeat?: boolean;
  itemCount: number;
  items: string;
  total: number;
  paymentStatus: string;
  status: string;
  orderDate: string;
  paymentMethod: string | null;
  orderType: string;
  isComplimentary: boolean;
  local?: boolean;
  synced?: boolean;
  localOrder?: OutboxOrder;
};

function printLocalOrder(o: OutboxOrder) {
  const items = o.payload.items || [];
  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const cardFee = o.payload.paymentMethod === "CARD" ? Math.round(subtotal * 0.025 * 100) / 100 : 0;
  const total = Math.max(0, subtotal + cardFee - Number(o.payload.discount || 0));
  const rows = items
    .map((i) => `<tr><td>${escapeHtml(i.productName)}${i.instructions ? `<br><small>${escapeHtml(i.instructions)}</small>` : ""}</td><td style="text-align:center">${i.quantity}</td><td class="r">Rs ${(i.quantity * i.unitPrice).toFixed(0)}</td></tr>`)
    .join("");
  const kitchenRows = items
    .map((i) => `<tr><td>${escapeHtml(i.productName)}${i.instructions ? `<div style="font-weight:bold">${escapeHtml(i.instructions)}</div>` : ""}</td><td class="r" style="font-weight:bold">x${i.quantity}</td></tr>`)
    .join("");
  const ok = printReceiptWindow(
    `Receipt ${o.orderNumber}`,
    `<h1>ICED TEA HOUSE</h1><hr>
     <div><b>Order #${escapeHtml(o.orderNumber)}</b>${!o.synced ? " · OFFLINE" : ""}</div>
     <div>${escapeHtml(new Date(o.createdAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" }))}</div>
     ${o.payload.cupName ? `<div style="font-weight:bold">Cup: ${escapeHtml(o.payload.cupName)}</div>` : ""}
     ${o.payload.staffName ? `<div>Staff: ${escapeHtml(o.payload.staffName)}</div>` : ""}
     <table>${rows}</table><hr>
     <div>Subtotal: <span class="r" style="float:right">Rs ${subtotal.toFixed(0)}</span></div>
     ${Number(o.payload.discount) > 0 ? `<div>Discount: <span class="r" style="float:right">Rs ${Number(o.payload.discount).toFixed(0)}</span></div>` : ""}
     ${cardFee > 0 ? `<div>Card fee: <span class="r" style="float:right">Rs ${cardFee.toFixed(0)}</span></div>` : ""}
     <div class="tot">Total: <span class="r" style="float:right">${o.payload.isComplimentary ? "Complimentary" : "Rs " + total.toFixed(0)}</span></div>
     <div>Payment: ${escapeHtml(o.payload.paymentMethod)}</div>
     <hr><center>Thank you.</center>
     <div class="page-break"></div><h2>KITCHEN</h2>
     <div class="muted">Slip #${escapeHtml(o.orderNumber)}</div>
     ${o.payload.cupName ? `<div style="font-weight:bold">Cup: ${escapeHtml(o.payload.cupName)}</div>` : ""}
     <table>${kitchenRows}</table>`
  );
  if (!ok) window.alert("Allow popups to print this receipt.");
}

function toRow(o: OutboxOrder): Row {
  const items = o.payload.items || [];
  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const cardFee = o.payload.paymentMethod === "CARD" ? Math.round(subtotal * 0.025 * 100) / 100 : 0;
  return {
    id: o.syncedOrderId || o.localId,
    orderNumber: o.syncedOrderNumber || o.orderNumber,
    customer: o.payload.cupName || o.payload.customerName || "Walk-in",
    repeat: false,
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    items: items.map((i) => `${i.quantity} × ${i.productName}`).join(", "),
    total: o.payload.isComplimentary ? 0 : Math.max(0, subtotal - Number(o.payload.discount || 0) + cardFee),
    paymentStatus: o.payload.paymentStatus || "PAID",
    status: o.payload.status || "COMPLETED",
    orderDate: o.createdAt,
    paymentMethod: o.payload.paymentMethod,
    orderType: o.payload.orderType || "DINE_IN",
    isComplimentary: !!o.payload.isComplimentary,
    local: true,
    synced: o.synced,
    localOrder: o,
  };
}

export function OrdersClient({ initialOrders, isStaff = false }: { initialOrders: Row[]; isStaff?: boolean }) {
  const [query, setQuery] = useState("");
  const [localRows, setLocalRows] = useState<Row[]>([]);

  const loadLocal = useCallback(async () => {
    if (!isStaff) return;
    try {
      const mod = await import("@/lib/offline/store");
      const all = await mod.getAllOutboxOrders();
      setLocalRows(all.slice(0, 100).map(toRow));
    } catch {}
  }, [isStaff]);

  useEffect(() => {
    void Promise.resolve().then(loadLocal);
    window.addEventListener("ith:synced", loadLocal);
    window.addEventListener("online", loadLocal);
    const t = setInterval(loadLocal, 8000);
    return () => {
      window.removeEventListener("ith:synced", loadLocal);
      window.removeEventListener("online", loadLocal);
      clearInterval(t);
    };
  }, [loadLocal]);

  const serverIds = new Set(initialOrders.map((o) => o.id));
  const rows = [...initialOrders, ...localRows.filter((o) => !o.synced || !serverIds.has(o.id))]
    .sort((a, b) => b.orderDate.localeCompare(a.orderDate));

  const filtered = query
    ? rows.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(query.toLowerCase()) ||
          o.customer.toLowerCase().includes(query.toLowerCase()) ||
          o.items.toLowerCase().includes(query.toLowerCase())
      )
    : rows;

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b border-[#ead8cb] p-4">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={isStaff ? "Find a slip number or name" : "Filter orders..."}
          className="w-full max-w-xs"
        />
        <div className="hidden text-sm text-[#806a5f] sm:block">{filtered.length} results</div>
      </div>
      {isStaff ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Slip / Time</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Items</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">View</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-[#806a5f]">No orders found</TableCell>
              </TableRow>
            )}
            {filtered.map((o) => (
              <TableRow key={o.id}>
                <TableCell>
                  <span className="font-semibold tabular-nums text-[#31211a]">#{o.orderNumber}</span>
                  {o.local && !o.synced && <span className="ml-2 rounded-[6px] bg-[#ffe2ad] px-1.5 py-0.5 text-[10px] font-semibold text-[#704000]">Pending sync</span>}
                  <span className="ml-2 text-xs text-[#806a5f]">{formatDateTime(o.orderDate)}</span>
                </TableCell>
                <TableCell className="font-medium text-[#31211a]">
                  {o.customer}
                  {o.repeat && (
                    <span className="ml-2 rounded-[6px] bg-[#e5f3df] px-1.5 py-0.5 text-[10px] font-semibold text-[#205d3a]">Repeat</span>
                  )}
                </TableCell>
                <TableCell className="max-w-[260px] truncate text-xs text-[#70584c]" title={o.items}>{o.items}</TableCell>
                <TableCell className="text-xs text-[#70584c]">{o.paymentMethod ? o.paymentMethod.split("_").join(" ").toLowerCase() : "—"}</TableCell>
                <TableCell><PaymentStatusBadge status={o.paymentStatus} /></TableCell>
                <TableCell className="text-right font-semibold tabular-nums text-[#31211a]">{o.isComplimentary ? "Complimentary" : formatCurrency(o.total)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    {o.localOrder && (
                      <button type="button" onClick={() => printLocalOrder(o.localOrder!)} className="text-xs font-semibold text-[#70584c] hover:underline">Print</button>
                    )}
                    {!o.local ? (
                      <Link href={`/orders/${o.id}`} className="text-xs font-semibold text-[#a83f21] hover:underline">View</Link>
                    ) : o.synced && o.localOrder?.syncedOrderId ? (
                      <Link href={`/orders/${o.localOrder.syncedOrderId}`} className="text-xs font-semibold text-[#a83f21] hover:underline">View</Link>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Items</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-[#806a5f]">No orders match your search</TableCell>
              </TableRow>
            )}
            {filtered.map((o) => (
              <TableRow key={o.id}>
                <TableCell>
                  <Link href={`/orders/${o.id}`} className="font-medium text-[#a83f21] hover:underline">
                    {o.orderNumber}
                  </Link>
                </TableCell>
                <TableCell>{o.customer}</TableCell>
                <TableCell>
                  <span className="text-xs">
                    {o.isComplimentary && <span className="mr-1 rounded bg-[#fbe7d8] px-1.5 py-0.5 text-[10px] font-semibold text-[#7a2f1e]">PR</span>}
                    {o.orderType === "DINE_IN" ? "Dine-in" : o.orderType === "TAKEAWAY" ? "Takeaway" : "Delivery"}
                  </span>
                </TableCell>
                <TableCell>{o.itemCount}</TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <PaymentStatusBadge status={o.paymentStatus} />
                    {o.paymentMethod && <span className="text-[10px] text-[#806a5f]">{o.paymentMethod.split("_").join(" ").toLowerCase()}</span>}
                  </div>
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{o.isComplimentary ? "FREE" : formatCurrency(o.total)}</TableCell>
                <TableCell className="text-right text-xs text-[#806a5f]">{formatDateTime(o.orderDate)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
