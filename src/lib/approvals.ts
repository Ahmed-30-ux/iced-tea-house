import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getBusinessSettings } from "@/lib/business-settings";
import { toMinor } from "@/lib/money";
import type { SessionUser } from "@/lib/auth";

export const APPROVAL_KINDS = [
  "DISCOUNT_OVER_LIMIT",
  "PR",
  "VOID",
  "REFUND",
  "PAYMENT_CORRECTION",
  "MENU_CHANGE",
  "MENU_RESTORE",
] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export type ApprovalDecision = "APPROVED" | "DECLINED";

export class ApprovalError extends Error {
  code: string;
  constructor(message: string, code = "APPROVAL_ERROR") {
    super(message);
    this.name = "ApprovalError";
    this.code = code;
  }
}

export function revisionOf(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function canDecideApprovals(session: Pick<SessionUser, "id" | "role" | "businessId">, settings: Awaited<ReturnType<typeof getBusinessSettings>>) {
  if (session.role === "OWNER") return true;
  const delegated = settings.delegatedApproverIds;
  return Array.isArray(delegated) && delegated.includes(session.id);
}

export async function createApprovalRequest(params: {
  businessId: string;
  kind: ApprovalKind;
  requestedBy: Pick<SessionUser, "id" | "name" | "role" | "businessId">;
  targetId?: string | null;
  draftRevision?: string | null;
  payload: unknown;
  reason?: string | null;
  amountMinor?: number | null;
  eventDayId?: string | null;
  expiresInMinutes?: number;
}) {
  if (params.requestedBy.businessId !== params.businessId) throw new ApprovalError("Actor does not belong to this business", "UNAUTHORIZED");
  const expiresIn = Math.min(1440, Math.max(5, Number(params.expiresInMinutes ?? 120)));
  return prisma.approvalRequest.create({
    data: {
      businessId: params.businessId,
      kind: params.kind,
      status: "PENDING",
      requestedById: params.requestedBy.id,
      requestedByName: params.requestedBy.name,
      targetId: params.targetId || null,
      draftRevision: params.draftRevision || null,
      payloadJson: JSON.stringify(params.payload ?? {}),
      reason: params.reason ? String(params.reason).trim() : null,
      amountMinor: params.amountMinor != null ? Math.round(params.amountMinor) : null,
      eventDayId: params.eventDayId || null,
      expiresAt: new Date(Date.now() + expiresIn * 60_000),
    },
  });
}

/** Atomically decides a pending, unexpired request. Only one decision can win. */
export async function decideApprovalRequest(params: {
  businessId: string;
  approver: Pick<SessionUser, "id" | "name" | "role" | "businessId">;
  requestId: string;
  decision: ApprovalDecision;
  note?: string | null;
}) {
  const settings = await getBusinessSettings(params.businessId);
  if (!canDecideApprovals(params.approver, settings)) {
    throw new ApprovalError("Only an owner or delegated approver can decide requests", "UNAUTHORIZED");
  }
  const request = await prisma.approvalRequest.findFirst({
    where: { id: params.requestId, businessId: params.businessId },
  });
  if (!request) throw new ApprovalError("Approval request not found", "NOT_FOUND");
  if (request.status !== "PENDING") throw new ApprovalError("This request has already been decided", "ALREADY_DECIDED");
  if (request.expiresAt <= new Date()) {
    await prisma.approvalRequest.updateMany({
      where: { id: request.id, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    throw new ApprovalError("This request has expired", "EXPIRED");
  }
  if (request.requestedById === params.approver.id) {
    throw new ApprovalError("You cannot approve your own request", "SELF_APPROVAL");
  }

  const updated = await prisma.approvalRequest.updateMany({
    where: { id: request.id, businessId: params.businessId, status: "PENDING", expiresAt: { gt: new Date() } },
    data: {
      status: params.decision,
      decidedById: params.approver.id,
      decidedByName: params.approver.name,
      decisionNote: params.note ? String(params.note).trim() : null,
      decidedAt: new Date(),
    },
  });
  if (updated.count !== 1) throw new ApprovalError("This request has already been decided", "ALREADY_DECIDED");
  return prisma.approvalRequest.findUnique({ where: { id: request.id } });
}

/** Execution-time recheck: approved, in business, unexpired, exact revision, right kind. */
export async function requireApprovedRequest(params: {
  businessId: string;
  approvalId: string;
  kind: ApprovalKind;
  targetId?: string | null;
  draftRevision?: string | null;
  amountMinor?: number | null;
}) {
  const req = await prisma.approvalRequest.findFirst({
    where: { id: params.approvalId, businessId: params.businessId, kind: params.kind, status: "APPROVED" },
  });
  if (!req || req.expiresAt <= new Date()) throw new ApprovalError("A valid approval is required", "APPROVAL_REQUIRED");
  if (params.targetId && req.targetId !== params.targetId) {
    throw new ApprovalError("Approval does not match this record", "STALE_APPROVAL");
  }
  if (params.draftRevision && req.draftRevision !== params.draftRevision) {
    throw new ApprovalError("The draft changed after approval", "STALE_APPROVAL");
  }
  if (params.amountMinor != null && req.amountMinor !== Math.round(params.amountMinor)) {
    throw new ApprovalError("Approved amount does not match this operation", "STALE_APPROVAL");
  }
  return req;
}

export async function approveAndExecute(params: {
  businessId: string;
  approver: Pick<SessionUser, "id" | "name" | "role" | "businessId">;
  requestId: string;
  decision: ApprovalDecision;
  note?: string | null;
  execute?: (request: NonNullable<Awaited<ReturnType<typeof decideApprovalRequest>>>) => Promise<void>;
}) {
  const decided = await decideApprovalRequest(params);
  if (params.decision === "APPROVED" && params.execute && decided) {
    await params.execute(decided);
  }
  return decided;
}

export function amountMinorFromMajor(value: number | null | undefined) {
  return value == null ? 0 : toMinor(value);
}
