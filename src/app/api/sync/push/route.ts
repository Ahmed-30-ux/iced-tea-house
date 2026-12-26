import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createOrder, completeOrder } from "@/lib/business";

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session?.businessId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const body = await req.json();
    if (body?.type !== "order") return NextResponse.json({ ok: false, error: "Unsupported type" }, { status: 400 });

    const localId = String(body.localId || "");
    const payload = body.payload || {};
    if (!localId) return NextResponse.json({ ok: false, error: "Missing localId" }, { status: 400 });

    // Idempotency: localId stored in order.notes tag
    const marker = `[offline:${localId}]`;
    let actingSession = session;
    const staffUserId = String(payload.staffUserId || "").trim();
    if (staffUserId) {
      const staff = await prisma.user.findFirst({ where: { id: staffUserId, businessId: session.businessId, active: true }, select: { id: true, name: true, email: true, role: true, businessId: true } });
      if (staff) actingSession = { id: staff.id, name: staff.name, email: staff.email, role: staff.role as any, businessId: staff.businessId };
    }

    const existing = await prisma.order.findFirst({ where: { businessId: session.businessId, notes: { contains: marker } }, select: { id: true, orderNumber: true, status: true } });
    if (existing) {
      if (existing.status === "PENDING" && payload.status === "COMPLETED") {
        if (payload.paymentStatus || payload.paymentMethod || payload.amountPaid) {
          await prisma.order.update({ where: { id: existing.id }, data: { paymentStatus: payload.paymentStatus || undefined, paymentMethod: payload.paymentMethod || undefined, amountPaid: Number(payload.amountPaid || 0) } });
        }
        await completeOrder({ session: actingSession, orderId: existing.id });
        return NextResponse.json({ ok: true, completed: true, orderId: existing.id, orderNumber: existing.orderNumber });
      }
      return NextResponse.json({ ok: true, duplicate: true, orderId: existing.id, orderNumber: existing.orderNumber });
    }

    const order = await createOrder({
      session: actingSession,
      customerId: payload.customerId || null,
      items: (payload.items || []).map((i: any) => ({
        productId: i.productId || null,
        productName: i.productName,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unitPrice),
        costPrice: Number(i.costPrice || 0),
        instructions: i.instructions || null,
      })),
      discount: Number(payload.discount || 0),
      paymentMethod: payload.paymentMethod || null,
      paymentStatus: payload.paymentStatus || null,
      amountPaid: Number(payload.amountPaid || 0),
      status: "PENDING",
      notes: marker,
      orderType: payload.orderType || null,
      isComplimentary: !!payload.isComplimentary,
      source: payload.source || null,
      orderDate: body.createdAt ? new Date(body.createdAt) : undefined,
    });

    if (payload.status === "COMPLETED") {
      await completeOrder({ session: actingSession, orderId: order.id });
    }

    return NextResponse.json({ ok: true, orderId: order.id, orderNumber: order.orderNumber });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Sync failed" }, { status: 400 });
  }
}
