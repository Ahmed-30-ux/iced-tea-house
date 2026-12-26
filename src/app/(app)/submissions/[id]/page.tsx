import { readFile } from "fs/promises";
import { join } from "path";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requireAuth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SubmissionDetailClient } from "./submission-detail-client";

export const dynamic = "force-dynamic";

const SUBMISSIONS_DIR = join(process.cwd(), "questionnaire-submissions");

const SECTION_LABELS: Record<string, string> = {
  q1: "Project Contacts",
  q2: "Project Contacts",
  q3: "Project Contacts",
  q4: "Project Contacts",
  q5: "First Version Scope",
  q6: "First Version Scope",
  q7: "First Version Scope",
  q8: "First Version Scope",
  q9: "Current Operations",
  q10: "Current Operations",
  q11: "Current Operations",
  q12: "Current Operations",
  q13: "Current Operations",
  q14: "Current Operations",
  q15: "Current Operations",
  q16: "Current Operations",
  q17: "Current Operations",
  q18: "Menu, Products & Pricing",
  q19: "Menu, Products & Pricing",
  q20: "Menu, Products & Pricing",
  q21: "Menu, Products & Pricing",
  q22: "Menu, Products & Pricing",
  q23: "Menu, Products & Pricing",
  q24: "Menu, Products & Pricing",
  q25: "Menu, Products & Pricing",
  q26: "Payments & Complimentary",
  q27: "Payments & Complimentary",
  q28: "Payments & Complimentary",
  q29: "Payments & Complimentary",
  q30: "Payments & Complimentary",
  q31: "Customer & Kitchen Slips",
  q32: "Customer & Kitchen Slips",
  q33: "Customer & Kitchen Slips",
  q34: "Customer & Kitchen Slips",
  q35: "User Access & Security",
  q36: "User Access & Security",
  q37: "User Access & Security",
  q38: "User Access & Security",
  q39: "User Access & Security",
  q40: "User Access & Security",
  q41: "Reports & Records",
  q42: "Reports & Records",
  q43: "Reports & Records",
  q44: "Reports & Records",
  q45: "Reports & Records",
  q46: "Reports & Records",
  q47: "Inventory & Recipes",
  q48: "Inventory & Recipes",
  q49: "Technical & Hosting",
  q50: "Technical & Hosting",
  q51: "Technical & Hosting",
  q52: "Technical & Hosting",
  q53: "Technical & Hosting",
  q54: "Technical & Hosting",
  q55: "Technical & Hosting",
  q56: "Technical & Hosting",
  q57: "Delivery & Future Integrations",
  q58: "Delivery & Future Integrations",
  q59: "Delivery & Future Integrations",
  q60: "Delivery & Future Integrations",
  q61: "Timeline & Launch",
  q62: "Timeline & Launch",
  q63: "Timeline & Launch",
  q64: "Timeline & Launch",
  q65: "Timeline & Launch",
  q66: "Timeline & Launch",
  q67: "Timeline & Launch",
  q68: "Timeline & Launch",
  q69: "Timeline & Launch",
  q70: "Training & Support",
  q71: "Training & Support",
  q72: "Training & Support",
  q73: "Training & Support",
  q74: "Training & Support",
  q75: "Training & Support",
  q76: "Additional Notes",
  q14_docs: "Documents Provided",
};

