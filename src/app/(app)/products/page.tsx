import nextDynamic from "next/dynamic";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/page-header";
import { MenuStaffClient } from "./menu-staff-client";

const ProductsClient = nextDynamic(
  () => import("./products-client").then((m) => ({ default: m.ProductsClient })),
  { loading: () => <div className="h-[400px] animate-pulse rounded-xl bg-[#f7ede3]" /> }
);

export const dynamic = "force-dynamic";

export const metadata = { title: "Menu - Iced Tea House" };

export default async function ProductsPage() {
  const session = await getSession();
  if (!session?.businessId) return null;

  const [products, categories] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: session.businessId },
      include: {
        category: true,
        _count: { select: { orderItems: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({ where: { businessId: session.businessId }, orderBy: { name: "asc" } }),
  ]);

  if (session.role === "STAFF") {
    return (
      <MenuStaffClient
        initialItems={products
          .filter((p) => p.status !== "DISCONTINUED")
          .map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category?.name ?? "Drinks",
            sellingPrice: p.sellingPrice,
            largePrice: p.largePrice,
            imageUrl: p.imageUrl,
            status: p.status,
          }))}
        categories={categories.map((c) => c.name)}
      />
    );
  }

  const rows = products.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    category: p.category?.name ?? "—",
    sellingPrice: p.sellingPrice,
    largePrice: p.largePrice,
    costPrice: p.costPrice,
    currentStock: p.currentStock,
    reorderLevel: p.reorderLevel,
    status: p.status,
    productCount: p._count.orderItems,
  }));

  return (
    <div>
      <PageHeader
        title="Menu"
        description={`${products.length} drinks, recipes and availability`}
      />
      <ProductsClient
        initialProducts={rows}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  );
}
