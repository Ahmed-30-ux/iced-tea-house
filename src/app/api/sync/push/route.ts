import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createOrder, createExpense } from "@/lib/business";
import { resolveEventDayForToday } from "@/lib/event-assignment";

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

    let actingSession = session;
    const staffUserId = String(payload.staffUserId || "").trim();
    if (staffUserId) {
      const staff = await prisma.user.findFirst({
        where: { id: staffUserId, businessId, active: true },
        select: { id: true, name: true, email: true, role: true, businessId: true },
      });
      if (staff) actingSession = { id: staff.id, name: staff.name, email: staff.email, role: staff.role as any, businessId: staff.businessId };
    }

    if (body.type === "order") {
      const existing = await prisma.order.findFirst({
        where: { businessId, notes: { contains: marker } },
        select: { id: true, orderNumber: true },
      });
      if (existing) {
        return NextResponse.json({ ok: true, duplicate: true, localId, orderId: existing.id, orderNumber: existing.orderNumber });
      }

      function normalizePhone(v: string) { return String(v || "").replace(/[^\d+]/g, "").replace(/(?!^)\+/g, ""); }
      let customerId = payload.customerId || null;
      const phone = normalizePhone(payload.customerPhone || "");
      const cupName = String(payload.cupName || "").trim();
      if (!customerId && phone) {
        const customers = await prisma.customer.findMany({ where: { businessId, phone: { not: null } }, select: { id: true, name: true, phone: true } });
        const found = customers.find((c) => normalizePhone(c.phone || "") === phone);
        if (found) {
          customerId = found.id;
          if (cupName && (!found.name || found.name.toLowerCase() === "walk-in")) {
            await prisma.customer.update({ where: { id: found.id }, data: { name: cupName } }).catch(() => null);
          }
        } else {
          const created = await prisma.customer.create({ data: { businessId, name: cupName || ("Customer " + phone), phone }, select: { id: true } });
          customerId = created.id;
        }
      }

      // Honour the event day captured when the order was placed offline, if still valid.
      let eventDayId: string | null = null;
      const requestedDayId = String(payload.eventDayId || "").trim();
      if (requestedDayId) {
        const day = await prisma.eventDay.findFirst({
          where: { id: requestedDayId, closedAt: null, event: { businessId, isActive: true, startedAt: { not: null } } },
          select: { id: true },
        });
        eventDayId = day?.id ?? null;
      } else {
        eventDayId = (await resolveEventDayForToday(businessId)).dayId;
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
        status: "COMPLETED",
        notes: [marker, String(payload.notes || "").trim()].filter(Boolean).join(" | "),
        orderType: payload.orderType || null,
        isComplimentary: !!payload.isComplimentary,
        source: payload.source || null,
        eventDayId,
        orderDate: body.createdAt ? new Date(body.createdAt) : undefined,
      });
      return NextResponse.json({ ok: true, localId, orderId: order.id, orderNumber: order.orderNumber });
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
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Sync failed" }, { status: 400 });
  }
}
