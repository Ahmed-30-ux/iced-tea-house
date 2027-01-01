-- ROLLBACK for 20270101_phase1_authoritative_sales (DESTRUCTIVE to phase-1 data).
-- Take a full file backup of the SQLite DB first. This removes operation, approval,
-- refund, correction, device and notification queue tables and their columns; only run
-- when rolling back to the pre-phase-1 schema and after stopping the app.
-- Requires SQLite 3.35+ for DROP COLUMN; on older SQLite restore the pre-migration backup.

PRAGMA foreign_keys=OFF;

DROP TABLE IF EXISTS "PendingNotification";
DROP TABLE IF EXISTS "DeviceEnrollment";
DROP TABLE IF EXISTS "PushSubscription";
DROP TABLE IF EXISTS "ApprovalRequest";
DROP TABLE IF EXISTS "OrderCorrection";
DROP TABLE IF EXISTS "RefundRecord";
DROP TABLE IF EXISTS "SlipSequence";
DROP TABLE IF EXISTS "SaleOperation";

DROP INDEX IF EXISTS "Order_businessId_orderNumber_key";
DROP INDEX IF EXISTS "Order_businessId_orderDate_idx";

ALTER TABLE "FinancialTransaction" DROP COLUMN "operationId";
ALTER TABLE "FinancialTransaction" DROP COLUMN "balanceMinor";
ALTER TABLE "FinancialTransaction" DROP COLUMN "moneyOutMinor";
ALTER TABLE "FinancialTransaction" DROP COLUMN "moneyInMinor";
ALTER TABLE "Sale" DROP COLUMN "isComplimentary";
ALTER TABLE "Sale" DROP COLUMN "profitMinor";
ALTER TABLE "Sale" DROP COLUMN "costMinor";
ALTER TABLE "Sale" DROP COLUMN "revenueMinor";
ALTER TABLE "Payment" DROP COLUMN "operationId";
ALTER TABLE "Payment" DROP COLUMN "amountMinor";
ALTER TABLE "OrderItem" DROP COLUMN "lineTotalMinor";
ALTER TABLE "OrderItem" DROP COLUMN "discountMinor";
ALTER TABLE "OrderItem" DROP COLUMN "costPriceMinor";
ALTER TABLE "OrderItem" DROP COLUMN "unitPriceMinor";
ALTER TABLE "OrderItem" DROP COLUMN "isComplimentary";
ALTER TABLE "OrderItem" DROP COLUMN "size";
ALTER TABLE "Order" DROP COLUMN "voidedAt";
ALTER TABLE "Order" DROP COLUMN "refundedMinor";
ALTER TABLE "Order" DROP COLUMN "grossProfitMinor";
ALTER TABLE "Order" DROP COLUMN "totalCogsMinor";
ALTER TABLE "Order" DROP COLUMN "amountPaidMinor";
ALTER TABLE "Order" DROP COLUMN "totalMinor";
ALTER TABLE "Order" DROP COLUMN "cardFeeMinor";
ALTER TABLE "Order" DROP COLUMN "discountMinor";
ALTER TABLE "Order" DROP COLUMN "subtotalMinor";
ALTER TABLE "Product" DROP COLUMN "isDrink";

PRAGMA foreign_keys=ON;
