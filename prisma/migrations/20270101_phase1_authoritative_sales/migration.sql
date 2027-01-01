-- Phase 1 additive migration: exact paisa minor units + authoritative operation ledger.
-- Data-preserving: only ADD COLUMN / CREATE TABLE / CREATE INDEX. No table rebuilds,
-- no row deletes, no updates to historical rows (legacy floats stay authoritative for
-- legacy rows and are converted explicitly at read time).
-- SQLite enums are TEXT; new enum literals require no SQL change.

-- 1. Exact minor-unit twins and operation references on existing tables.
ALTER TABLE "Product" ADD COLUMN "isDrink" BOOLEAN NOT NULL DEFAULT 1;

ALTER TABLE "Order" ADD COLUMN "subtotalMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN "discountMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN "cardFeeMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN "totalMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN "amountPaidMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN "totalCogsMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN "grossProfitMinor" INTEGER;
ALTER TABLE "Order" ADD COLUMN "refundedMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "voidedAt" DATETIME;

ALTER TABLE "OrderItem" ADD COLUMN "size" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "isComplimentary" BOOLEAN NOT NULL DEFAULT 0;
ALTER TABLE "OrderItem" ADD COLUMN "unitPriceMinor" INTEGER;
ALTER TABLE "OrderItem" ADD COLUMN "costPriceMinor" INTEGER;
ALTER TABLE "OrderItem" ADD COLUMN "discountMinor" INTEGER;
ALTER TABLE "OrderItem" ADD COLUMN "lineTotalMinor" INTEGER;

ALTER TABLE "Payment" ADD COLUMN "amountMinor" INTEGER;
ALTER TABLE "Payment" ADD COLUMN "operationId" TEXT;

ALTER TABLE "Sale" ADD COLUMN "revenueMinor" INTEGER;
ALTER TABLE "Sale" ADD COLUMN "costMinor" INTEGER;
ALTER TABLE "Sale" ADD COLUMN "profitMinor" INTEGER;
ALTER TABLE "Sale" ADD COLUMN "isComplimentary" BOOLEAN NOT NULL DEFAULT 0;

ALTER TABLE "FinancialTransaction" ADD COLUMN "moneyInMinor" INTEGER;
ALTER TABLE "FinancialTransaction" ADD COLUMN "moneyOutMinor" INTEGER;
ALTER TABLE "FinancialTransaction" ADD COLUMN "balanceMinor" INTEGER;
ALTER TABLE "FinancialTransaction" ADD COLUMN "operationId" TEXT;

-- 2. New authoritative operation, approval and device tables.
CREATE TABLE "SaleOperation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'SALE',
    "contentHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "orderId" TEXT,
    "resultJson" TEXT,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SaleOperation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "SlipSequence" (
    "businessId" TEXT NOT NULL PRIMARY KEY,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SlipSequence_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "RefundRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefundRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RefundRecord_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "OrderCorrection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "beforeValue" TEXT,
    "afterValue" TEXT,
    "reason" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderCorrection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderCorrection_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ApprovalRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "targetId" TEXT,
    "draftRevision" TEXT,
    "payloadJson" TEXT NOT NULL,
    "reason" TEXT,
    "amountMinor" INTEGER,
    "eventDayId" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "decidedById" TEXT,
    "decidedByName" TEXT,
    "decisionNote" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ApprovalRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PushSubscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "DeviceEnrollment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "deviceName" TEXT NOT NULL,
    "deviceKeyHash" TEXT NOT NULL,
    "allowedUserIds" TEXT NOT NULL,
    "offlineApproverId" TEXT,
    "enrolledById" TEXT NOT NULL,
    "enrolledAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "lastSyncAt" DATETIME,
    "lastSlipNumber" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DeviceEnrollment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "PendingNotification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" DATETIME,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PendingNotification_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 3. Unique constraints and indexes.
CREATE UNIQUE INDEX "Order_businessId_orderNumber_key" ON "Order"("businessId", "orderNumber");
CREATE INDEX "Order_businessId_orderDate_idx" ON "Order"("businessId", "orderDate");
CREATE UNIQUE INDEX "SaleOperation_businessId_operationId_key" ON "SaleOperation"("businessId", "operationId");
CREATE INDEX "SaleOperation_businessId_createdAt_idx" ON "SaleOperation"("businessId", "createdAt");
CREATE UNIQUE INDEX "RefundRecord_businessId_operationId_key" ON "RefundRecord"("businessId", "operationId");
CREATE INDEX "RefundRecord_businessId_orderId_idx" ON "RefundRecord"("businessId", "orderId");
CREATE UNIQUE INDEX "OrderCorrection_businessId_operationId_key" ON "OrderCorrection"("businessId", "operationId");
CREATE INDEX "ApprovalRequest_businessId_status_createdAt_idx" ON "ApprovalRequest"("businessId", "status", "createdAt");
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX "PushSubscription_businessId_userId_idx" ON "PushSubscription"("businessId", "userId");
CREATE UNIQUE INDEX "DeviceEnrollment_deviceKeyHash_key" ON "DeviceEnrollment"("deviceKeyHash");
CREATE INDEX "DeviceEnrollment_businessId_revokedAt_idx" ON "DeviceEnrollment"("businessId", "revokedAt");
CREATE INDEX "PendingNotification_businessId_deliveredAt_nextAttemptAt_idx" ON "PendingNotification"("businessId", "deliveredAt", "nextAttemptAt");
