"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth, roleAtLeast } from "@/lib/auth";
import { createProduct, updateProduct, adjustInventory } from "@/lib/business";
import { ok, fail, handleActionError } from "@/lib/actions";

function num(v: any) { return parseFloat(v ?? "0"); }

export async function createProductAction(prevState: any, formData: FormData) {
  try {
    const session = await requireAuth();
    if (!roleAtLeast(session.role, "MANAGER")) return fail("Not authorized");
    const product = await createProduct({
      session,
      name: String(formData.get("name")),
      sku: String(formData.get("sku") ?? "") || null,
      categoryId: String(formData.get("categoryId") ?? "") || null,
      sellingPrice: num(formData.get("sellingPrice")),
      largePrice: formData.get("largePrice") ? num(formData.get("largePrice")) : null,
      costPrice: num(formData.get("costPrice")),
      reorderLevel: num(formData.get("reorderLevel")),
      supplier: String(formData.get("supplier") ?? "") || null,
      openingStock: num(formData.get("openingStock")),
    });
    return ok(product);
  } catch (e) {
    return handleActionError(e);
  }
}

export async function updateProductAction(prevState: any, formData: FormData) {
  try {
    const session = await requireAuth();
    const product = await updateProduct({
      session,
      id: String(formData.get("id")),
      name: String(formData.get("name")),
      sku: String(formData.get("sku") ?? "") || null,
      categoryId: String(formData.get("categoryId") ?? "") || null,
      sellingPrice: num(formData.get("sellingPrice")),
      largePrice: formData.get("largePrice") ? num(formData.get("largePrice")) : null,
      costPrice: num(formData.get("costPrice")),
      reorderLevel: num(formData.get("reorderLevel")),
      supplier: String(formData.get("supplier") ?? "") || null,
      status: String(formData.get("status") ?? "") || undefined,
    });
    return ok(product);
  } catch (e) {
    return handleActionError(e);
  }
}

export async function adjustInventoryAction(productId: string, quantity: number, type: string, notes?: string) {
  try {
    const session = await requireAuth();
    await adjustInventory({ session, productId, quantity, type, notes });
    return ok({ productId });
  } catch (e) {
    return handleActionError(e);
  }
}
export async function toggleProductSoldOutAction(productId: string, soldOut: boolean) {
  try {
    const session = await requireAuth();
    if (!session.businessId) return fail("Not authorized");
    const existing = await prisma.product.findFirst({ where: { id: productId, businessId: session.businessId }, select: { id: true, status: true } });
    if (!existing) return fail("Product not found");
    const next: "INACTIVE" | "ACTIVE" = soldOut ? "INACTIVE" : "ACTIVE";
    await prisma.product.update({ where: { id: productId }, data: { status: next } });
    return ok({ id: productId, status: next });
  } catch (e) {
    return handleActionError(e);
  }
}
