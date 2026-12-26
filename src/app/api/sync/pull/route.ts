import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.businessId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const businessId = session.businessId;
    const [products, categories, customers, staff] = await Promise.all([
      prisma.product.findMany({ where: { businessId, status: "ACTIVE" }, select: { id: true, name: true, sellingPrice: true, costPrice: true, currentStock: true, categoryId: true, imageUrl: true }, orderBy: { name: "asc" } }),
      prisma.category.findMany({ where: { businessId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.customer.findMany({ where: { businessId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.user.findMany({ where: { businessId, active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
    ]);
    const safeProducts = session.role === "STAFF" ? products.map(({ costPrice: _cost, ...rest }) => rest) : products;
    return NextResponse.json({ ok: true, data: { products: safeProducts, categories, customers, staff, pulledAt: new Date().toISOString() } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Failed" }, { status: 400 });
  }
}
