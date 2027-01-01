import { redirect } from "next/navigation";
import nextDynamic from "next/dynamic";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/page-header";
import { getArchivedSections } from "@/lib/archive-settings";

const SettingsClient = nextDynamic(
  () => import("./settings-client").then((m) => ({ default: m.SettingsClient })),
  { loading: () => <div className="h-[400px] animate-pulse rounded-xl bg-[#f7ede3]" /> }
);

export const dynamic = "force-dynamic";

export const metadata = { title: "Settings - Iced Tea House" };

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "STAFF") redirect("/orders/new");
  if (!session?.businessId) return null;

  const [business, users, categories, locations] = await Promise.all([
    prisma.business.findUnique({ where: { id: session.businessId } }),
    prisma.user.findMany({ where: { businessId: session.businessId }, orderBy: { createdAt: "asc" } }),
    prisma.category.findMany({ where: { businessId: session.businessId }, orderBy: { name: "asc" }, include: { _count: { select: { products: true } } } }),
    prisma.location.findMany({ where: { businessId: session.businessId }, orderBy: { name: "asc" } }),
  ]);
  let rawSettings: Record<string, unknown> = {};
  try { rawSettings = business?.settings ? JSON.parse(business.settings) as Record<string, unknown> : {}; } catch { rawSettings = {}; }
  const rawNotifications = rawSettings.notifications;
  const notificationPreferences = rawNotifications && typeof rawNotifications === "object" && !Array.isArray(rawNotifications)
    ? Object.fromEntries(Object.entries(rawNotifications).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"))
    : { lowStock: true, outOfStock: true, unpaidOrders: true, largeExpenses: true, eventReminders: true, achievements: true };
  const preferences = {
    paymentMethods: Array.isArray(rawSettings.paymentMethods) ? rawSettings.paymentMethods : ["CASH", "BANK_TRANSFER", "CARD", "OTHER"],
    expenseCategories: Array.isArray(rawSettings.expenseCategories) ? rawSettings.expenseCategories : ["Rent", "Utilities", "Salaries", "Marketing", "Transport", "Packaging", "Maintenance", "Supplies", "Other"],
    discountOptions: Array.isArray(rawSettings.discountOptions) ? rawSettings.discountOptions : [5, 10, 15, 20],
    notifications: notificationPreferences,
    customNotifications: Array.isArray(rawSettings.customNotifications) ? rawSettings.customNotifications : [],
  };

  return (
    <div>
      <PageHeader title="Settings" description="Configure your business" />
      <SettingsClient
        business={{
          name: business?.name ?? "",
          tagline: business?.tagline ?? "",
          instagram: business?.instagram ?? "",
          currency: business?.currency ?? "PKR",
          isDemo: business?.isDemo ?? false,
          archivedSections: getArchivedSections(business?.settings),
        }}
        canManageArchivedSections={session.role === "OWNER"}
        canManagePreferences={session.role === "OWNER"}
        preferences={preferences}
        users={users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          active: u.active,
          createdAt: u.createdAt.toISOString(),
        }))}
        categories={categories.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          productCount: c._count.products,
        }))}
        locations={locations.map((l) => ({
          id: l.id,
          name: l.name,
          address: l.address,
          phone: l.phone,
          isActive: l.isActive,
        }))}
      />
    </div>
  );
}
