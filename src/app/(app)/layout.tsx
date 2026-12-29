import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/layout/app-shell";
import { getArchivedSections } from "@/lib/archive-settings";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");

  let businessName = "Iced Tea House";
  let settings: string | null = null;
  if (session.businessId) {
    const business = await prisma.business.findUnique({ where: { id: session.businessId } });
    if (business) {
      businessName = business.name;
      settings = business.settings;
    }
  }

  return <AppShell session={session} businessName={businessName} archivedSections={getArchivedSections(settings)}>{children}</AppShell>;
}
