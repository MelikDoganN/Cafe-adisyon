-- AlterTable
ALTER TABLE "Sale" ADD COLUMN "openedAt" DATETIME;
ALTER TABLE "Sale" ADD COLUMN "closedAt" DATETIME;

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN "returnedQuantity" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Exchange" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "originalSaleId" TEXT NOT NULL,
    "refundId" TEXT,
    "newSaleId" TEXT,
    "reason" TEXT NOT NULL,
    "differenceAmount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ExchangeItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "exchangeId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "lineTotal" INTEGER NOT NULL,
    CONSTRAINT "ExchangeItem_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "Exchange" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Sale_openedAt_idx" ON "Sale"("soldAt");
CREATE INDEX "Exchange_originalSaleId_idx" ON "Exchange"("originalSaleId");
CREATE INDEX "Exchange_createdAt_idx" ON "Exchange"("createdAt");
CREATE INDEX "ExchangeItem_exchangeId_idx" ON "ExchangeItem"("exchangeId");
