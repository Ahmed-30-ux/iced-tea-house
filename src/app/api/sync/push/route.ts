import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createExpense } from "@/lib/business";
import { postSale } from "@/lib/sale";

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session?.businessId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const body = await req.json();
    const localId = String(body.localId || "");
    if (!localId) return NextResponse.json({ ok: false, error: "Missing localId" }, { status: 400 });
    const payload = body.payload || {};
    const marker = `[offline:${localId}]`;
    const businessId = session.businessId;

    const staffUserId = String(payload.staffUserId || "").trim();
    if (staffUserId && staffUserId !== session.id) {
      return NextResponse.json({ ok: false, error: "Synced actor does not match the authenticated user" }, { status: 403 });
    }

    if (body.type === "order") {
      // Compatibility for orders already posted by older clients: their only
      // idempotency record is the legacy notes marker. Never post them twice.
      const legacyOrder = await prisma.order.findFirst({
        where: { businessId, notes: { contains: marker } },
        select: { id: true, orderNumber: true },
      });
      if (legacyOrder) {
        return NextResponse.json({ ok: true, duplicate: true, localId, orderId: legacyOrder.id, orderNumber: legacyOrder.orderNumber, legacy: true });
      }
      const result = await postSale({
        operationId: localId,
        actor: session,
        items: (payload.items || []).map((i: Record<string, unknown>) => ({
          productId: i.productId || null,
          productName: i.productName,
          size: i.size || "REGULAR",
          quantity: Number(i.quantity),
          unitPrice: Number(i.unitPrice),
          instructions: i.instructions || null,
          isComplimentary: !!i.isComplimentary,
        })),
        discount: Number(payload.discount || 0),
        discountReason: payload.discountReason || null,
        paymentMethod: payload.paymentMethod || null,
        paymentStatus: payload.paymentStatus || null,
        amountPaid: Number(payload.amountPaid || 0),
        receiptConfirmed: payload.receiptConfirmed === true,
        cupName: payload.cupName || payload.customerName || null,
        notes: payload.notes || null,
        legacyMarker: marker,
        orderType: payload.orderType || null,
        isComplimentary: !!payload.isComplimentary,
        source: payload.source || "WALK_IN",
        eventDayId: String(payload.eventDayId || "").trim() || null,
        orderDate: body.createdAt ? new Date(body.createdAt) : undefined,
        approvalId: payload.approvalId || null,
      });
      return NextResponse.json({
        ok: true,
        localId,
        duplicate: result.duplicate,
        orderId: result.orderId,
        orderNumber: result.orderNumber,
      });
    }

    if (body.type === "expense") {
      const existing = await prisma.expense.findFirst({
        where: { businessId, notes: { contains: marker } },
        select: { id: true },
      });
      if (existing) return NextResponse.json({ ok: true, duplicate: true, localId });
      const amount = Number(payload.amount);
      const category = String(payload.category || "").trim();
      const description = String(payload.description || "").trim();
      if (!category || !description || !Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ ok: false, error: "Invalid expense" }, { status: 400 });
      }
      const day = await prisma.eventDay.findFirst({
        where: { id: String(payload.eventDayId || ""), closedAt: null, event: { businessId, isActive: true, startedAt: { not: null } } },
        select: { id: true },
      });
      if (!day) return NextResponse.json({ ok: false, error: "Active event day not found" }, { status: 400 });
      await createExpense({
        session,
        category: `Event · ${category}`,
        description,
        amount,
        paymentMethod: payload.paymentMethod || "CASH",
        eventDayId: day.id,
        date: body.createdAt ? new Date(body.createdAt) : undefined,
        notes: marker,
      });
      return NextResponse.json({ ok: true, localId });
    }

    if (body.type === "product_status") {
      const productId = String(payload.productId || "");
      const status = payload.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
      const product = await prisma.product.findFirst({ where: { id: productId, businessId }, select: { id: true } });
      if (!product) return NextResponse.json({ ok: false, error: "Product not found" }, { status: 404 });
      await prisma.product.update({ where: { id: product.id }, data: { status } });
      return NextResponse.json({ ok: true, localId });
    }

    return NextResponse.json({ ok: false, error: "Unsupported type" }, { status: 400 });
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Sync failed" }, { status: 400 });
  }
}
