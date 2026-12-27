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

    function normalizePhone(v: string) { return String(v||"").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, ""); }
    let customerId = payload.customerId || null;
    const phone = normalizePhone(payload.customerPhone || "");
    const cupName = String(payload.cupName || "").trim();
    if (!customerId && phone) {
      const customers = await prisma.customer.findMany({ where: { businessId: session.businessId, phone: { not: null } }, select: { id: true, name: true, phone: true } });
      const found = customers.find((c) => normalizePhone(c.phone || "") === phone);
      if (found) {
        customerId = found.id;
        if (cupName && (!found.name || found.name.toLowerCase() === "walk-in")) await prisma.customer.update({ where: { id: found.id }, data: { name: cupName } }).catch(() => null);
      } else {
        const created = await prisma.customer.create({ data: { businessId: session.businessId, name: cupName || ("Customer " + phone), phone }, select: { id: true } });
        customerId = created.id;
      }
    }

    const order = await createOrder({
      session: actingSession,
      customerId,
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
