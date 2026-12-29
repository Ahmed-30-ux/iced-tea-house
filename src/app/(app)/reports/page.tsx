import { redirect } from "next/navigation";
import nextDynamic from "next/dynamic";
import { getSession } from "@/lib/auth";
import { getReportsData, reportRange } from "@/lib/reports";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/prisma";
import { getArchivedSections } from "@/lib/archive-settings";

const ReportsClient = nextDynamic(
  () => import("./reports-client").then((m) => ({ default: m.ReportsClient })),
  { loading: () => <div className="h-[400px] animate-pulse rounded-xl bg-[#f7ede3]" /> }
);

export const dynamic = "force-dynamic";

export const metadata = { title: "Reports - Iced Tea House" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "STAFF") redirect("/orders/new");
  const sp = await searchParams;
  if (!session?.businessId) return null;

  const rangeKey = sp.range ?? "month";
  const range = reportRange(rangeKey, sp.from, sp.to);
  const [data, business] = await Promise.all([
    getReportsData(session.businessId, range),
    prisma.business.findUnique({ where: { id: session.businessId }, select: { settings: true } }),
  ]);
  const archivedSections = getArchivedSections(business?.settings);

  return (
    <div>
      <PageHeader
        title="Reports"
        description={`${new Date(range.from).toLocaleDateString()} — ${new Date(range.to).toLocaleDateString()}`}
      />
      <ReportsClient
        data={
          {
            ...data,
            range: { from: range.from.toISOString(), to: range.to.toISOString() },
          } as any
        }
        activeRange={rangeKey}
        archivedSections={archivedSections}
      />
    </div>
  );
}
