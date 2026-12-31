"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { hashPassword } from "@/lib/auth";
import { ok, fail, handleActionError } from "@/lib/actions";

export async function updateBusinessInfoAction(prevState: any, formData: FormData) {
  try {
    const session = await requireAuth();
    if (!session.businessId) return fail("No business");
    const business = await prisma.business.update({
      where: { id: session.businessId },
      data: {
        name: String(formData.get("name")),
        tagline: String(formData.get("tagline") ?? "") || null,
        instagram: String(formData.get("instagram") ?? "") || null,
        currency: String(formData.get("currency") ?? "PKR"),
      },
    });
    return ok(business);
  } catch (e) {
    return handleActionError(e);
  }
}

export async function updateProfileAction(prevState: any, formData: FormData) {
  try {
    const session = await requireAuth();
    await prisma.user.update({
      where: { id: session.id },
      data: {
        name: String(formData.get("name")),
        email: String(formData.get("email")).toLowerCase().trim(),
      },
    });
    return ok({ success: true });
  } catch (e) {
    return handleActionError(e);
  }
}

export async function changePasswordAction(prevState: any, formData: FormData) {
  try {
    const session = await requireAuth();
    const current = String(formData.get("currentPassword"));
    const newPass = String(formData.get("newPassword"));
    if (newPass.length < 6) return fail("Password must be at least 6 characters");
    const user = await prisma.user.findUnique({ where: { id: session.id } });
    if (!user) return fail("User not found");
    const bcrypt = await import("bcryptjs");
    const valid = await bcrypt.compare(current, user.passwordHash);
    if (!valid) return fail("Current password is incorrect");
    const hashed = await bcrypt.hash(newPass, 10);
    await prisma.user.update({ where: { id: session.id }, data: { passwordHash: hashed } });
    return ok({ success: true });
  } catch (e) {
    return handleActionError(e);
  }
}

export async function updateCardFeeAction(cardFeePercent: number): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (!session.businessId) return { ok: false, error: "No business" };
    const business = await prisma.business.findUnique({ where: { id: session.businessId } });
    if (!business) return { ok: false, error: "Business not found" };
    const settings = business.settings ? JSON.parse(business.settings) : {};
    settings.cardFeePercent = cardFeePercent;
    await prisma.business.update({
      where: { id: session.businessId },
      data: { settings: JSON.stringify(settings) },
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to save" };
  }
}

export async function getCardFeeAction(): Promise<{ ok: boolean; cardFeePercent?: number; error?: string }> {
  try {
    const session = await requireAuth();
    if (!session.businessId) return { ok: false, error: "No business" };
    const business = await prisma.business.findUnique({ where: { id: session.businessId } });
    if (!business) return { ok: false, error: "Business not found" };
    const settings = business.settings ? JSON.parse(business.settings) : {};
    return { ok: true, cardFeePercent: settings.cardFeePercent ?? 2.5 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to load" };
  }
}

export async function updateArchivedSectionsAction(
  sections: { stockAndPurchasesEnabled: boolean; expensesEnabled: boolean }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (session.role !== "OWNER") return { ok: false, error: "Only an admin can change archived sections" };
    if (!session.businessId) return { ok: false, error: "No business" };
    const business = await prisma.business.findUnique({ where: { id: session.businessId } });
    if (!business) return { ok: false, error: "Business not found" };

    let settings: Record<string, unknown> = {};
    try {
      settings = business.settings ? JSON.parse(business.settings) as Record<string, unknown> : {};
    } catch {
      settings = {};
    }
    settings.stockAndPurchasesEnabled = sections.stockAndPurchasesEnabled === true;
    settings.expensesEnabled = sections.expensesEnabled === true;
    await prisma.business.update({
      where: { id: session.businessId },
      data: { settings: JSON.stringify(settings) },
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to save" };
  }
}

export async function deleteTeamMemberAction(userId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (session.role !== "OWNER" || !session.businessId) return { ok: false, error: "Admin access required" };
    if (userId === session.id) return { ok: false, error: "You cannot delete your own account" };
    const target = await prisma.user.findFirst({ where: { id: userId, businessId: session.businessId } });
    if (!target) return { ok: false, error: "Team member not found" };
    if (target.role === "OWNER") {
      const ownerCount = await prisma.user.count({ where: { businessId: session.businessId, role: "OWNER", active: true } });
      if (ownerCount <= 1) return { ok: false, error: "The business must keep at least one active admin" };
    }
    await prisma.user.delete({ where: { id: userId } });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not delete team member" };
  }
}

export type BusinessPreferences = {
  paymentMethods: string[];
  expenseCategories: string[];
  discountOptions: number[];
  notifications: Record<string, boolean>;
  customNotifications: string[];
};

export async function saveBusinessPreferencesAction(value: BusinessPreferences): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireAuth();
    if (session.role !== "OWNER" || !session.businessId) return { ok: false, error: "Admin access required" };
    const business = await prisma.business.findUnique({ where: { id: session.businessId } });
    if (!business) return { ok: false, error: "Business not found" };
    const prior = business.settings ? JSON.parse(business.settings) : {};
    const paymentMethods = [...new Set(value.paymentMethods.filter((x) => ["CASH", "BANK_TRANSFER", "CARD", "OTHER"].includes(x)))];
    const expenseCategories = [...new Set(value.expenseCategories.map((x) => x.trim()).filter(Boolean))].slice(0, 40);
    const discountOptions = [...new Set(value.discountOptions.map(Number).filter((x) => x > 0 && x <= 20))].slice(0, 4).sort((a, b) => a - b);
    const customNotifications = [...new Set(value.customNotifications.map((x) => x.trim()).filter(Boolean))].slice(0, 20);
    await prisma.business.update({
      where: { id: session.businessId },
      data: { settings: JSON.stringify({
        ...prior,
        paymentMethods,
        expenseCategories,
        discountOptions,
        notifications: Object.fromEntries(Object.entries(value.notifications).map(([key, enabled]) => [key, enabled === true])),
        customNotifications,
      }) },
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save preferences" };
  }
}
