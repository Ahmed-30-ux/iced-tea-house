import { prisma } from "@/lib/prisma";

export type BusinessSettings = {
  cardFeePercent: number;
  paymentMethods: string[];
  expenseCategories: string[];
  discountOptions: number[];
  trackStock: boolean;
  allowUnpaid: boolean;
  eventExpensesForStaff: boolean;
  notifications: Record<string, boolean>;
  customNotifications: string[];
  [key: string]: unknown;
};

export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  cardFeePercent: 2.5,
  paymentMethods: ["CASH", "BANK_TRANSFER", "CARD", "OTHER"],
  expenseCategories: ["Rent", "Utilities", "Salaries", "Marketing", "Transport", "Packaging", "Maintenance", "Supplies", "Other"],
  discountOptions: [5, 10, 15, 20],
  trackStock: true,
  allowUnpaid: false,
  eventExpensesForStaff: false,
  notifications: {
    lowStock: true,
    outOfStock: true,
    unpaidOrders: true,
    largeExpenses: true,
    eventReminders: true,
    achievements: true,
  },
  customNotifications: [],
};

export async function getBusinessSettings(businessId: string): Promise<BusinessSettings> {
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { settings: true } });
  let raw: Record<string, unknown> = {};
  try {
    raw = business?.settings ? JSON.parse(business.settings) as Record<string, unknown> : {};
  } catch {
    raw = {};
  }
  return {
    ...DEFAULT_BUSINESS_SETTINGS,
    ...raw,
    notifications: { ...DEFAULT_BUSINESS_SETTINGS.notifications, ...((raw.notifications as Record<string, boolean>) ?? {}) },
  };
}

const NOTIFICATION_KEY_BY_TYPE: Record<string, string> = {
  low_stock: "lowStock",
  out_of_stock: "outOfStock",
  unpaid_order: "unpaidOrders",
  large_expense: "largeExpenses",
  event_reminder: "eventReminders",
  event_alert: "eventReminders",
  achievement: "achievements",
};

export function isNotificationEnabled(settings: BusinessSettings, type: string) {
  const key = NOTIFICATION_KEY_BY_TYPE[type];
  if (!key) return true;
  return settings.notifications[key] !== false;
}
