-- AlterTable SaleItem
ALTER TABLE "SaleItem" ADD COLUMN "cancelledQuantity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable Refund: yeni alanlar (SQLite ADD COLUMN)
ALTER TABLE "Refund" ADD COLUMN "refundNumber" TEXT;
ALTER TABLE "Refund" ADD COLUMN "note" TEXT;
ALTER TABLE "Refund" ADD COLUMN "refundMethod" TEXT NOT NULL DEFAULT 'CASH';
ALTER TABLE "Refund" ADD COLUMN "cashAmount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Refund" ADD COLUMN "cardAmount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Refund" ADD COLUMN "creditAmount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Refund" ADD COLUMN "compAmount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Refund" ADD COLUMN "idempotencyKey" TEXT;
ALTER TABLE "Refund" ADD COLUMN "originalDayEndClosureId" TEXT;
ALTER TABLE "Refund" ADD COLUMN "dayEndClosureId" TEXT;
ALTER TABLE "Refund" ADD COLUMN "isPriorPeriod" BOOLEAN NOT NULL DEFAULT 0;

-- AlterTable RefundItem
ALTER TABLE "RefundItem" ADD COLUMN "productNameSnapshot" TEXT;
ALTER TABLE "RefundItem" ADD COLUMN "unitPrice" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "RefundItem" ADD COLUMN "discountShare" INTEGER NOT NULL DEFAULT 0;

-- Mevcut iadelere numaralandırma (boş olanlar)
UPDATE "Refund"
SET "refundNumber" = 'RF' || printf('%06d', rowid)
WHERE "refundNumber" IS NULL OR "refundNumber" = '';

-- Nakit varsayılan dağılım (eski kayıtlar: tüm tutar nakit sayılır; raporlar bozulmasın diye amount kullanılır)
UPDATE "Refund"
SET "cashAmount" = "amount"
WHERE "cashAmount" = 0 AND "cardAmount" = 0 AND "creditAmount" = 0 AND "compAmount" = 0 AND "amount" > 0;

CREATE UNIQUE INDEX IF NOT EXISTS "Refund_refundNumber_key" ON "Refund"("refundNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "Refund_idempotencyKey_key" ON "Refund"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "Refund_type_idx" ON "Refund"("type");
CREATE INDEX IF NOT EXISTS "Refund_isPriorPeriod_idx" ON "Refund"("isPriorPeriod");
CREATE INDEX IF NOT EXISTS "Refund_originalDayEndClosureId_idx" ON "Refund"("originalDayEndClosureId");
CREATE INDEX IF NOT EXISTS "RefundItem_saleItemId_idx" ON "RefundItem"("saleItemId");
