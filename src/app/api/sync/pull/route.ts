import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.businessId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const businessId = session.businessId;
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const [products, categories, customers, staff, phoneOrders] = await Promise.all([
      prisma.product.findMany({ where: { businessId, status: "ACTIVE" }, select: { id: true, name: true, sellingPrice: true, costPrice: true, currentStock: true, categoryId: true, imageUrl: true }, orderBy: { name: "asc" } }),
      prisma.category.findMany({ where: { businessId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.customer.findMany({ where: { businessId }, select: { id: true, name: true, phone: true }, orderBy: { name: "asc" } }),
      prisma.user.findMany({ where: { businessId, active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
      prisma.order.findMany({ where: { businessId, status: { not: "CANCELLED" }, customerId: { not: null }, orderDate: { gte: ninetyDaysAgo } }, select: { orderNumber: true, orderDate: true, customer: { select: { phone: true, name: true } } }, orderBy: { orderDate: "desc" } }),
    ]);
    const phoneHistory: Record<string, { name: string; count: number; lastDate: string; lastOrderNumber: string }> = {};
    for (const o of phoneOrders) {
      const phone = (o.customer?.phone || "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
      if (!phone) continue;
      if (!phoneHistory[phone]) phoneHistory[phone] = { name: o.customer?.name || "", count: 0, lastDate: o.orderDate.toISOString(), lastOrderNumber: o.orderNumber };
      phoneHistory[phone].count += 1;
    }
    const safeProducts = session.role === "STAFF" ? products.map(({ costPrice: _cost, ...rest }) => rest) : products;
    return NextResponse.json({ ok: true, data: { products: safeProducts, categories, customers, staff, phoneHistory, pulledAt: new Date().toISOString() } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Failed" }, { status: 400 });
  }
}
