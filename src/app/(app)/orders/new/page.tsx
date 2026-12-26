import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NewOrderClient } from "./new-order-client";

export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  const session = await getSession();
  if (!session?.businessId) redirect("/login");

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [products, categories, drinksSoldToday] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: session.businessId, status: { not: "DISCONTINUED" } },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({ where: { businessId: session.businessId }, orderBy: { name: "asc" } }),
    prisma.orderItem.count({
      where: { order: { businessId: session.businessId, status: "COMPLETED", orderDate: { gte: startOfToday } } },
    }),
  ]);

  return (
    <NewOrderClient
      products={products.map((p) => ({
        id: p.id,
        name: p.name,
        sellingPrice: p.sellingPrice,
        costPrice: session.role === "STAFF" ? 0 : p.costPrice,
        currentStock: p.currentStock,
        categoryId: p.categoryId,
        imageUrl: p.imageUrl,
        soldOut: p.status !== "ACTIVE",
      }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      canAuthorize={session.role !== "STAFF"}
      drinksSoldToday={drinksSoldToday}
      staffName={session.name}
    />
  );
}
