import Link from "next/link";
import nextDynamic from "next/dynamic";
import { Plus } from "lucide-react";
import type { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatCurrency, cn } from "@/lib/utils";
import { extractCupName, normalizeCupName } from "@/lib/cup-names";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";

const OrdersClient = nextDynamic(
  () => import("./orders-client").then((m) => ({ default: m.OrdersClient })),
  { loading: () => <div className="h-[200px] animate-pulse rounded-[12px] bg-[#f7ede3]" /> }
);

export const dynamic = "force-dynamic";

export const metadata = { title: "Orders - Iced Tea House" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; payment?: string }>;
}) {
  const session = await getSession();
  const sp = await searchParams;

  if (!session?.businessId) return (
    <div className="py-16 text-center text-[#806a5f]">Signed out. Please <Link className="text-[#a83f21] underline" href="/login">sign in</Link>.</div>
  );
  const isStaff = session.role === "STAFF";

  const where: Prisma.OrderWhereInput = { businessId: session.businessId };
  if (sp.q) {
    where.OR = isStaff
      ? [{ orderNumber: { contains: sp.q } }, { notes: { contains: sp.q } }]
      : [{ orderNumber: { contains: sp.q } }, { customer: { name: { contains: sp.q } } }];
  }
  if (!isStaff && sp.status) where.status = sp.status as OrderStatus;
  if (sp.payment) where.paymentStatus = sp.payment as PaymentStatus;

  const orders = await prisma.order.findMany({
    where,
    orderBy: { orderDate: "desc" },
    include: { customer: true, items: true },
  });

  const repeatCupNames: Record<string, number> = {};
  const repeatCustomerIds: Record<string, number> = {};
  if (isStaff) {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    const recent = await prisma.order.findMany({
      where: {
        businessId: session.businessId,
        status: { not: "CANCELLED" },
        orderDate: { gte: ninetyDaysAgo },
        OR: [{ notes: { contains: "Cup:" } }, { customerId: { not: null } }],
      },
      select: { notes: true, customerId: true },
    });
    for (const o of recent) {
      if (o.customerId) repeatCustomerIds[o.customerId] = (repeatCustomerIds[o.customerId] ?? 0) + 1;
      const cup = extractCupName(o.notes);
      if (!cup) continue;
      const key = normalizeCupName(cup);
      if (key) repeatCupNames[key] = (repeatCupNames[key] ?? 0) + 1;
    }
  }

  const rows = orders.map((o) => {
    const cup = isStaff ? extractCupName(o.notes) : null;
    const repeat = isStaff
      ? (o.customerId ? (repeatCustomerIds[o.customerId] ?? 0) > 1 : cup ? (repeatCupNames[normalizeCupName(cup)] ?? 0) > 1 : false)
      : false;
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      customer: isStaff ? (o.customer?.name ?? "Walk-in") : (o.customer?.name ?? "Walk-in"),
      repeat,
      itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
      items: o.items.map((i) => `${i.quantity} × ${i.productName}`).join(", "),
      total: o.total,
      paymentStatus: o.paymentStatus,
      status: o.status,
      orderDate: o.orderDate.toISOString(),
      paymentMethod: o.paymentMethod,
      orderType: o.orderType,
      isComplimentary: o.isComplimentary,
    };
  });

  if (isStaff) {
    return (
      <div>
        <PageHeader title="Recent orders" description={`This counter · ${orders.length} orders`}>
          <Link href="/orders/new">
            <Button className="min-h-[44px] min-w-[148px] bg-[#a83f21] hover:bg-[#90361d]">
              <Plus className="h-4 w-4" /> New Order
            </Button>
          </Link>
        </PageHeader>
        <OrdersClient initialOrders={rows} isStaff />
      </div>
    );
  }

  const [totals, counts] = await Promise.all([
    prisma.order.aggregate({
      where: { businessId: session.businessId },
      _sum: { total: true, totalCogs: true },
    }),
    prisma.order.groupBy({
      by: ["status"],
      where: { businessId: session.businessId },
      _count: true,
    }),
  ]);
  const statusCount = Object.fromEntries(counts.map((c) => [c.status, c._count]));

  return (
    <div>
      <PageHeader title="Orders" description={`${orders.length} orders · ${formatCurrency(totals._sum.total ?? 0)} total sales`}>
        <Link href="/orders/new">
          <Button>
            <Plus className="h-4 w-4" /> New Order
          </Button>
        </Link>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {[
          { label: "Pending", key: "PENDING" },
          { label: "Confirmed", key: "CONFIRMED" },
          { label: "Preparing", key: "PREPARING" },
          { label: "Ready", key: "READY" },
          { label: "Completed", key: "COMPLETED" },
          { label: "Cancelled", key: "CANCELLED" },
        ].map((s) => (
          <Link
            key={s.key}
            href={`/orders?status=${s.key}`}
            className={cn(
              "rounded-[12px] border border-[#e6cfc0] bg-[#fffbf7] p-3 transition-all hover:border-[#d99b7d]",
              sp.status === s.key && "border-[#a83f21] ring-1 ring-[#a83f21]"
            )}
          >
            <p className="text-lg font-bold tabular-nums text-[#31211a]">{statusCount[s.key] ?? 0}</p>
            <p className="text-xs text-[#806a5f]">{s.label}</p>
          </Link>
        ))}
      </div>

      <OrdersClient initialOrders={rows} />
    </div>
  );
}
