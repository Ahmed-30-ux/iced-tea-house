"use client";

import { useState } from "react";
import Link from "next/link";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/ui/status";
import { SearchInput } from "@/components/ui/shared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card } from "@/components/ui/card";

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
};

export function OrdersClient({ initialOrders, isStaff = false }: { initialOrders: Row[]; isStaff?: boolean }) {
  const [query, setQuery] = useState("");

  const filtered = query
    ? initialOrders.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(query.toLowerCase()) ||
          o.customer.toLowerCase().includes(query.toLowerCase()) ||
          o.items.toLowerCase().includes(query.toLowerCase())
      )
    : initialOrders;

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b border-[#ead8cb] p-4">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={isStaff ? "Find a slip number or cup name" : "Filter orders..."}
          className="w-full max-w-xs"
        />
        <div className="hidden text-sm text-[#806a5f] sm:block">{filtered.length} results</div>
      </div>
      {isStaff ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Slip / Time</TableHead>
              <TableHead>Cup name</TableHead>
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
                  <Link href={`/orders/${o.id}`} className="text-xs font-semibold text-[#a83f21] hover:underline">View</Link>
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
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-[#806a5f]">No orders match your search</TableCell>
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
                <TableCell><OrderStatusBadge status={o.status} /></TableCell>
                <TableCell className="text-right text-xs text-[#806a5f]">{formatDateTime(o.orderDate)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