const QUESTION_LABELS: Record<string, string> = {
  q1_name: "Contact Name",
  q1_role: "Contact Role",
  q1_contact: "Contact Info",
  q2_name: "Approver Name",
  q2_role: "Approver Role",
  q3: "Preferred communication",
  q3_other: "Communication (other)",
  q4: "Cities/countries accessed from",
  q5: "Must-have features",
  q5_other: "Must-have features (other)",
  q6: "Future additions",
  q7: "One branch only?",
  q7_count: "Number of branches",
  q8: "Separate menus/prices per branch",
  q9: "Current order process",
  q10: "Who takes the order",
  q10_other: "Who takes order (other)",
  q11_dinein: "Dine-in info collected",
  q11_takeaway: "Takeaway info collected",
  q11_delivery: "Delivery info collected",
  q12: "When is payment collected",
  q12_detail: "Payment timing details",
  q13: "Order changes after kitchen",
  q13_other: "Order changes (other)",
  q14: "Who may cancel unpaid order",
  q15: "Who may cancel/refund paid order",
  q16: "Reason required for cancel/refund",
  q17: "Partial refunds required",
  q18: "Customization options",
  q19: "Customization changes price",
  q19_detail: "Price-changing customizations",
  q20: "Product sizes/variants",
  q20_detail: "Sizes and pricing",
  q21: "Product categories required",
  q21_list: "Categories list",
  q22: "Mark product unavailable",
  q23: "Discounts required",
  q23_approver: "Who may approve discounts",
  q24: "Taxes included in price",
  q25: "Delivery fee required",
  q25_amount: "Fixed delivery fee amount",
  q26: "Additional payment methods",
  q26_other: "Payment methods (other)",
  q27: "Multiple payment methods per order",
  q28: "Who may approve PR/complimentary",
  q29: "PR/complimentary info to record",
  q29_other: "PR info (other)",
  q30: "Mixed paid + complimentary items",
  q31: "Customer slip contents",
  q31_other: "Customer slip (other)",
  q32: "Kitchen slip contents",
  q32_other: "Kitchen slip (other)",
  q33: "Reprint labelled",
  q34_customer_printer: "Customer printer",
  q34_kitchen_printer: "Kitchen printer",
  q34_paper: "Paper size",
  q34_connection: "Printer connection type",
  q34_separate: "Separate printers",
  q35: "User roles needed",
  q35_other: "User roles (other)",
  q36_cashier: "Cashier permissions",
  q36_kitchen: "Kitchen staff permissions",
  q36_manager: "Manager permissions",
  q36_owner: "Owner permissions",
  q36_partner: "Remote partner permissions",
  q37: "Overseas partner access",
  q38: "Individual accounts",
  q39: "Additional login security",
  q40: "Record sensitive actions",
  q41: "Daily report contents",
  q41_other: "Daily report (other)",
  q42: "Business day close time",
  q43: "Report periods required",
  q44: "Export formats required",
  q45: "Completed orders editable",
  q45_detail: "Edit conditions",
  q46: "Existing data to import",
  q46_detail: "Import data details",
  q47: "Ingredient inventory in v1",
  q48: "Inventory functions needed",
  q48_other: "Inventory features (other)",
  q49: "Devices to support",
  q49_count: "Device counts",
  q50: "Peak concurrent users",
  q51: "Offline ordering needed",
  q52: "Who owns domain/hosting",
  q53: "Who pays hosting",
  q54: "Backup frequency",
  q55: "Backup retention",
  q56: "Data hosting location",
  q56_where: "Hosting country",
  q57: "Manual delivery orders",
  q58: "External order sources",
  q58_detail: "Order sources detail",
  q59: "External integrations needed",
  q59_other: "Integrations (other)",
  q60: "Future expansions",
  q60_other: "Expansions (other)",
  q61: "Launch date",
  q62: "Deadline type",
  q63: "Connected to event",
  q63_detail: "Event detail",
  q64: "Project urgency",
  q65: "Faster timeline for cost",
  q66: "Phased launch acceptable",
  q67: "When can you provide assets",
  q68: "Feedback speed",
  q69_name: "Tester name",
  q69_role: "Tester role",
  q69_avail: "Tester availability",
  q70: "Staff needing training",
  q71: "Training type",
  q72: "Support hours needed",
  q73: "Expected response time",
  q74: "Preferred support arrangement",
  q75: "Support package contents",
  q75_other: "Support package (other)",
  q76: "Additional notes",
};

function formatValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (Array.isArray(val)) return val.join(", ");
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export default async function SubmissionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  if (session.role === "STAFF") redirect("/orders/new");
  const { id } = await params;
  const filename = decodeURIComponent(id);

  let content: string;
  try {
    content = await readFile(join(SUBMISSIONS_DIR, filename), "utf-8");
  } catch {
    notFound();
  }

  const data = JSON.parse(content);

  const sections = new Map<string, { key: string; label: string; value: string }[]>();
  for (const [key, val] of Object.entries(data)) {
    if (key.startsWith("_")) continue;
    const section = SECTION_LABELS[key] || "Other";
    if (!sections.has(section)) sections.set(section, []);
    sections.get(section)!.push({
      key,
      label: QUESTION_LABELS[key] || key,
      value: formatValue(val),
    });
  }

  return (
    <div>
      <PageHeader
        title={`Submission: ${data.q1_name || filename}`}
        description={`Submitted ${data._submitted ? new Date(data._submitted).toLocaleString() : "Unknown"}`}
      />
      <SubmissionDetailClient sections={Array.from(sections.entries())} filename={filename} />
    </div>
  );
}
