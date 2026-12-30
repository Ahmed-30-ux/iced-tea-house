import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function csvCell(value: string | null) {
  const text = value ?? "";
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET() {
  const session = await getSession();
  if (!session?.businessId || session.role === "STAFF") {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }
  const customers = await prisma.customer.findMany({
    where: { businessId: session.businessId },
    select: { name: true, phone: true },
    orderBy: { name: "asc" },
  });
  const csv = ["name,phone", ...customers.map((customer) => `${csvCell(customer.name)},${csvCell(customer.phone)}`)].join("\r\n");
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="customer-contacts.csv"',
      "Cache-Control": "no-store",
    },
  });
}
